'use client';

import { lightGraphics } from '@/lib/lightGraphics';

import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Disc3, Search, X } from 'lucide-react';
import { AmbientUnderglow } from '@/components/AmbientUnderglow';
import { FloraGatekeepLogo } from './FloraGatekeepLogo';
import styles from './Catalog.module.css';

interface DialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  testId?: string;
}

function Surface({ title, onClose, children, testId }: Omit<DialogProps, 'open'>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const reduced = useReducedMotion() || lightGraphics();
  useLayoutEffect(() => {
    const el = dialog.current!;
    const trigger = document.activeElement;
    const desktop = window.matchMedia('(hover: hover) and (pointer: fine) and (min-height: 540px)').matches;
    const initial = el.querySelector<HTMLElement>(desktop ? 'input[type="search"]' : 'h1');
    initial?.setAttribute('autofocus', '');
    el.showModal();
    initial?.focus({ preventScroll: true });
    return () => {
      el.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);
  return (
    <motion.dialog ref={dialog} className={styles.stage} aria-label={title}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
      onKeyDown={event => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          onClose();
          return;
        }
        // Let the focused control handle activation, including Space on a button.
        if (event.key === ' ' || event.key.startsWith('Arrow')) event.stopPropagation();
      }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0 : 0.16 }} data-testid={testId ? 'search-overlay' : undefined}>
      <motion.div className={styles.panelFrame}
        initial={{ y: reduced ? 0 : 6 }} animate={{ y: 0 }} exit={{ y: reduced ? 0 : 4 }}
        transition={{ duration: reduced ? 0 : 0.18, ease: 'easeOut' }}>
        <div className={styles.panel} data-testid={testId}>
          {children}
        </div>
        <AmbientUnderglow insetClass="inset-x-10 sm:inset-x-16" lineInsetClass="inset-x-14 sm:inset-x-24" />
      </motion.div>
    </motion.dialog>
  );
}

export function CatalogDialog({ open, ...props }: DialogProps) {
  return <AnimatePresence>{open && <Surface {...props} />}</AnimatePresence>;
}

interface HeaderProps {
  title: string;
  query: string;
  placeholder: string;
  onQuery: (value: string) => void;
  onClose: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
  prominent?: boolean;
}

export function CatalogHeader({ title, query, placeholder, onQuery, onClose, inputRef, prominent = false }: HeaderProps) {
  return (
    <header className={prominent ? styles.headerProminent : styles.header}>
      <div className={styles.identity}><FloraGatekeepLogo /><h1 tabIndex={-1}>{title}</h1></div>
      <div className={prominent ? styles.searchProminent : styles.search}>
        <Search size={16} strokeWidth={1.6} aria-hidden="true" />
        <input ref={inputRef} type="search" aria-label={placeholder} placeholder={placeholder}
          onKeyDown={event => {
            if (event.key !== 'ArrowDown' || event.nativeEvent.isComposing) return;
            const first = event.currentTarget.closest('dialog')?.querySelector<HTMLButtonElement>('[data-search-result]:enabled');
            if (first) { event.preventDefault(); first.focus(); }
          }}
          value={query} autoComplete="off" onChange={event => onQuery(event.target.value)} />
        {query && <button type="button" className={styles.icon} aria-label="Clear search"
          onClick={() => { onQuery(''); inputRef.current?.focus(); }}><X size={14} /></button>}
      </div>
      <button type="button" className={styles.close} onClick={onClose} aria-label={`Close ${title}`}
        title="Close (Esc)"><X size={19} strokeWidth={1.5} /></button>
    </header>
  );
}

export function Cover({ src, priority = false, initials, onUnavailable }: {
  src?: string; priority?: boolean; initials?: string; onUnavailable?: () => void;
}) {
  return <span className={styles.cover}>
    <span aria-hidden="true" className={styles.missing}>{initials || <Disc3 size={20} strokeWidth={1.3} />}</span>
    {src && <img key={src} src={src} width="320" height="320" alt="" loading={priority ? 'eager' : 'lazy'}
      decoding="async" onError={event => { event.currentTarget.hidden = true; onUnavailable?.(); }} />}
  </span>;
}

export function duration(ms: number) {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  const sec = Math.floor(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
