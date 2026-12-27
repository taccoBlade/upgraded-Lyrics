'use client';

import { lazy, Suspense, useEffect } from 'react';
import { accountsEnabled } from '@/lib/account/client';
import { useIdentity } from '@/lib/account/session';
import { OWNER_EMAIL } from '@/lib/account/ownerAuth';
import { triggerHaptic } from '@/lib/haptics';
import { checkCreative, creativeToken, nativeCreative, postNative, recordCenterHideTap, useCreative } from './creativeAccess';

const CinemaStudio = lazy(() => import('./CinemaStudio'));

function requestTab() {
  const constraints = {
    video: {
      width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60, max: 60 },
      displaySurface: 'browser',
    },
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
    systemAudio: 'include',
  } as DisplayMediaStreamOptions;
  return navigator.mediaDevices.getDisplayMedia(constraints);
}

function encode(stream: MediaStream) {
  const audio = stream.getAudioTracks().length > 0;
  const codecs = [
    // Chrome may advertise High Profile, then silently produce an audio-only MP4.
    'video/mp4;codecs=avc1.42E02A' + (audio ? ',mp4a.40.2' : ''),
    'video/webm;codecs=vp9' + (audio ? ',opus' : ''),
    'video/webm;codecs=vp8' + (audio ? ',opus' : ''),
  ];
  for (const mimeType of codecs) {
    if (!MediaRecorder.isTypeSupported(mimeType)) continue;
    try {
      return new MediaRecorder(stream, {
        mimeType, videoBitsPerSecond: 12_000_000, audioBitsPerSecond: 192_000,
      });
    } catch { /* Some devices advertise AVC but cannot open the encoder. */ }
  }
  throw new Error('No supported video encoder.');
}

export function OwnerCreative() {
  const user = useIdentity(s => s.user);
  const ready = useIdentity(s => s.ready);
  const id = ready && user?.email?.trim().toLowerCase() === OWNER_EMAIL ? user.id : null;
  const isSignedIn = Boolean(user);
  const { owner, panel, hideMode } = useCreative();

  // Primary owner verification strictly for Gatekeep Cinema.
  useEffect(() => {
    if (!ready) return;
    const bridge = nativeCreative();
    function lockCinema() {
      const currPanel = useCreative.getState().panel;
      useCreative.setState({ owner: null, panel: currPanel === 'cinema' ? null : currPanel, hideMode: false });
    }
    if (!id) {
      lockCinema();
      postNative(!isSignedIn && accountsEnabled ? 'logout' : 'lock');
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    let pending = false;
    let expiry: ReturnType<typeof setTimeout>;
    async function verify() {
      if (pending || !id) return;
      pending = true;
      try {
        await checkCreative(id, 'GET', signal);
        const token = bridge && (await creativeToken(id));
        if (signal.aborted) return;
        clearTimeout(expiry);
        expiry = setTimeout(() => {
          lockCinema();
          postNative('lock');
        }, 180_000);
        useCreative.setState({ owner: id });
        if (token) postNative('authorize', { token });
      } catch {
        if (!signal.aborted) {
          lockCinema();
          postNative('lock');
        }
      } finally {
        pending = false;
      }
    }
    const resume = () => {
      if (!document.hidden) void verify();
    };
    void verify();
    const interval = setInterval(verify, 90_000);
    document.addEventListener('visibilitychange', resume);
    return () => {
      controller.abort();
      clearInterval(interval);
      clearTimeout(expiry);
      document.removeEventListener('visibilitychange', resume);
      lockCinema();
      postNative(useIdentity.getState().user ? 'lock' : accountsEnabled ? 'logout' : 'lock');
    };
  }, [id, ready, isSignedIn]);

  // Capture-phase 5-tap unlock in the viewport center so themes can keep receiving drags/clicks.
  useEffect(() => {
    if (!hideMode || !id || owner !== id) return;
    let taps = { count: 0, lastAt: 0 };
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest('button, a, input, select, textarea, dialog, [role="slider"]')) {
        taps = { count: 0, lastAt: 0 };
        return;
      }
      const next = recordCenterHideTap(taps, e.clientX, e.clientY, window.innerWidth, window.innerHeight, Date.now());
      taps = { count: next.count, lastAt: next.lastAt };
      if (next.unlock) {
        triggerHaptic('medium');
        useCreative.setState({ hideMode: false });
      }
    };
    window.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
    return () => window.removeEventListener('pointerdown', onPointerDown, { capture: true });
  }, [hideMode, id, owner]);

  if (panel !== 'cinema' || !id || owner !== id) return null;
  return (
    <Suspense fallback={null}>
      <CinemaStudio key={id} id={id} requestTab={requestTab} encode={encode} />
    </Suspense>
  );
}
