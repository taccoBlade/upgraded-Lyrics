'use client';

import { useEffect, useRef, useState } from 'react';
import { Copy, Globe, RotateCcw, X } from 'lucide-react';
import { usePlayerStore, type VisualizerMode } from '@/stores/usePlayerStore';
import { accountClient } from '@/lib/account/client';
import { useIdentity } from '@/lib/account/session';
import { useAccountFeatureAccess } from '@/lib/account/entitlements';
import { authentic, controls, decodeRemix, encodeRemix, isTheme, knobs, overrides, parseRemix, themeNames, type Remix } from '@/lib/remix';
import { useRemix, useRemixStore } from '@/lib/useRemix';
import { useLiteMode } from '@/lib/lightGraphics';
import styles from './RemixStudio.module.css';

function configs(input: unknown) {
  const out: Partial<Record<VisualizerMode, Remix>> = {};
  if (input && typeof input === 'object') {
    for (const [key, value] of Object.entries(input)) {
      const config = parseRemix(value);
      if (isTheme(key) && config) out[key] = config;
    }
  }
  return out;
}

const keyFor = (id: string) => 'gatekeep.remix.v1.' + id;

export function RemixStudio() {
  const owner = useAccountFeatureAccess('themeRemix');
  const id = useIdentity(s => s.user?.id);
  const theme = usePlayerStore(s => s.visualizerMode);
  const open = useRemixStore(s => s.open);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const mode = params.get('theme');
    const config = decodeRemix(params.get('remix'));
    if (isTheme(mode) && config) {
      useRemixStore.setState({ shared: { [mode]: config } });
      usePlayerStore.getState().setVisualizerMode(mode);
    }

    const abort = new AbortController();
    let loading = false;
    async function refresh() {
      if (loading || document.hidden) return;
      loading = true;
      const previous = useRemixStore.getState().live;
      try {
        const response = await fetch('/api/theme-remix', { signal: abort.signal });
        if (!response.ok) throw new Error();
        const live = configs(await response.json());
        if (!abort.signal.aborted && previous === useRemixStore.getState().live) {
          if (JSON.stringify(previous) !== JSON.stringify(live)) useRemixStore.setState({ live });
          setOffline(false);
        }
      } catch { if (!abort.signal.aborted) setOffline(true); }
      finally { loading = false; }
    }
    void refresh();
    const interval = setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      abort.abort();
      clearInterval(interval);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  useEffect(() => {
    let drafts = {};
    if (owner && id) {
      try { drafts = configs(JSON.parse(localStorage.getItem(keyFor(id)) || '{}')); } catch {}
    }
    useRemixStore.setState({ drafts, draftOwner: owner && id ? id : null, open: false });
  }, [owner, id]);

  if (!open || !owner || !id) return null;
  return <Editor key={theme} theme={theme} id={id} offline={offline} />;
}

