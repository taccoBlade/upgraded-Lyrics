'use client';
import { openSpotifyExperience } from './SpotifyWelcome';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Copy, ExternalLink, X } from 'lucide-react';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { getRedirectUri, initiateSpotifyLogin } from '@/lib/spotifyAuth';
import { SpotifyBrandIcon } from '@/components/auth/SpotifyLoginButton';

const stages = ['Open dashboard', 'Fill in details', 'Connect'];
const progressKey = 'gatekeep_spotify_setup_step';
const validId = /^[a-f0-9]{32}$/i;
const primary = 'inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-3 text-sm font-semibold text-black hover:bg-emerald-300';
const secondary = 'text-sm text-neutral-300 underline underline-offset-4 hover:text-white';

function CopyField({ label, value }: { label: string; value: string }) {
  const [status, setStatus] = useState('');
  const input = useRef<HTMLInputElement>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus('Copied');
    } catch {
      input.current?.focus();
      input.current?.select();
      setStatus('Selected. Use your device’s Copy command.');
    }
  }
  return <div className="rounded-xl border border-white/15 bg-white/[.035] px-3 py-2">
    <label className="block text-xs text-neutral-400">
      {label}
      <input ref={input} readOnly value={value} onFocus={e => e.target.select()} className="mt-1 block w-full bg-transparent text-sm text-white" />
    </label>
    <button type="button" onClick={copy} aria-label={'Copy ' + label} className="mt-1 inline-flex items-center gap-1.5 py-1 text-xs text-emerald-300">
      {status === 'Copied' ? <Check size={13}/> : <Copy size={13}/>} Copy
    </button> <span role="status" className="text-xs text-neutral-300">{status}</span>
  </div>;
}

function Example({ image, label }: { image: string; label: string }) {
  return <details className="rounded-xl border border-white/10 bg-black/30">
    <summary className="cursor-pointer px-3 py-2 text-sm text-neutral-300">{label}</summary>
    <img src={'/tutorial/' + image + '.png'} alt={label} className="w-full rounded-b-xl" loading="lazy" />
  </details>;
}

