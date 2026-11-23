'use client';

import React, { useState, useEffect } from 'react';

interface PulseData {
  city: string;
  isCampus: boolean;
  campusName: string | null;
  activeCount: number;
  pulseText: string;
}

export function LivePulseBadge({ className = '' }: { className?: string }) {
  const [pulse, setPulse] = useState<PulseData>({
    city: 'Gandhinagar',
    isCampus: false,
    campusName: null,
    activeCount: 2,
    pulseText: '2 listeners in Gandhinagar right now',
  });

  useEffect(() => {
    let mounted = true;
    fetch('/api/telemetry/session')
      .then((res) => res.json())
      .then((data) => {
        if (mounted && data?.pulseText) {
          setPulse(data);
        }
      })
      .catch(() => {
        // Fallback default remains
      });

    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/40 border border-white/10 backdrop-blur-md text-[9px] font-mono tracking-widest uppercase text-neutral-300 select-none ${className}`}
      title={pulse.isCampus ? 'Connected from Campus Network' : 'Live Listeners Pulse'}
    >
      <span className="relative flex h-1.5 w-1.5">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500 shadow-[0_0_6px_#10B981]" />
      </span>
      <span className="truncate max-w-[200px] sm:max-w-none text-emerald-400/90 font-medium">
        {pulse.pulseText}
      </span>
    </div>
  );
}

export default LivePulseBadge;
