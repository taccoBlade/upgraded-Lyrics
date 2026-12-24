'use client';

import React from 'react';
import { buildBarcodeBars, formatIssueCode, formatPunkTime } from './vandalModel';

/** Authentic print-proof registration crosshair (+ in circle). */
export function RegistrationMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" aria-hidden="true" className={className}>
      <circle cx="14" cy="14" r="6" stroke="currentColor" strokeWidth="1.2" />
      <path d="M14 0 V28 M0 14 H28" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

/** Brutal monochrome circular ink rubber stamp (bone + hot-pink core star). */
export function UnapprovedSeal({
  className = '',
  spinClassName = '',
}: {
  className?: string;
  spinClassName?: string;
}) {
  return (
    <div className={className} aria-hidden="true">
      <svg viewBox="0 0 130 130" className={`w-full h-full ${spinClassName}`}>
        <defs>
          <path id="vandal-seal-ring" d="M65,65 m-44,0 a44,44 0 1,1 88,0 a44,44 0 1,1 -88,0" />
        </defs>
        <circle cx="65" cy="65" r="56" fill="none" stroke="#EDE8DD" strokeWidth="1.8" strokeDasharray="6 4" opacity="0.72" />
        <circle cx="65" cy="65" r="34" fill="none" stroke="#FF1683" strokeWidth="2.2" opacity="0.9" />
        <text fill="#EDE8DD" fontSize="8.8" fontWeight="700" fontFamily="Space Mono, monospace" letterSpacing="2.2" opacity="0.82">
          <textPath href="#vandal-seal-ring" startOffset="0%">
            BOOTLEG PRESS · UNAPPROVED · SIDE A ·
          </textPath>
        </text>
        <path
          d="M65 45 L69.5 59 L84 60 L72 68.5 L76 83 L65 74 L54 83 L58 68.5 L46 60 L60.5 59 Z"
          fill="#FF1683"
        />
      </svg>
    </div>
  );
}

/** Razor chrome monochrome safety pin (zero cartoon color). */
export function ChromeSafetyPin({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 156 44" fill="none" aria-hidden="true" className={className}>
      <g transform="translate(3 4)" opacity="0.95">
        <path
          d="M28 22 C28 10 10 10 10 22 C10 34 28 34 28 22 L120 12 C134 11 142 16 142 22 C142 28 134 33 120 32 L34 24"
          stroke="#0A0A0C"
          strokeWidth="9"
          strokeLinecap="round"
        />
      </g>
      <path
        d="M28 22 C28 10 10 10 10 22 C10 34 28 34 28 22 L120 12"
        stroke="#0A0A0C"
        strokeWidth="8"
        strokeLinecap="round"
      />
      <path
        d="M28 22 C28 10 10 10 10 22 C10 34 28 34 28 22 L120 12"
        stroke="#EDE8DD"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <path d="M120 32 L34 24" stroke="#0A0A0C" strokeWidth="8" strokeLinecap="round" />
      <path d="M120 32 L34 24" stroke="#A6A095" strokeWidth="3.4" strokeLinecap="round" />
      <rect x="116" y="8" width="28" height="28" rx="9" fill="#0A0A0C" stroke="#EDE8DD" strokeWidth="2.5" />
      <circle cx="130" cy="22" r="4.5" fill="#FF1683" />
    </svg>
  );
}

