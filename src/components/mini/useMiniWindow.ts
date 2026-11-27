'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { getSharedFrameBus } from '@/engine/runtime';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { MINI_WINDOW_CSS } from './MiniLyricsPortal';

export type MiniBackendMode = 'document-pip' | 'video-pip' | 'popup' | null;

interface DocumentPictureInPictureApi {
  requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
}

export function useMiniWindow() {
  const [isMiniOpen, setIsMiniOpen] = useState(false);
  const [miniMode, setMiniMode] = useState<MiniBackendMode>(null);
  const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);

  const pipWindowRef = useRef<Window | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const unsubFrameRef = useRef<(() => void) | null>(null);
  const popupChannelRef = useRef<BroadcastChannel | null>(null);

  const closeMini = useCallback(() => {
    if (unsubFrameRef.current) {
      unsubFrameRef.current();
      unsubFrameRef.current = null;
    }
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.close();
    }
    pipWindowRef.current = null;

    if (typeof document !== 'undefined' && document.pictureInPictureElement === videoRef.current) {
      document.exitPictureInPicture().catch(() => {});
    }
    if (videoRef.current) {
      const stream = videoRef.current.srcObject as MediaStream | null;
      stream?.getTracks().forEach((t) => t.stop());
      videoRef.current.srcObject = null;
      videoRef.current.remove();
      videoRef.current = null;
    }
    canvasRef.current = null;

    if (popupChannelRef.current) {
      popupChannelRef.current.close();
      popupChannelRef.current = null;
    }

    setPipContainer(null);
    setMiniMode(null);
    setIsMiniOpen(false);
  }, []);

  const openCanvasVideoPip = useCallback(async (): Promise<boolean> => {
    if (typeof document === 'undefined' || !('pictureInPictureEnabled' in document) || !document.pictureInPictureEnabled) {
      return false;
    }

    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 280;
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof canvas.captureStream !== 'function') return false;

    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.style.position = 'fixed';
    video.style.width = '1px';
    video.style.height = '1px';
    video.style.opacity = '0';
    video.style.pointerEvents = 'none';
    document.body.appendChild(video);

    const drawCanvasFrame = (timeMs: number) => {
      const state = usePlayerStore.getState();
      const { currentTrack, lyrics, activeLineIndex, syncOffsetMs, durationMs } = state;
      const accent = currentTrack.palette?.[3] || '#38BDF8';
      const glow = currentTrack.palette?.[2] || '#4F46E5';

      const grad = ctx.createRadialGradient(130, 40, 10, 130, 40, 460);
      grad.addColorStop(0, `${glow}44`);
      grad.addColorStop(1, '#040508');
      ctx.fillStyle = '#040508';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 18px Inter, system-ui, sans-serif';
      ctx.fillText(
        `${currentTrack.title || 'GATEKEEP MINI'}  ·  ${currentTrack.artist || 'LIVE'}`,
        32,
        42
      );

      const line = activeLineIndex >= 0 && activeLineIndex < lyrics.length ? lyrics[activeLineIndex] : null;
      const next = activeLineIndex + 1 < lyrics.length ? lyrics[activeLineIndex + 1] : null;
      const words = line ? computeLineWordTimings(line, next?.timeMs, currentTrack.durationMs) : [];
      const activeIdx = resolveWordSyncState(words, timeMs + syncOffsetMs).activeWordIndex;

      ctx.font = '700 32px Inter, system-ui, sans-serif';
      let cursorX = 32;
      let cursorY = 135;
      for (let i = 0; i < words.length; i++) {
        const w = words[i].text;
        const wWidth = ctx.measureText(`${w} `).width;
        if (cursorX + wWidth > canvas.width - 32) {
          cursorX = 32;
          cursorY += 42;
        }
        ctx.fillStyle =
          i === activeIdx
            ? '#FFFFFF'
            : activeIdx >= 0 && i < activeIdx
            ? 'rgba(255,255,255,0.82)'
            : 'rgba(255,255,255,0.34)';
        ctx.fillText(w, cursorX, cursorY);
        cursorX += wWidth;
      }

      if (words.length === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.fillText('Listening for lyrics…', 32, 138);
      }

      if (next?.text && cursorY < 165) {
        ctx.fillStyle = 'rgba(255,255,255,0.32)';
        ctx.font = '500 18px Inter, system-ui, sans-serif';
        ctx.fillText(next.text.slice(0, 62), 32, 224);
      }

      const dur = Math.max(1, durationMs || currentTrack.durationMs || 1);
      const pct = Math.max(0, Math.min(1, timeMs / dur));
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(0, canvas.height - 4, canvas.width, 4);
      ctx.fillStyle = accent;
      ctx.fillRect(0, canvas.height - 4, canvas.width * pct, 4);
    };

    drawCanvasFrame(usePlayerStore.getState().currentTimeMs);
    const stream = canvas.captureStream(30);
    video.srcObject = stream;
    canvasRef.current = canvas;
    videoRef.current = video;

    try {
      await video.play();
      await video.requestPictureInPicture();
      video.addEventListener('leavepictureinpicture', closeMini, { once: true });

      let lastDraw = 0;
      unsubFrameRef.current = getSharedFrameBus().subscribe((snap) => {
        if (snap.clockTimeMs - lastDraw >= 32) {
          lastDraw = snap.clockTimeMs;
          drawCanvasFrame(snap.timeMs);
        }
      });

      setMiniMode('video-pip');
      setIsMiniOpen(true);
      return true;
    } catch {
      closeMini();
      return false;
    }
  }, [closeMini]);

  const openMini = useCallback(async () => {
    if (typeof window === 'undefined') return;
    if (isMiniOpen) {
      closeMini();
      return;
    }

    const docPip = (window as unknown as { documentPictureInPicture?: DocumentPictureInPictureApi })
      .documentPictureInPicture;

    // 1. Primary: Native always-on-top Document Picture-in-Picture
    if (docPip && typeof docPip.requestWindow === 'function') {
      try {
        const pipWin = await docPip.requestWindow({ width: 440, height: 176 });
        pipWindowRef.current = pipWin;
        const styleEl = pipWin.document.createElement('style');
        styleEl.textContent = MINI_WINDOW_CSS;
        pipWin.document.head.appendChild(styleEl);

        const mountNode = pipWin.document.createElement('div');
        mountNode.style.width = '100%';
        mountNode.style.height = '100%';
        pipWin.document.body.appendChild(mountNode);

        pipWin.addEventListener('pagehide', closeMini, { once: true });
        setPipContainer(mountNode);
        setMiniMode('document-pip');
        setIsMiniOpen(true);
        return;
      } catch {
        // Fall through to Video PiP fallback
      }
    }

    // 2. Fallback: Canvas-streamed Video Picture-in-Picture
    const openedVideo = await openCanvasVideoPip();
    if (openedVideo) return;

    // 3. Fallback: Minimal Pop-out Window
    const pop = window.open('', 'gatekeep_mini', 'popup=yes,width=430,height=175');
    if (pop) {
      pipWindowRef.current = pop;
      const styleEl = pop.document.createElement('style');
      styleEl.textContent = MINI_WINDOW_CSS;
      pop.document.head.appendChild(styleEl);
      const mountNode = pop.document.createElement('div');
      mountNode.style.width = '100%';
      mountNode.style.height = '100%';
      pop.document.body.appendChild(mountNode);
      pop.addEventListener('beforeunload', closeMini, { once: true });
      setPipContainer(mountNode);
      setMiniMode('popup');
      setIsMiniOpen(true);
    }
  }, [isMiniOpen, closeMini, openCanvasVideoPip]);

  const toggleMini = useCallback(() => {
    if (isMiniOpen) closeMini();
    else void openMini();
  }, [isMiniOpen, closeMini, openMini]);

  useEffect(() => {
    const onGlobalToggle = () => toggleMini();
    window.addEventListener('gatekeep:toggle-mini', onGlobalToggle);
    return () => window.removeEventListener('gatekeep:toggle-mini', onGlobalToggle);
  }, [toggleMini]);

  useEffect(() => () => closeMini(), [closeMini]);

  return { isMiniOpen, miniMode, toggleMini, closeMini, pipContainer };
}
