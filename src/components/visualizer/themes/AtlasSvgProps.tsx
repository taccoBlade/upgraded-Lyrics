'use client';

import React from 'react';
import {
  ATLAS_WORLDS,
  buildBarcodeBars,
  formatAtlasTime,
  formatCatalogCode,
  type AtlasWorldId,
} from './atlasModel';

/** Four-corner editorial mark matching the active world (crosshair / bracket / film gate). */
export function AtlasCornerMark({ world, className = '' }: { world: AtlasWorldId; className?: string }) {
  const spec = ATLAS_WORLDS[world];
  if (world === 'blue') {
    return (
      <svg viewBox="0 0 28 28" fill="none" aria-hidden="true" className={className} style={{ color: spec.accent }}>
        <path d="M2 14 V2 H14 M14 26 H26 V14" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="14" cy="14" r="2.2" fill="currentColor" />
      </svg>
    );
  }
  if (world === 'kino' || world === 'dusk') {
    return (
      <svg viewBox="0 0 28 28" fill="none" aria-hidden="true" className={className} style={{ color: spec.accent }}>
        <path d="M2 10 V2 H10 M26 18 V26 H18" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 28 28" fill="none" aria-hidden="true" className={className} style={{ color: spec.accent }}>
      <circle cx="14" cy="14" r="6" stroke="currentColor" strokeWidth="1.2" />
      <path d="M14 0 V28 M0 14 H28" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

/** World-native rotating seal stamp sitting cleanly behind the print rail. */
export function AtlasStampSeal({
  world,
  className = '',
  spinClassName = '',
}: {
  world: AtlasWorldId;
  className?: string;
  spinClassName?: string;
}) {
  const spec = ATLAS_WORLDS[world];
  const ringId = `atlas-seal-${world}`;
  return (
    <div className={className} aria-hidden="true">
      <svg viewBox="0 0 130 130" className={`w-full h-full ${spinClassName}`}>
        <defs>
          <path id={ringId} d="M65,65 m-44,0 a44,44 0 1,1 88,0 a44,44 0 1,1 -88,0" />
        </defs>
        <circle
          cx="65"
          cy="65"
          r="56"
          fill="none"
          stroke={spec.ink}
          strokeWidth="1.6"
          strokeDasharray={world === 'blue' ? '3 4' : '7 4'}
          opacity="0.65"
        />
        <circle cx="65" cy="65" r="33" fill="none" stroke={spec.accent} strokeWidth="2" opacity="0.88" />
        <text
          fill={spec.ink}
          fontSize="8.4"
          fontWeight="700"
          fontFamily={spec.monoFont}
          letterSpacing="2.0"
          opacity="0.85"
        >
          <textPath href={`#${ringId}`} startOffset="0%">
            {spec.sealRing}
          </textPath>
        </text>
        {world === 'blue' ? (
          <path d="M65 44 L65 86 M44 65 L86 65" stroke={spec.accent} strokeWidth="2" />
        ) : world === 'acid' ? (
          <polygon points="65,46 82,65 65,84 48,65" fill={spec.accent} />
        ) : (
          <path
            d="M65 47 L69 59 L82 60 L71.5 67.5 L75 80 L65 72.5 L55 80 L58.5 67.5 L48 60 L61 59 Z"
            fill={spec.accent}
          />
        )}
      </svg>
    </div>
  );
}

/** World-native hero word flourish (zero adjacent clipping!). */
export function AtlasHeroDecoration({
  world,
  active,
}: {
  world: AtlasWorldId;
  active: boolean;
}) {
  const spec = ATLAS_WORLDS[world];
  if (world === 'riso') {
    return (
      <svg
        viewBox="0 0 260 120"
        preserveAspectRatio="none"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-[8%] -inset-y-[16%] w-[116%] h-[132%] z-10"
      >
        <path
          d="M20 30 C76 6 202 8 242 38 C264 60 238 102 174 110 C96 116 14 98 12 56 C11 36 46 20 116 16"
          stroke={spec.accent}
          strokeWidth="5.2"
          strokeLinecap="round"
          style={{
            strokeDasharray: 660,
            strokeDashoffset: active ? 0 : 660,
            transition: 'stroke-dashoffset 260ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        />
      </svg>
    );
  }
  if (world === 'blue') {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute -top-5 inset-x-0 flex items-center gap-1 text-[8px] font-mono tracking-widest opacity-85" style={{ color: spec.accent }}>
        <span className="h-px flex-1" style={{ backgroundColor: spec.accent }} />
        <span>REF:A1</span>
        <span className="h-px flex-1" style={{ backgroundColor: spec.accent }} />
      </div>
    );
  }
  if (world === 'acid') {
    return (
      <>
        <span aria-hidden="true" className="pointer-events-none absolute -left-3 top-0 bottom-0 w-2 border-y-[3px] border-l-[3px]" style={{ borderColor: active ? spec.accent : spec.ink }} />
        <span aria-hidden="true" className="pointer-events-none absolute -right-3 top-0 bottom-0 w-2 border-y-[3px] border-r-[3px]" style={{ borderColor: active ? spec.accent : spec.ink }} />
      </>
    );
  }
  // Noir / Dusk / Kino: razor accent underline bar sweeping underneath
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute left-0 right-0 -bottom-1.5 h-[4px] origin-left transition-transform duration-200"
      style={{
        backgroundColor: spec.accent,
        transform: `scaleX(${active ? 1 : 0.14})`,
      }}
    />
  );
}

/** Single curated signature artifact per world in the bottom-right corner. */
export function AtlasWorldArtifact({
  world,
  spinClassName = '',
  className = '',
}: {
  world: AtlasWorldId;
  spinClassName?: string;
  className?: string;
}) {
  const spec = ATLAS_WORLDS[world];
  if (world === 'riso') {
    return (
      <svg viewBox="0 0 140 86" fill="none" aria-hidden="true" className={className}>
        <rect x="2" y="2" width="136" height="82" fill={spec.surface} stroke={spec.ink} strokeWidth="2" />
        <circle cx="42" cy="43" r="24" fill={spec.accent} opacity="0.88" />
        <circle cx="49" cy="41" r="24" fill={spec.ink} opacity="0.85" />
        <circle cx="42" cy="43" r="7" fill={spec.surface} />
        <rect x="84" y="20" width="40" height="10" fill={spec.accent} />
        <rect x="84" y="36" width="40" height="6" fill={spec.ink} />
        <rect x="84" y="48" width="28" height="6" fill={spec.ink} opacity="0.55" />
        <text x="84" y="70" fontSize="6.5" fill={spec.ink} fontFamily={spec.monoFont} letterSpacing="1">DRUM 02</text>
      </svg>
    );
  }
  if (world === 'noir') {
    return (
      <svg viewBox="0 0 146 82" fill="none" aria-hidden="true" className={className}>
        <rect x="2" y="2" width="142" height="78" fill={spec.surface} stroke={spec.ink} strokeWidth="1.5" strokeOpacity="0.6" />
        {[14, 24, 34, 44, 54].map((y) => (
          <line key={y} x1="12" y1={y} x2="134" y2={y - 4} stroke={y === 34 ? spec.accent : spec.ink} strokeWidth={y === 34 ? 4 : 2.5} opacity={y === 34 ? 0.92 : 0.45} />
        ))}
        <text x="14" y="70" fontSize="7.2" fill={spec.accent} fontFamily={spec.monoFont} letterSpacing="1.6">EXHIBIT A · 03:00</text>
      </svg>
    );
  }
  if (world === 'blue') {
    return (
      <svg viewBox="0 0 150 86" fill="none" aria-hidden="true" className={className}>
        <rect x="2" y="2" width="146" height="82" fill="none" stroke={spec.ink} strokeWidth="1.2" opacity="0.7" />
        <circle cx="46" cy="43" r="24" stroke={spec.accent} strokeWidth="1.2" strokeDasharray="4 3" />
        <circle cx="46" cy="43" r="14" stroke={spec.ink} strokeWidth="1.2" />
        <line x1="16" y1="43" x2="76" y2="43" stroke={spec.ink} strokeWidth="0.9" opacity="0.65" />
        <line x1="46" y1="13" x2="46" y2="73" stroke={spec.ink} strokeWidth="0.9" opacity="0.65" />
        <path d="M84 58 L98 28 L114 48 L132 22" stroke={spec.accent} strokeWidth="1.8" />
        <text x="84" y="72" fontSize="6.5" fill={spec.ink} fontFamily={spec.monoFont} letterSpacing="1.4">ELEV · 1:1</text>
      </svg>
    );
  }
  if (world === 'acid') {
    return (
      <svg viewBox="0 0 152 80" fill="none" aria-hidden="true" className={className}>
        <rect x="2" y="2" width="148" height="76" fill={spec.surface} stroke={spec.accent} strokeWidth="2" />
        <path d="M12 42 L28 42 L38 18 L52 62 L66 12 L80 66 L94 26 L108 52 L120 40 L140 40" stroke={spec.accent} strokeWidth="2.8" strokeLinejoin="miter" />
        <text x="12" y="70" fontSize="7" fill={spec.ink} fontFamily={spec.monoFont} letterSpacing="1.2">SIG:OVERDRIVE</text>
      </svg>
    );
  }
  if (world === 'dusk') {
    return (
      <svg viewBox="0 0 156 68" fill="none" aria-hidden="true" className={className}>
        <rect x="2" y="2" width="152" height="64" fill={spec.surface} stroke={spec.ink} strokeWidth="1.4" strokeOpacity="0.55" />
        {Array.from({ length: 8 }).map((_, i) => (
          <React.Fragment key={i}>
            <rect x={10 + i * 18} y="6" width="8" height="5" rx="1" fill={spec.ink} opacity="0.55" />
            <rect x={10 + i * 18} y="57" width="8" height="5" rx="1" fill={spec.ink} opacity="0.55" />
          </React.Fragment>
        ))}
        <rect x="12" y="16" width="60" height="36" fill="#0C060A" stroke={spec.accent} strokeWidth="1.2" />
        <rect x="82" y="16" width="62" height="36" fill="#0C060A" stroke={spec.ink} strokeOpacity="0.35" />
        <circle cx="42" cy="34" r="11" fill={spec.accent} opacity="0.58" />
        <text x="86" y="48" fontSize="6.5" fill={spec.ink} fontFamily={spec.monoFont} opacity="0.72">36A · 400</text>
      </svg>
    );
  }
  // Kino: dual film reel frame
  return (
    <svg viewBox="0 0 148 76" fill="none" aria-hidden="true" className={className}>
      <rect x="2" y="2" width="144" height="72" fill={spec.surface} stroke={spec.ink} strokeWidth="1.4" strokeOpacity="0.6" />
      <g className={spinClassName} style={{ transformOrigin: '42px 38px' }}>
        <circle cx="42" cy="38" r="21" stroke={spec.ink} strokeWidth="2" />
        <circle cx="42" cy="38" r="5" fill={spec.accent} />
        <circle cx="42" cy="24" r="4" fill={spec.ink} opacity="0.65" />
        <circle cx="42" cy="52" r="4" fill={spec.ink} opacity="0.65" />
        <circle cx="28" cy="38" r="4" fill={spec.ink} opacity="0.65" />
        <circle cx="56" cy="38" r="4" fill={spec.ink} opacity="0.65" />
      </g>
      <text x="74" y="34" fontSize="8" fill={spec.accent} fontFamily={spec.monoFont} fontWeight="700" letterSpacing="1.6">REEL 01</text>
      <text x="74" y="48" fontSize="6.8" fill={spec.ink} fontFamily={spec.monoFont} opacity="0.75" letterSpacing="1.2">2.39:1 · 24FPS</text>
    </svg>
  );
}

/** Curated top-left editorial specimen matched to each world. */
export function AtlasTopSpecimen({ world, className = '' }: { world: AtlasWorldId; className?: string }) {
  const spec = ATLAS_WORLDS[world];
  return (
    <div
      aria-hidden="true"
      className={`border px-2.5 py-1.5 font-mono text-[8px] uppercase tracking-[0.2em] ${className}`}
      style={{
        borderColor: world === 'blue' || world === 'acid' ? spec.accent : spec.inkMuted,
        color: spec.ink,
        backgroundColor: spec.isLight ? 'rgba(250, 245, 232, 0.85)' : 'rgba(8, 8, 10, 0.68)',
      }}
    >
      <div className="flex items-center gap-2">
        <span className="inline-block w-2 h-2 rounded-full" style={{ backgroundColor: spec.accent }} />
        <span className="font-bold">{spec.label}</span>
        <span style={{ color: spec.inkMuted }}>{'//'}</span>
        <span style={{ color: spec.inkMuted }}>{spec.vibe}</span>
      </div>
    </div>
  );
}

/** World-native ticket / barcode / title block underneath the halftone print. */
export function AtlasTicketStrip({
  world,
  trackId,
  title,
  artist,
  durationMs,
  className = '',
}: {
  world: AtlasWorldId;
  trackId: string;
  title: string;
  artist: string;
  durationMs: number;
  className?: string;
}) {
  const spec = ATLAS_WORLDS[world];
  const bars = buildBarcodeBars(`${world}|${trackId || title}`);
  const totalWidth = bars.length ? bars[bars.length - 1].x + bars[bars.length - 1].w : 80;
  const fg = world === 'blue' ? spec.ink : spec.isLight ? spec.ink : '#0A0B0D';
  const bg = world === 'blue' ? spec.surface : world === 'acid' ? spec.accent : spec.isLight ? spec.surface : '#EDE8DD';

  return (
    <div
      aria-hidden="true"
      className={className}
      style={{
        backgroundColor: bg,
        color: fg,
        border: `2px solid ${world === 'blue' ? spec.accent : '#0A0A0C'}`,
        boxShadow: `5px 5px 0 ${spec.shadow}`,
      }}
    >
      <div className="flex items-center justify-between font-mono text-[8px] tracking-[0.18em] uppercase border-b pb-1" style={{ borderColor: `${fg}55` }}>
        <span className="font-bold">{formatCatalogCode(trackId || title, `${spec.ticketTag.slice(0, 2)}.`)}</span>
        <span className="px-1 font-bold" style={{ backgroundColor: world === 'acid' ? '#060706' : spec.accent, color: world === 'acid' ? spec.accent : world === 'riso' || world === 'kino' ? '#FAF6EE' : '#0A0A0C' }}>
          {formatAtlasTime(durationMs)}
        </span>
      </div>
      <div className="mt-1 truncate text-[10px] font-black uppercase tracking-tight">{title || 'UNTITLED'}</div>
      <div className="truncate font-mono text-[8px] uppercase opacity-75">{artist || 'ARCHIVE PRESS'}</div>
      <svg viewBox={`0 0 ${Math.max(40, totalWidth)} 18`} className="mt-1.5 h-4 w-full">
        {bars.map((b, i) => (
          <rect key={i} x={b.x} y={0} width={b.w} height={18} fill={fg} />
        ))}
      </svg>
    </div>
  );
}

/** Six distinct GATEKEEP. logo masthead treatments for ControlBar when ATLAS is active. */
export function AtlasLogoBadge({ world }: { world: AtlasWorldId }) {
  const spec = ATLAS_WORLDS[world];
  return (
    <span
      className="relative inline-flex items-baseline px-2.5 py-1.5 leading-none border-2 transition-colors duration-300"
      style={{
        backgroundColor: world === 'acid' ? spec.accent : world === 'blue' ? spec.surface : world === 'riso' ? spec.ink : spec.ink,
        color: world === 'acid' ? '#060706' : world === 'blue' ? spec.ink : spec.ground,
        borderColor: world === 'blue' ? spec.accent : spec.shadow,
        fontFamily: spec.heroFont,
        fontWeight: spec.heroWeight,
        fontStyle: spec.heroStyle,
        letterSpacing: world === 'blue' ? '0.14em' : '0.06em',
        boxShadow: `3px 3px 0 ${world === 'acid' ? '#F3F5EF' : spec.accent}, 5px 5px 0 ${spec.shadow}`,
        transform: world === 'riso' ? 'rotate(-2deg)' : world === 'noir' ? 'rotate(-1deg)' : 'none',
      }}
    >
      <span className="text-[12px] sm:text-[13px]">GATEKEEP</span>
      <span
        className="text-[15px] sm:text-[16px] leading-none ml-[1px]"
        style={{ color: world === 'acid' ? '#060706' : spec.accent }}
      >
        .
      </span>
    </span>
  );
}