function Editor({ theme, id, offline }: { theme: VisualizerMode; id: string; offline: boolean }) {
  const config = useRemix(theme);
  const live = useRemixStore(s => s.live[theme] ?? authentic);
  const lite = useLiteMode();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const close = () => useRemixStore.setState({ open: false });
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeButton.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') useRemixStore.setState({ open: false });
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  function save(value?: Remix) {
    const state = useRemixStore.getState();
    if (state.draftOwner !== id) return;
    const drafts = { ...state.drafts };
    if (value) drafts[theme] = value;
    else delete drafts[theme];
    if (state.shared[theme]) {
      const url = new URL(location.href);
      url.searchParams.delete('theme');
      url.searchParams.delete('remix');
      history.replaceState(history.state, '', url);
    }
    useRemixStore.setState({ drafts, shared: { ...state.shared, [theme]: undefined } });
    setConfirm(false);
    setMessage('');
    try { localStorage.setItem(keyFor(id), JSON.stringify(drafts)); }
    catch { setMessage('Storage unavailable. Changes are temporary.'); }
  }

  async function copy() {
    const link = new URL('/', location.origin);
    link.searchParams.set('theme', theme);
    link.searchParams.set('remix', encodeRemix(config));
    try {
      await navigator.clipboard.writeText(link.href);
      setMessage('Remix link copied.');
    } catch { setMessage(link.href); }
  }

  async function publish() {
    if (!confirm) { setConfirm(true); return; }
    setBusy(true);
    try {
      const { data } = await accountClient().auth.getSession();
      if (!data.session || data.session.user.id !== id) throw new Error();
      const response = await fetch('/api/theme-remix', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + data.session.access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme, config: overrides(config) }),
      });
      if (!response.ok) throw new Error();
      useRemixStore.setState(s => ({ live: { ...s.live, [theme]: config } }));
      const current = useRemixStore.getState();
      if (current.draftOwner === id && (current.shared[theme] ?? current.drafts[theme] ?? config) === config) save();
      setMessage('Published. Listeners will see this look shortly.');
    } catch { setMessage('Could not publish. Check your owner session and connection.'); }
    finally { setBusy(false); setConfirm(false); }
  }

  return (
    <aside role="dialog" aria-label="Theme Remix Studio" className={styles.drawer}>
      <header>
        <div><small>REMIX STUDIO</small><h2>{themeNames[theme]}</h2></div>
        <button ref={closeButton} aria-label="Close Remix Studio" onClick={close}><X size={17} /></button>
      </header>
      <div className={styles.scroll}>
        <p>{offline ? 'Public settings unavailable.' : encodeRemix(live) === encodeRemix(config)
          ? 'Showing the public look.' : 'Private preview on this device.'}
          {lite && ' Lite Mode limits effects.'}</p>
        <fieldset disabled={busy}>
          {knobs.map(k => {
            if (k === 'mercury' && theme !== 'void' && theme !== 'depth-flow') return null;
            if (k === 'tape' && theme !== 'thermal-flir' && theme !== 'js-terminal') return null;
            if (k === 'ink' && theme !== 'xerox-89' && theme !== 'unsent') return null;
            if (k === 'dissolve' && (theme === 'type-garden' || theme === 'constellation')) return null;
            if (['stars', 'trails', 'drift'].includes(k) && theme !== 'constellation') return null;
            if (['flowers', 'petals', 'sway'].includes(k) && theme !== 'type-garden') return null;
            const [name, min, max] = controls[k];
            const value = config[k];
            return <label key={k}>
              {name}<output>{k === 'scale' ? (value / 100).toFixed(2) + '×' : value + '%'}</output>
              <input type="range" min={min} max={max} value={value} aria-label={name}
                onChange={e => save({ ...config, [k]: e.target.valueAsNumber })} />
              {k === 'motion' && <span className={styles.ends}>Calm <span>Energetic</span></span>}
            </label>;
          })}
          <label>Accent tint
            <input type="color" value={config.tint || '#ffffff'} onChange={e => save({ ...config, tint: e.target.value })} />
          </label>
          <button onClick={() => save({ ...config, tint: '' })}>Reset to Authentic</button>
          <button onClick={() => save()}>Use public look</button>
        </fieldset>
      </div>
      <footer>
        <p role="status">{confirm ? 'Replace the public look for ' + themeNames[theme] + '?' : message}</p>
        <button disabled={busy} onClick={() => save(authentic)}><RotateCcw size={14} /> Reset to Default</button>
        <button disabled={busy} onClick={copy}><Copy size={14} /> Copy Remix Link</button>
        <button disabled={busy} className={styles.publish} onClick={publish}>
          <Globe size={14} /> {busy ? 'Publishing…' : confirm ? 'Confirm public update' : 'Publish to public'}
        </button>
        {confirm && !busy && <button onClick={() => setConfirm(false)}>Cancel</button>}
      </footer>
    </aside>
  );
}