export function SpotifySetupModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const authenticated = useSpotifyStore(s => s.isAuthenticated);
  const saveClientId = useSpotifyStore(s => s.saveClientId);
  const logout = useSpotifyStore(s => s.logout);
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [id, setId] = useState('');
  const [uri, setUri] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setUri(getRedirectUri());
    try {
      const saved = localStorage.getItem('vibesync_spotify_client_id') || '';
      const progress = sessionStorage.getItem(progressKey);
      setId(saved);
      setStep(validId.test(saved) ? 2 : progress === '2' ? 2 : progress === '1' ? 1 : 0);
    } catch { /* The guide also works without saved progress. */ }
    setBusy(false);
    setError('');
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, [isOpen]);
  function go(next: number) {
    setStep(next);
    setError('');
    if (body.current) body.current.scrollTop = 0;
    try { sessionStorage.setItem(progressKey, String(next)); } catch {}
  }
  async function connect() {
    const value = id.trim();
    if (!validId.test(value)) {
      setError('Copy the 32 letters and numbers next to Client ID in your Spotify app settings.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      saveClientId(value);
      usePlayerStore.getState().setVisualizerMode('constellation');
      await initiateSpotifyLogin(value);
    } catch (err: unknown) {
      console.error('Failed to initiate Spotify login:', err);
      const message = err instanceof Error ? err.message : String(err);
      setError(`Spotify sign-in couldn’t start: ${message}`);
      setBusy(false);
    }
  }

  if (!isOpen) return null;
  return <dialog ref={dialog} onCancel={e => { e.preventDefault(); onClose(); }} aria-labelledby="spotify-setup-title"
    className="fixed inset-0 m-auto w-[min(34rem,calc(100%-1.5rem))] max-h-[90dvh] overflow-hidden rounded-2xl border border-white/15 bg-[#101412] p-0 text-white shadow-2xl backdrop:bg-black/80">
    <div className="flex max-h-[90dvh] flex-col">
      <header className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
        <SpotifyBrandIcon className="h-7 w-7" fill="#1ed760"/>
        <h2 id="spotify-setup-title" className="flex-1 text-lg font-semibold">{authenticated ? 'Spotify connection' : 'Connect your Spotify'}</h2>
        <button aria-label="Close setup" onClick={onClose} className="rounded-full p-2 hover:bg-white/10"><X size={18}/></button>
      </header>
      {!authenticated && <nav aria-label="Setup steps" className="grid grid-cols-3 gap-2 px-5 pt-4">
        {stages.map((name, i) => <button key={name} onClick={() => go(i)} aria-current={step === i ? 'step' : undefined}
          className={'border-t-2 py-2 text-left text-xs ' + (step === i ? 'border-emerald-400 text-emerald-300' : 'border-white/15 text-neutral-400')}>{i + 1}. {name}</button>)}
      </nav>}
      <div ref={body} className="min-h-0 space-y-4 overflow-y-auto px-5 py-5 text-sm leading-relaxed text-neutral-300">
        {!authenticated && (
          <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100">
            <p className="font-semibold text-amber-300 m-0">
              Spotify Client ID Required · Spotify Premium Only
            </p>
            <p className="mt-1 text-neutral-200 leading-relaxed m-0">
              Add your own Spotify Client ID to enable external Spotify playback. Direct Spotify control requires a{' '}
              <strong className="text-white">Spotify Premium</strong> account — free listeners can stream any song natively in GATEKEEP without adding a Client ID.
            </p>
          </div>
        )}
        {authenticated ? <>
          <p>Your Spotify account is connected to GATEKEEP.</p>
          <div className="flex flex-col items-start gap-3 pt-1">
            <button className={`${primary} w-full`} onClick={() => { onClose(); openSpotifyExperience('import'); }}>Import a Spotify playlist</button>
            <div className="flex flex-wrap items-center justify-between gap-4 w-full pt-1">
              <button className={secondary} onClick={() => { onClose(); openSpotifyExperience('lyrics'); }}>Visualize Spotify lyrics</button>
              <button className="text-sm text-neutral-400 underline underline-offset-4 hover:text-red-300" onClick={() => { logout(); onClose(); }}>Disconnect Spotify</button>
            </div>
          </div>
        </> : step === 0 ? <>
          <h3 className="text-xl font-semibold text-white">Add a Spotify Client ID (Premium only)</h3>
          <p>To stream directly from Spotify, create a free Spotify app to get your personal Client ID. This feature requires a <strong className="text-white">Spotify Premium</strong> account.</p>
          <a className={primary} href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener noreferrer">Open Spotify dashboard <ExternalLink size={15}/></a>
          <p>In the new tab, sign in and choose <strong>Create app</strong>. Keep both tabs open. When you see the App name field, come back here.</p>
          <Example image="step-1" label="Where is Create app?" />
          <button className={secondary} onClick={() => go(2)}>I already have a Client ID</button>
        </> : step === 1 ? <>
          <h3 className="text-xl font-semibold text-white">Fill in Spotify’s form</h3>
          <p>Copy each value into the matching field on the Spotify tab. You can leave Website empty.</p>
          <CopyField label="App name" value="Gatekeep" />
          <CopyField label="App description" value="Show synced lyrics for my Spotify playback." />
          <CopyField label="Redirect URIs" value={uri} />
          <p>Click <strong>Add</strong> beside the redirect address. Under APIs, select <strong>Web API</strong>. Review Spotify’s terms, check the agreement box, then click <strong>Save</strong>.</p>
          <Example image="step-3-after" label="What does an added redirect address look like?" />
          <Example image="step-4" label="Where are the terms and Save button?" />
        </> : <>
          <h3 className="text-xl font-semibold text-white">Add your Spotify Client ID</h3>
          <p>In the Spotify dashboard, open <strong>Gatekeep → Settings → Basic Information</strong> and paste your <strong>Client ID</strong> below (Spotify Premium accounts only).</p>
          <form id="spotify-connect" onSubmit={e => { e.preventDefault(); void connect(); }}>
            <label htmlFor="spotify-id" className="block font-semibold text-white">Client ID</label>
            <input id="spotify-id" value={id} onChange={e => { setId(e.target.value); setError(''); }} autoComplete="off" spellCheck={false} autoCapitalize="none" aria-invalid={Boolean(error)} aria-describedby="spotify-id-help"
              className="mt-2 w-full rounded-xl border border-white/20 bg-black/50 px-3 py-3 font-mono text-sm text-white focus:border-emerald-400" placeholder="Paste your 32-character ID" />
            <p id="spotify-id-help" className="mt-2 text-xs">Gatekeep remembers this ID in this browser. Spotify will ask you to approve the connection.</p>
            {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
          </form>
          <Example image="step-5" label="Where is my Client ID?" />
        </>}
      </div>
      <footer className={`flex shrink-0 items-center gap-2 border-t border-white/10 px-5 py-3 ${authenticated ? 'justify-end' : 'justify-between'}`}>
        {authenticated ? <button className={primary} onClick={onClose}>Done</button> : <>
          {step > 0 ? <button className={secondary} onClick={() => go(step - 1)}>Back</button> :
            <button className={secondary} onClick={() => { onClose(); usePlayerStore.getState().setIsSearchDrawerOpen(true); }}>Browse GATEKEEP Library</button>}
          {step < 2 ? <button className={primary} onClick={() => go(step + 1)}>{step === 0 ? 'I see the form' : 'I saved the app'} <ArrowRight size={15}/></button> :
            <button form="spotify-connect" type="submit" className={primary} disabled={busy}>{busy ? 'Opening Spotify…' : 'Continue to Spotify'} <ArrowRight size={15}/></button>}
        </>}
      </footer>
    </div>
  </dialog>;
}
export default SpotifySetupModal;
