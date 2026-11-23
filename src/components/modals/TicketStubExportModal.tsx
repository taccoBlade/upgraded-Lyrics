'use client';

import React, { useRef, useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { getThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick } from '@/lib/soundFx';
import { X, Download, Share2, Copy, Check, Ticket, Sparkles } from 'lucide-react';

interface TicketStubExportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function formatTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function TicketStubExportModal({ isOpen, onClose }: TicketStubExportModalProps) {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const lyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dataUrl, setDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [isGenerating, setIsGenerating] = useState(true);

  const activeLineText = lyrics[activeLineIndex]?.text || currentTrack?.storyQuote || 'Music is what feelings sound like';
  const themeMeta = getThemeMeta(visualizerMode);
  const themeName = themeMeta?.name || 'Gatekeep Visualizer';
  const accentColor = themeMeta?.accentColor || '#00F5FF';

  // Render high-resolution Vintage Ticket Stub / Thermal Receipt to HTML5 Canvas
  const generateTicket = useCallback(() => {
    setIsGenerating(true);
    const canvas = document.createElement('canvas');
    const width = 1080;
    const height = 1440;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 1. Thermal Paper / Dark Midnight Aesthetic Background
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, '#0E1017');
    bgGrad.addColorStop(0.5, '#08090D');
    bgGrad.addColorStop(1, '#050608');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // 2. Grain / Noise texture simulation
    for (let i = 0; i < 4000; i++) {
      const rx = Math.random() * width;
      const ry = Math.random() * height;
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255, 255, 255, 0.03)' : 'rgba(0, 0, 0, 0.08)';
      ctx.fillRect(rx, ry, 2, 2);
    }

    // 3. Ticket Outer Border & Perforated Cutout Notches
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 4;
    ctx.strokeRect(60, 60, width - 120, height - 120);

    // Subtle Inner Accent Line
    ctx.strokeStyle = `${accentColor}33`;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(70, 70, width - 140, height - 140);

    // Perforated Left & Right Notches at Y=960 (Tear line)
    const notchY = 980;
    const notchRadius = 38;

    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.arc(60, notchY, notchRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(width - 60, notchY, notchRadius, 0, Math.PI * 2);
    ctx.fill();

    // Dashed Perforation Line
    ctx.beginPath();
    ctx.setLineDash([16, 12]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 3;
    ctx.moveTo(60 + notchRadius, notchY);
    ctx.lineTo(width - 60 - notchRadius, notchY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // 4. Ticket Header: Brand & Pass Type
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 32px monospace';
    ctx.letterSpacing = '6px';
    ctx.fillText('GATEKEEP. LIVE AUDIO PASS', 110, 140);

    ctx.fillStyle = accentColor;
    ctx.font = 'bold 18px monospace';
    ctx.letterSpacing = '3px';
    ctx.fillText('ADMIT ONE  //  OFFICIAL LISTENING RECORD', 110, 175);

    // Timestamp & Pass Serial
    const dateStr = new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).toUpperCase();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.font = '18px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(dateStr, width - 110, 140);
    ctx.fillText('SER: #GK-8804-A1', width - 110, 175);
    ctx.textAlign = 'left';

    // Thin separator
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(110, 210);
    ctx.lineTo(width - 110, 210);
    ctx.stroke();

    // 5. Track Metadata Section
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.font = '16px monospace';
    ctx.letterSpacing = '2px';
    ctx.fillText('NOW PLAYING TRACK //', 110, 255);

    // Large Bold Track Title
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 64px system-ui, -apple-system, sans-serif';
    ctx.letterSpacing = '-0.5px';
    const rawTitle = currentTrack?.title || 'Live Audio Session';
    const truncatedTitle = rawTitle.length > 24 ? rawTitle.slice(0, 23) + '...' : rawTitle;
    ctx.fillText(truncatedTitle, 110, 335);

    // Artist & Album
    ctx.fillStyle = accentColor;
    ctx.font = 'bold 36px system-ui, -apple-system, sans-serif';
    const artistText = currentTrack?.artist || 'VibeSync Featured Artist';
    ctx.fillText(artistText, 110, 390);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.font = '22px monospace';
    const albumText = currentTrack?.album ? `ALBUM: ${currentTrack.album}` : 'OFFICIAL AUDIO STREAM';
    ctx.fillText(albumText, 110, 435);

    // 6. Visualizer Engine Badge
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.strokeStyle = `${accentColor}88`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(110, 480, 420, 50, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 18px monospace';
    ctx.letterSpacing = '2px';
    ctx.fillText(`ENGINE: ${themeName.toUpperCase()}`, 130, 512);
    ctx.restore();

    // 7. Middle Highlight: Active Sung Lyric Line
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(110, 570, width - 220, 340, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.font = '16px monospace';
    ctx.letterSpacing = '2px';
    ctx.fillText('CAPTURED LYRIC //', 140, 615);

    // Big Quotation Marks & Styled Lyric Text
    ctx.fillStyle = accentColor;
    ctx.font = 'italic 700 80px serif';
    ctx.fillText('“', 140, 690);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 38px system-ui, -apple-system, sans-serif';
    ctx.letterSpacing = '-0.2px';

    // Universal token & character wrapping for CJK, English, URLs, and long phrases
    const maxLineWidth = width - 340;
    const maxLyricY = 825;
    let lyricY = 715;

    const tokens: string[] = [];
    const rawWords = activeLineText.split(' ');
    for (const rw of rawWords) {
      if (/[\u4e00-\u9fa5\u3040-\u30ff\uac00-\ud7af]/.test(rw)) {
        for (const char of rw) tokens.push(char);
      } else if (rw.length > 24) {
        for (let i = 0; i < rw.length; i += 18) {
          tokens.push(rw.slice(i, i + 18));
        }
      } else {
        tokens.push(rw);
      }
    }

    let currentLine = '';
    for (let t = 0; t < tokens.length; t++) {
      const token = tokens[t];
      const isCjk = /[\u4e00-\u9fa5\u3040-\u30ff\uac00-\ud7af]/.test(token);
      const testLine = currentLine
        ? isCjk || /[\u4e00-\u9fa5\u3040-\u30ff\uac00-\ud7af]/.test(currentLine.slice(-1))
          ? `${currentLine}${token}`
          : `${currentLine} ${token}`
        : token;

      const metrics = ctx.measureText(testLine);
      if (metrics.width > maxLineWidth && currentLine) {
        if (lyricY + 52 > maxLyricY) {
          let truncated = currentLine;
          while (ctx.measureText(truncated + '...').width > maxLineWidth && truncated.length > 0) {
            truncated = truncated.slice(0, -1);
          }
          ctx.fillText(truncated + '...', 180, lyricY);
          currentLine = '';
          break;
        }
        ctx.fillText(currentLine, 180, lyricY);
        currentLine = token;
        lyricY += 52;
      } else {
        currentLine = testLine;
      }
    }
    if (currentLine && lyricY <= maxLyricY) {
      ctx.fillText(currentLine, 180, lyricY);
    }
    ctx.restore();

    // 8. Bottom Perforated Receipt Stub Section (Below Tear Line)
    // Seating & Playback Details
    const stubY = 1040;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.font = '15px monospace';
    ctx.letterSpacing = '2px';
    ctx.fillText('SECTION', 110, stubY);
    ctx.fillText('ROW', 280, stubY);
    ctx.fillText('SEAT', 410, stubY);
    ctx.fillText('PLAYBACK TIME', 580, stubY);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 28px monospace';
    ctx.fillText('VIP-A1', 110, stubY + 38);
    ctx.fillText('01', 280, stubY + 38);
    ctx.fillText('404', 410, stubY + 38);
    ctx.fillText(`${formatTime(currentTimeMs)} / ${formatTime(currentTrack?.durationMs || 0)}`, 580, stubY + 38);

    // 9. Aesthetic Barcode (Soundwave / Track-unique code stripes)
    const barcodeY = stubY + 90;
    const barcodeHeight = 70;
    const barcodeStartX = 110;
    const barcodeWidth = width - 220;

    ctx.fillStyle = '#FFFFFF';
    let currX = barcodeStartX;

    // Track-unique deterministic PRNG seed
    let seed = 42;
    const seedStr = currentTrack?.id || currentTrack?.title || 'vibesync-audio-pass';
    for (let i = 0; i < seedStr.length; i++) {
      seed = (seed * 31 + seedStr.charCodeAt(i)) % 233280;
    }
    const pseudoRandom = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };

    while (currX < barcodeStartX + barcodeWidth) {
      const barW = pseudoRandom() > 0.6 ? 6 : pseudoRandom() > 0.3 ? 3 : 1.5;
      const gap = pseudoRandom() * 6 + 2;
      ctx.fillRect(currX, barcodeY, barW, barcodeHeight);
      currX += barW + gap;
    }

    // Barcode numbers
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.font = '14px monospace';
    ctx.letterSpacing = '10px';
    ctx.textAlign = 'center';
    ctx.fillText('0 7 2 8 9 4 1 0 5 6 3 2', width / 2, barcodeY + barcodeHeight + 25);
    ctx.textAlign = 'left';

    // 10. Circular Verified Listener Stamp Seal
    ctx.save();
    const stampX = width - 200;
    const stampY = height - 160;
    ctx.translate(stampX, stampY);
    ctx.rotate(-0.18); // Authentic imperfect ink stamp angle

    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, 70, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `${accentColor}88`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 60, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = accentColor;
    ctx.font = 'bold 11px monospace';
    ctx.letterSpacing = '1px';
    ctx.textAlign = 'center';
    ctx.fillText('★ VERIFIED ★', 0, -28);
    ctx.font = 'bold 14px monospace';
    ctx.fillText('GATEKEEP', 0, -4);
    ctx.font = 'bold 10px monospace';
    ctx.fillText('AUTHENTIC LISTENER', 0, 18);
    ctx.fillText('100% SOUND', 0, 36);
    ctx.restore();

    // 11. Final output
    const url = canvas.toDataURL('image/png');
    setDataUrl(url);
    setIsGenerating(false);
  }, [currentTrack, visualizerMode, activeLineText, themeName, accentColor, currentTimeMs]);

  useEffect(() => {
    if (isOpen) {
      generateTicket();
    }
  }, [isOpen, generateTicket]);

  const handleDownload = () => {
    if (!dataUrl) return;
    triggerHaptic('medium');
    playMechanicalClick();
    const cleanTitle = (currentTrack.title || 'track').replace(/[^a-zA-Z0-9_-]/g, '_');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `gatekeep-ticket-${cleanTitle}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleCopy = async () => {
    triggerHaptic('light');
    if (!dataUrl) return;
    try {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      if (navigator.clipboard && (window as any).ClipboardItem) {
        await navigator.clipboard.write([
          new (window as any).ClipboardItem({ 'image/png': blob }),
        ]);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      handleDownload();
    }
  };

  const handleShare = async () => {
    triggerHaptic('light');
    if (!dataUrl) return;
    try {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const file = new File([blob], 'gatekeep-ticket.png', { type: 'image/png' });

      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `${currentTrack.title} — Ticket Stub`,
          text: `Listening to "${currentTrack.title}" by ${currentTrack.artist} on GATEKEEP.`,
          files: [file],
        });
      } else {
        handleDownload();
      }
    } catch {
      handleDownload();
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xl flex items-center justify-center p-3 sm:p-6"
      >
        <motion.div
          initial={{ scale: 0.94, opacity: 0, y: 14 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.94, opacity: 0, y: 14 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-lg rounded-3xl bg-[#090B10] border border-white/20 shadow-[0_25px_80px_rgba(0,0,0,0.95)] overflow-hidden flex flex-col text-white max-h-[92vh]"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
            <div className="flex items-center gap-2.5">
              <span className="p-1.5 rounded-lg bg-white/10 text-cyan-400">
                <Ticket size={16} />
              </span>
              <div>
                <h3 className="text-sm font-bold tracking-tight">Concert Ticket Stub</h3>
                <p className="text-[10px] font-mono text-neutral-400">High-Resolution Story Graphic</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-full hover:bg-white/10 text-neutral-400 hover:text-white transition cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          {/* Ticket Preview Scrollable Body */}
          <div className="p-5 overflow-y-auto flex items-center justify-center bg-black/40">
            {isGenerating ? (
              <div className="flex flex-col items-center justify-center py-24 gap-3">
                <div className="w-8 h-8 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
                <span className="text-xs font-mono text-neutral-400">Printing Aesthetic Ticket...</span>
              </div>
            ) : (
              <div className="relative group max-w-xs sm:max-w-sm rounded-2xl overflow-hidden shadow-2xl border border-white/15">
                <img
                  src={dataUrl}
                  alt="Aesthetic Ticket Stub"
                  className="w-full h-auto object-contain select-none"
                />
              </div>
            )}
          </div>

          {/* Actions Footer */}
          <div className="p-4 border-t border-white/10 bg-[#07080C] flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <button
                onClick={handleCopy}
                className="h-9 px-3 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
              >
                {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                <span>{copied ? 'Copied!' : 'Copy'}</span>
              </button>

              <button
                onClick={handleShare}
                className="h-9 px-3 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
              >
                <Share2 size={14} />
                <span>Share</span>
              </button>
            </div>

            <button
              onClick={handleDownload}
              className="h-9 px-4 rounded-full bg-white text-black hover:bg-neutral-200 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-[0_0_20px_rgba(255,255,255,0.2)]"
            >
              <Download size={14} />
              <span>Download Image</span>
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

export default TicketStubExportModal;