/** Hand-scrawled hot-pink marker oval loop encircling the active hero word. */
export function HeroMarkerCircle({
  active,
  className = '',
}: {
  active: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 260 120"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M24 28 C78 2 204 4 242 36 C268 58 242 104 176 112 C98 120 12 102 10 58 C9 34 48 16 118 14"
        stroke="#FF1683"
        strokeWidth="6.5"
        strokeLinecap="round"
        style={{
          strokeDasharray: 680,
          strokeDashoffset: active ? 0 : 680,
          transition: 'stroke-dashoffset 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />
    </svg>
  );
}

/** Hand-scrawled diagonal bone-white barbed wire accent (subtle edge frame only). */
export function RazorBarbedLine({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 280 56" fill="none" aria-hidden="true" className={className}>
      <path d="M-8 30 Q72 22 140 31 T288 26" stroke="#EDE8DD" strokeWidth="1.8" opacity="0.65" />
      {[42, 118, 198, 256].map((x, i) => (
        <g key={i} transform={`translate(${x} ${i % 2 === 0 ? 27 : 30}) rotate(${i % 2 === 0 ? -12 : 14})`}>
          <path
            d="M-8 -11 L1 0 L-10 8 M8 11 L-1 0 L10 -8"
            stroke="#EDE8DD"
            strokeWidth="1.7"
            strokeLinecap="round"
            opacity="0.72"
          />
        </g>
      ))}
    </svg>
  );
}

/** Minimal vertical B&W barcode + live timecode spine (real Tokyo/London zine look). */
export function ZineBarcodeStrip({
  trackId,
  title,
  artist,
  durationMs,
  className = '',
}: {
  trackId: string;
  title: string;
  artist: string;
  durationMs: number;
  className?: string;
}) {
  const bars = buildBarcodeBars(trackId || title);
  const totalWidth = bars.length ? bars[bars.length - 1].x + bars[bars.length - 1].w : 80;
  return (
    <div className={className} aria-hidden="true">
      <div className="flex items-center justify-between font-mono text-[8px] tracking-[0.2em] uppercase text-[#0A0A0C]/80 border-b border-[#0A0A0C]/35 pb-1">
        <span className="font-bold">{formatIssueCode(trackId || title)}</span>
        <span className="bg-[#0A0A0C] px-1 text-[#FF1683] font-bold">{formatPunkTime(durationMs)}</span>
      </div>
      <div className="mt-1 truncate text-[10px] font-black uppercase tracking-tight text-[#0A0A0C]">
        {title || 'BOOTLEG'}
      </div>
      <div className="truncate font-mono text-[8px] uppercase text-[#0A0A0C]/65">
        {artist || 'UNKNOWN'}
      </div>
      <svg viewBox={`0 0 ${Math.max(40, totalWidth)} 20`} className="mt-1.5 h-[18px] w-full">
        {bars.map((b, i) => (
          <rect key={i} x={b.x} y={0} width={b.w} height={20} fill="#0A0A0C" />
        ))}
      </svg>
    </div>
  );
}

/** 35mm xerox contact-sheet filmstrip with pink grease-pencil proof X mark. */
export function FilmStripProof({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 214 68" fill="none" aria-hidden="true" className={className}>
      <rect x="2" y="2" width="210" height="64" fill="#0A0A0C" stroke="#EDE8DD" strokeWidth="1.6" />
      {/* Sprocket holes top & bottom */}
      {Array.from({ length: 12 }).map((_, i) => (
        <React.Fragment key={i}>
          <rect x={10 + i * 16.5} y="6" width="8" height="5" rx="1" fill="#EDE8DD" opacity="0.55" />
          <rect x={10 + i * 16.5} y="57" width="8" height="5" rx="1" fill="#EDE8DD" opacity="0.55" />
        </React.Fragment>
      ))}
      {/* 3 proof frames */}
      <rect x="10" y="16" width="58" height="36" fill="#18181D" stroke="#EDE8DD" strokeOpacity="0.4" />
      <rect x="78" y="16" width="58" height="36" fill="#18181D" stroke="#FF1683" strokeWidth="1.5" />
      <rect x="146" y="16" width="58" height="36" fill="#18181D" stroke="#EDE8DD" strokeOpacity="0.4" />
      {/* Halftone abstract silhouettes inside frames */}
      <circle cx="38" cy="34" r="10" fill="#EDE8DD" opacity="0.18" />
      <path d="M22 48 L36 26 L56 48 Z" fill="#EDE8DD" opacity="0.24" />
      <circle cx="107" cy="34" r="11" fill="#FF1683" opacity="0.32" />
      <path d="M88 22 L126 46 M126 22 L88 46" stroke="#FF1683" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M156 36 Q175 18 194 36 T202 36" stroke="#EDE8DD" strokeWidth="1.8" opacity="0.45" />
      {/* Micro frame numbers */}
      <text x="12" y="50" fontSize="6" fill="#EDE8DD" opacity="0.6" fontFamily="Space Mono, monospace">04A</text>
      <text x="80" y="50" fontSize="6" fill="#FF1683" fontFamily="Space Mono, monospace">05A*</text>
      <text x="148" y="50" fontSize="6" fill="#EDE8DD" opacity="0.6" fontFamily="Space Mono, monospace">06A</text>
    </svg>
  );
}

/** 90s zine wireframe globe with spinning hot-pink orbit ring. */
export function WireGlobe({ className = '', spinClassName = '' }: { className?: string; spinClassName?: string }) {
  return (
    <svg viewBox="0 0 110 110" fill="none" aria-hidden="true" className={className}>
      <g opacity="0.68" stroke="#EDE8DD" strokeWidth="1.2">
        <circle cx="55" cy="55" r="36" />
        <ellipse cx="55" cy="55" rx="36" ry="13" />
        <ellipse cx="55" cy="55" rx="16" ry="36" />
        <line x1="19" y1="55" x2="91" y2="55" />
        <line x1="55" y1="19" x2="55" y2="91" />
        <ellipse cx="55" cy="36" rx="30" ry="7" />
        <ellipse cx="55" cy="74" rx="30" ry="7" />
      </g>
      <g className={spinClassName} style={{ transformOrigin: '55px 55px' }}>
        <ellipse cx="55" cy="55" rx="48" ry="12" stroke="#FF1683" strokeWidth="2.2" transform="rotate(-24 55 55)" />
        <circle cx="96" cy="37" r="3.8" fill="#FF1683" />
      </g>
    </svg>
  );
}

/** Bootleg cassette tape schematic with spinning pink spools. */
export function CassetteSchematic({
  spinClassName = '',
  className = '',
}: {
  spinClassName?: string;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 156 102" fill="none" aria-hidden="true" className={className}>
      <rect x="4" y="4" width="148" height="94" rx="4" fill="#0A0A0C" stroke="#EDE8DD" strokeWidth="1.8" />
      <rect x="14" y="13" width="128" height="52" fill="#EDE8DD" />
      <rect x="18" y="17" width="120" height="12" fill="#FF1683" />
      <text x="22" y="26" fontSize="8" fontWeight="900" fill="#0A0A0C" fontFamily="Space Mono, monospace" letterSpacing="1.2">
        SIDE A · 60 MIN
      </text>
      {/* Window */}
      <rect x="34" y="36" width="88" height="24" rx="3" fill="#0A0A0C" />
      {/* Left spool */}
      <g className={spinClassName} style={{ transformOrigin: '54px 48px' }}>
        <circle cx="54" cy="48" r="9" fill="#FF1683" />
        <circle cx="54" cy="48" r="4" fill="#0A0A0C" />
        <path d="M54 39 V42 M54 54 V57 M45 48 H48 M60 48 H63" stroke="#0A0A0C" strokeWidth="1.8" />
      </g>
      {/* Right spool */}
      <g className={spinClassName} style={{ transformOrigin: '102px 48px' }}>
        <circle cx="102" cy="48" r="9" fill="#FF1683" />
        <circle cx="102" cy="48" r="4" fill="#0A0A0C" />
        <path d="M102 39 V42 M102 54 V57 M93 48 H96 M108 48 H111" stroke="#0A0A0C" strokeWidth="1.8" />
      </g>
      {/* Tape ribbon */}
      <path d="M54 57 H102" stroke="#EDE8DD" strokeWidth="1.2" opacity="0.6" />
      {/* Bottom trapezoid */}
      <path d="M36 98 L44 74 H112 L120 98" stroke="#EDE8DD" strokeWidth="1.5" opacity="0.7" />
      <circle cx="56" cy="86" r="3.2" fill="#EDE8DD" opacity="0.6" />
      <circle cx="100" cy="86" r="3.2" fill="#EDE8DD" opacity="0.6" />
      <circle cx="12" cy="90" r="2.2" fill="#FF1683" />
      <circle cx="144" cy="90" r="2.2" fill="#FF1683" />
    </svg>
  );
}

/** Rubber-stamped press-proof box (`COPY 003 // RAW`). */
export function ProofStampBox({
  code = '003',
  label = 'RAW PROOF',
  className = '',
}: {
  code?: string;
  label?: string;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`border-2 border-[#FF1683] bg-[#0A0A0C]/70 px-2.5 py-1.5 font-mono uppercase tracking-[0.18em] text-[#FF1683] ${className}`}
      style={{ boxShadow: '3px 3px 0 #0A0A0C' }}
    >
      <div className="flex items-center justify-between gap-3 text-[8px] font-bold border-b border-dashed border-[#FF1683]/60 pb-0.5">
        <span>{label}</span>
        <span className="text-[#EDE8DD]">#{code}</span>
      </div>
      <div className="mt-0.5 text-[7px] text-[#EDE8DD]/70 tracking-[0.26em]">
        DO NOT DISTRIBUTE
      </div>
    </div>
  );
}

/** Sharp hand-drawn bone + hot-pink asterisk burst. */
export function RawAsterisk({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 80 80" fill="none" aria-hidden="true" className={className}>
      <path
        d="M40 4 V76 M4 40 H76 M14 14 L66 66 M66 14 L14 66"
        stroke="#EDE8DD"
        strokeWidth="3.8"
        strokeLinecap="square"
      />
      <path
        d="M40 18 V62 M18 40 H62"
        stroke="#FF1683"
        strokeWidth="2.8"
        strokeLinecap="square"
      />
    </svg>
  );
}

/** Hand-scrawled pink marker arrow + note pointing at the stage. */
export function MarginNoteCallout({ text, className = '' }: { text: string; className?: string }) {
  return (
    <div aria-hidden="true" className={`flex flex-col items-start gap-1 ${className}`}>
      <span
        className="text-[#FF1683] text-xs sm:text-sm tracking-wide leading-none"
        style={{ fontFamily: '"Permanent Marker", cursive', textShadow: '2px 2px 0 #0A0A0C' }}
      >
        {text}
      </span>
      <svg viewBox="0 0 90 34" fill="none" className="w-16 h-6">
        <path
          d="M4 6 C26 24 54 14 78 24"
          stroke="#EDE8DD"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path d="M68 15 L81 25 L66 30" stroke="#FF1683" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

/** Masking tape X patch slapped onto the wall. */
export function TapeCrossPatch({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 76 76" fill="none" aria-hidden="true" className={className}>
      <rect
        x="4"
        y="30"
        width="68"
        height="16"
        fill="#EDE8DD"
        fillOpacity="0.34"
        stroke="#EDE8DD"
        strokeOpacity="0.22"
        transform="rotate(42 38 38)"
      />
      <rect
        x="4"
        y="30"
        width="68"
        height="16"
        fill="#EDE8DD"
        fillOpacity="0.28"
        stroke="#EDE8DD"
        strokeOpacity="0.2"
        transform="rotate(-38 38 38)"
      />
    </svg>
  );
}

/** Rip-off flyer bottom tabs (`CUT HERE // LOUD`). */
export function TearOffTabs({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`flex border border-[#EDE8DD]/35 bg-[#0A0A0C]/80 ${className}`}>
      {['RAW', '01', '★', 'CUT'].map((t, i) => (
        <div
          key={i}
          className={`px-2 py-1.5 font-mono text-[8px] tracking-[0.16em] text-[#EDE8DD]/70 ${
            i < 3 ? 'border-r border-dashed border-[#EDE8DD]/35' : ''
          }`}
          style={{ writingMode: 'vertical-rl' }}
        >
          {t}
        </div>
      ))}
    </div>
  );
}

/** Giant cropped anarchy-A dry-brush edge stamp. */
export function AnarchyOutline({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" aria-hidden="true" className={className}>
      <circle cx="60" cy="60" r="46" stroke="#EDE8DD" strokeWidth="3.2" strokeDasharray="240 20" opacity="0.22" />
      <path d="M32 96 L60 18 L90 98 M20 68 L98 58" stroke="#FF1683" strokeWidth="4.2" strokeLinecap="round" opacity="0.34" />
    </svg>
  );
}
