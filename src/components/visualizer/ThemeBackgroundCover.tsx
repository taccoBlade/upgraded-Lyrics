'use client';

import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useThemeTransition } from './ThemeTransitionOrchestrator';

export function ThemeBackgroundCover() {
  const { phase, displayedTrack, displayedMode } = useThemeTransition();

  const isBespokeTheme = [
    'constellation',
    'js-terminal',
    'swiss-editorial',
    'thermal-flir',
    'spotify-card-3d',
    'riot-zone',
    'void',
    'xerox-89',
    'liquid-type',
  ].includes(displayedMode);

  const albumArt = displayedTrack?.albumArt;

  // Background blur opacity depending on theme
  const bgOpacity = useMemo(() => {
    if (displayedMode === 'js-terminal' || displayedMode === 'constellation') return 0; // Constellation & Terminal handle own background
    if (displayedMode === 'void') return 0.08;
    if (displayedMode === 'swiss-editorial') return 0.06;
    if (displayedMode === 'thermal-flir') return 0.18;
    if (displayedMode === 'xerox-89') return 0.12;
    if (displayedMode === 'riot-zone') return 0.14;
    return isBespokeTheme ? 0.15 : 0.3;
  }, [displayedMode, isBespokeTheme]);

  return (
    <div className="fixed inset-0 -z-20 overflow-hidden bg-[#040507]" aria-hidden="true">
      {/* 1. Base Ambient Artwork Blur Layer with Smooth Cinematic Cross-Dissolve */}
      <AnimatePresence>
        {Boolean(albumArt) && (
          <motion.div
            key={`${albumArt}-${displayedMode}`}
            initial={{ opacity: 0, scale: 1.05 }}
            animate={{ opacity: bgOpacity, scale: 1.0 }}
            exit={{ opacity: 0, scale: 1.0, transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] } }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 w-full h-full"
          >
            <img
              src={albumArt}
              alt=""
              crossOrigin="anonymous"
              className="h-full w-full object-cover blur-[80px] saturate-125 scale-110 pointer-events-none"
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. Theme-Specific Cinematic Overlay Effects */}

      {/* JS Terminal: CRT scanline beam sweep */}
      {displayedMode === 'js-terminal' && phase !== 'idle' && (
        <motion.div
          key="terminal-scan-beam"
          initial={{ top: '-10%', opacity: 0 }}
          animate={{ top: ['0%', '100%'], opacity: [0, 0.8, 0.8, 0] }}
          transition={{ duration: 0.55, ease: 'linear' }}
          className="absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-[#00FF66] to-transparent shadow-[0_0_15px_#00FF66] pointer-events-none z-10"
        />
      )}

      {/* Swiss Editorial: Vermillion Slash Curtain Wipe */}
      {displayedMode === 'swiss-editorial' && phase !== 'idle' && (
        <motion.div
          key="swiss-vermillion-slash"
          initial={{ scaleY: 0 }}
          animate={phase === 'exit' ? { scaleY: [0, 1] } : { scaleY: [1, 0] }}
          transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
          style={{ originY: phase === 'exit' ? 0 : 1 }}
          className="absolute inset-0 bg-[#FF3B30] pointer-events-none z-20"
        />
      )}

      {/* Thermal FLIR: Sensor Heat Bloom & Infrared Flash */}
      {displayedMode === 'thermal-flir' && phase !== 'idle' && (
        <motion.div
          key="flir-heat-bloom"
          initial={{ opacity: 0 }}
          animate={
            phase === 'exit'
              ? { opacity: [0, 0.9, 0.95], backgroundColor: ['#000', '#FF3028', '#FFFFFF'] }
              : { opacity: [0.9, 0.3, 0], backgroundColor: ['#020418', '#38004C', '#000'] }
          }
          transition={{ duration: phase === 'exit' ? 0.6 : 0.9, ease: 'easeInOut' }}
          className="absolute inset-0 pointer-events-none z-20 mix-blend-screen"
        />
      )}

      {/* Riot Zone: Violent Anarchy Screen Shake Flash */}
      {displayedMode === 'riot-zone' && phase === 'exit' && (
        <motion.div
          key="riot-shake-flash"
          animate={{
            x: [0, -12, 10, -8, 12, -4, 0],
            opacity: [0, 0.4, 0.1, 0.5, 0],
          }}
          transition={{ duration: 0.35, ease: 'linear' }}
          className="absolute inset-0 bg-red-600 pointer-events-none z-20 mix-blend-overlay"
        />
      )}

      {/* Xerox 89: Photocopier Exposure Flash & Scan Bar */}
      {displayedMode === 'xerox-89' && (
        <>
          {phase === 'exit' && (
            <motion.div
              key="xerox-flash"
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0.85, 0] }}
              transition={{ duration: 0.32, ease: 'easeOut' }}
              className="absolute inset-0 bg-white pointer-events-none z-20 mix-blend-difference"
            />
          )}
          {phase === 'enter' && (
            <motion.div
              key="xerox-scan-bar"
              initial={{ top: '0%', opacity: 1 }}
              animate={{ top: '100%', opacity: [1, 1, 0] }}
              transition={{ duration: 0.75, ease: 'linear' }}
              className="absolute inset-x-0 h-4 bg-gradient-to-b from-white/90 via-cyan-200 to-transparent shadow-[0_0_25px_rgba(255,255,255,0.9)] pointer-events-none z-20"
            />
          )}
        </>
      )}

      {/* Void: Gravitational Collapse Singularity Shockwave & Star Birth */}
      {displayedMode === 'void' && phase === 'enter' && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10 overflow-hidden">
          {/* Expanding Celestial Shockwave Ring */}
          <motion.div
            initial={{ scale: 0, opacity: 0.8 }}
            animate={{ scale: [0, 6], opacity: [0.8, 0] }}
            transition={{ duration: 1.4, ease: [0.1, 0.8, 0.2, 1] }}
            className="w-40 h-40 rounded-full border border-white/60 shadow-[0_0_50px_rgba(255,255,255,0.8)]"
          />
          {/* Inner Light Burst Spark */}
          <motion.div
            initial={{ scale: 0, opacity: 1 }}
            animate={{ scale: [0, 1.8, 0], opacity: [1, 0.6, 0] }}
            transition={{ duration: 0.8, ease: 'easeOut' }}
            className="w-12 h-12 rounded-full bg-white shadow-[0_0_80px_#FFFFFF]"
          />
        </div>
      )}

      {/* Liquid Type: Fluid Ripple Warp SVG Filter */}
      {displayedMode === 'liquid-type' && (
        <svg className="hidden">
          <filter id="liquid-bg-warp">
            <feTurbulence
              type="fractalNoise"
              baseFrequency={phase !== 'idle' ? '0.04' : '0.005'}
              numOctaves="3"
              result="warp"
            />
            <feDisplacementMap
              xChannelSelector="R"
              yChannelSelector="G"
              scale={phase !== 'idle' ? '50' : '0'}
              in="SourceGraphic"
              in2="warp"
            />
          </filter>
        </svg>
      )}

      {/* 3. Deep Vignette Radial Mask */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_0%,rgba(4,5,7,0.5)_50%,rgba(4,5,7,0.95)_100%)] pointer-events-none" />
    </div>
  );
}

export default ThemeBackgroundCover;
