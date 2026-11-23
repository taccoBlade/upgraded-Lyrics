'use client';

import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { LyricLine } from '@/lib/lrclib';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { computeLineWordTimings, resolveWordSyncState, type SyncedWord } from '@/lib/wordSyncEngine';
import { SynapseCanvas } from './SynapseCanvas';
import styles from './SynapseMatrix.module.css';

interface SynapseMatrixThemeProps {
  lyrics: LyricLine[];
}

function SynapticTimedLine({ line, words }: { line: LyricLine; words: SyncedWord[] }) {
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);

  const activeWordIndex = useMemo(() => {
    const time = currentTimeMs + syncOffsetMs;
    return resolveWordSyncState(words, time).activeWordIndex;
  }, [words, currentTimeMs, syncOffsetMs]);

  let end = 0;
  const spans = words.map((word, index) => {
    const start = line.text.indexOf(word.text, end);
    if (start < 0) return null;
    const separator = line.text.slice(end, start);
    end = start + word.text.length;

    const phase =
      index < activeWordIndex ? styles.wordPast : index === activeWordIndex ? styles.wordCurrent : styles.wordFuture;

    return (
      <React.Fragment key={`${word.text}-${index}`}>
        {separator}
        <span className={phase}>{word.text}</span>
      </React.Fragment>
    );
  });

  if (spans.includes(null)) {
    return <span>{line.text}</span>;
  }

  return (
    <>
      <span className="sr-only">{line.text}</span>
      <span aria-hidden="true">
        {spans}
        {line.text.slice(end)}
      </span>
    </>
  );
}

export function SynapseMatrixTheme({ lyrics }: SynapseMatrixThemeProps) {
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);

  const activeLine = lyrics[activeLineIndex];
  const previousLine = lyrics[activeLineIndex - 1];
  const nextLine = lyrics[activeLineIndex + 1];

  const words = useMemo(() => {
    return computeLineWordTimings(activeLine, nextLine?.timeMs, currentTrack.durationMs);
  }, [activeLine, nextLine?.timeMs, currentTrack.durationMs]);

  const activeWordIndex = useMemo(() => {
    if (!words.length) return -1;
    const player = usePlayerStore.getState();
    const time = player.currentTimeMs + player.syncOffsetMs;
    return resolveWordSyncState(words, time).activeWordIndex;
  }, [words]);

  return (
    <div className="relative w-full h-full min-h-screen overflow-hidden bg-[#05040a] select-none pointer-events-auto">
      {/* 1. Volumetric Synapse & Point-Cloud Canvas */}
      <SynapseCanvas
        albumArt={currentTrack.albumArt}
        isPlaying={isPlaying}
        activeLineIndex={activeLineIndex}
        activeWordIndex={activeWordIndex}
      />

      {/* 2. Neural HUD Status */}
      <div className={styles.hudOverlay}>
        <div className={styles.hudBadge}>
          <span className={styles.pulseDot} />
          <span>SYNAPSE CORE // V8 NEURAL</span>
        </div>
        <div className={styles.hudBadge}>
          <span>{isPlaying ? 'TRANSMITTING' : 'STANDBY'}</span>
        </div>
      </div>

      {/* 3. High-Voltage Kinetic Lyric Stage */}
      <div className={styles.container}>
        <div className={styles.lyricStage}>
          {activeLine ? (
            <AnimatePresence mode="wait">
              <motion.div
                key={`${currentTrack.id}:${activeLineIndex}`}
                initial={{ opacity: 0, scale: 0.94, filter: 'blur(8px)' }}
                animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                exit={{ opacity: 0, scale: 1.06, filter: 'blur(10px)' }}
                transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                className="flex flex-col items-center gap-4"
              >
                {previousLine && <p className={styles.previousLine}>{previousLine.text}</p>}

                <p className={styles.activeLine} dir="auto">
                  <SynapticTimedLine line={activeLine} words={words} />
                </p>

                {nextLine && <p className={styles.nextLine}>{nextLine.text}</p>}
              </motion.div>
            </AnimatePresence>
          ) : (
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.8 }}
              className={styles.idleCore}
            >
              <h1 className={styles.idleTitle}>SYNAPSE</h1>
              <p className={styles.idleSub}>Neural Dream Matrix Active</p>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
}

export default SynapseMatrixTheme;
