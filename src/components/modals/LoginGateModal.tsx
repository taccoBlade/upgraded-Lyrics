'use client';

import { InstallPromptButton, useInstallPlatform } from '../pwa/InstallPromptButton';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Command,
  Database,
  Download,
  ExternalLink,
  HelpCircle,
  ListMusic,
  LogIn,
  LogOut,
  Minus,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Feather,
  Clapperboard,
  Wallpaper,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { accountClient, accountsEnabled, googleLogin } from '@/lib/account/client';
import {
  useIdentity,
  resolveSync,
  retrySync,
  resumeLibrarySession,
} from '@/lib/account/session';
import { mergeGuestLibrary, exportAccountData } from '@/lib/account/librarySync';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useLiteMode, setLiteMode } from '@/lib/lightGraphics';
import { useCreative } from '@/components/owner/creativeAccess';
import { useRemixStore } from '@/lib/useRemix';
import { saveTheme } from '@/lib/account/themes';
import { getThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';
import {
  DEFAULT_SYNC_OFFSET_MS,
  THEME_MODES,
  usePlayerStore,
  type PreferredPlaybackSource,
} from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { SpotifyBrandIcon } from '@/components/auth/SpotifyLoginButton';
import { useAccountFeatureAccess } from '@/lib/account/entitlements';
import type { DjMixPresetId, DjTransitionBars } from '@/engine/flow';
import type { OwnerStudioConfig } from '@/lib/account/studioSettings';
import { OwnerNexusDiagnosticsPanel } from './OwnerNexusDiagnosticsPanel';
import styles from './Profile.module.css';

type ProfileView =
  | 'profile'
  | 'account'
  | 'preferences'
  | 'connections'
  | 'library'
  | 'support'
  | 'studio'
  | 'merge'
  | 'delete'
  | 'nexus';

const STUDIO_PRESET_OPTIONS: Array<{ id: DjMixPresetId; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'cut_in_fade_out', label: 'Cut in fade out' },
  { id: 'bass_swap', label: 'Bass swap' },
  { id: 'filter_sweep', label: 'Filter sweep' },
  { id: 'fade', label: 'Fade' },
];

const STUDIO_BARS_OPTIONS: Array<{ id: DjTransitionBars; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 2, label: '2 bars' },
  { id: 4, label: '4 bars' },
  { id: 8, label: '8 bars' },
];

export function ProfileButton() {
  const user = useIdentity((s) => s.user);
  const name =
    typeof user?.user_metadata.full_name === 'string' ? user.user_metadata.full_name.trim() : '';
  const source = user?.user_metadata.avatar_url;
  const photo =
    typeof source === 'string' &&
    /^https:\/\/lh[0-9]+\.googleusercontent\.com\/[a-zA-Z0-9_=/.-]+$/.test(source)
      ? source
      : '';
  const [failed, setFailed] = useState('');

  return (
    <button
      type="button"
      className={`${styles.trigger} ${!photo && !name ? '!w-9 !px-0 sm:!w-auto sm:!px-3' : ''}`}
      aria-label="Your account"
      title={name || 'Profile & settings'}
      aria-haspopup="dialog"
      onClick={() => window.dispatchEvent(new Event('gatekeep:account'))}
    >
      {photo && photo !== failed ? (
        <img
          src={photo}
          width={36}
          height={36}
          className="h-full w-full rounded-full object-cover"
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailed(photo)}
        />
      ) : name ? (
        name.slice(0, 1).toUpperCase()
      ) : (
        <>
          <UserRound size={15} />
          <span className="hidden sm:inline">Account</span>
        </>
      )}
    </button>
  );
}

export function LoginGateModal() {
  const { user, status } = useIdentity();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<ProfileView>('profile');
  const installPlatform = useInstallPlatform();
  const [searchQuery, setSearchQuery] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [confirmSignOutAll, setConfirmSignOutAll] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState('');
  const [scope, setScope] = useState<'global' | 'song' | 'playlist'>('global');

  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
  const preferredPlaybackSource = usePlayerStore((s) => s.preferredPlaybackSource);
  const setPreferredPlaybackSource = usePlayerStore((s) => s.setPreferredPlaybackSource);
  const creative = useCreative(state => !!user && state.owner === user.id);
  const lite = useLiteMode();
  const canRemix = useAccountFeatureAccess('themeRemix');
  const isSnowVisible = usePlayerStore((s) => s.isSnowVisible);
  const toggleSnow = usePlayerStore((s) => s.toggleSnow);

  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const setSyncOffsetMs = usePlayerStore((s) => s.setSyncOffsetMs);
  const isFlowEnabled = usePlayerStore((s) => s.isFlowEnabled);
  const setIsFlowEnabled = usePlayerStore((s) => s.setIsFlowEnabled);
  const flowPreset = usePlayerStore((s) => s.flowPreset);
  const setFlowPreset = usePlayerStore((s) => s.setFlowPreset);
  const flowBars = usePlayerStore((s) => s.flowBars);
  const setFlowBars = usePlayerStore((s) => s.setFlowBars);
  const flowSmartSkip = usePlayerStore((s) => s.flowSmartSkip);
  const setFlowSmartSkip = usePlayerStore((s) => s.setFlowSmartSkip);
  const isVaultLibraryEnabled = usePlayerStore((s) => s.isVaultLibraryEnabled);
  const toggleVaultLibrary = usePlayerStore((s) => s.toggleVaultLibrary);
  const setIsMomentsDrawerOpen = usePlayerStore((s) => s.setIsMomentsDrawerOpen);

  const isSpotifyConnected = useSpotifyStore((s) => s.isAuthenticated);
  const spotifyProfileName = useSpotifyStore((s) => s.profileName);
  const spotifyProfileProduct = useSpotifyStore((s) => s.profileProduct);
  const spotifyDevice = useSpotifyStore((s) => s.currentDevice);
  const openSpotifySetup = useSpotifyStore((s) => s.openSetupModal);
  const disconnectSpotify = useSpotifyStore((s) => s.logout);

  const canUseDjMix = useAccountFeatureAccess('djFlowConsole');
  const canUseTheMoment = useAccountFeatureAccess('theMoment');
  const canUseNexusDiagnostics = useAccountFeatureAccess('nexusDiagnostics');
  const canUseVaultLibrary = useAccountFeatureAccess('vaultLibrary');
  const hasOwnerStudio = Boolean(user && canUseDjMix);

  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const show = () => {
      setView('profile');
      setSearchQuery('');
      setOpen(true);
      setMessage('');
    };
    window.addEventListener('gatekeep:account', show);
    if (new URL(window.location.href).searchParams.get('account') === 'open') show();
    return () => window.removeEventListener('gatekeep:account', show);
  }, []);

  useEffect(() => {
    if (!open) return;
    const el = dialog.current!;
    const trigger = document.activeElement;
    el.showModal();
    return () => {
      el.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    setView('profile');
    setSearchQuery('');
    setMessage('');
    setConfirm('');
  }, [user?.id]);

  useEffect(() => {
    if (!hasOwnerStudio) return;
    let cancelled = false;
    void (async () => {
      try {
        const { data } = await accountClient().auth.getSession();
        const token = data.session?.access_token;
        if (!token || cancelled) return;
        const res = await fetch('/api/account/studio', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (!res.ok || cancelled) return;
        const json = (await res.json()) as { config?: OwnerStudioConfig };
        const cfg = json?.config;
        if (!cfg || cancelled) return;
        setSyncOffsetMs(cfg.syncOffsetMs);
        setIsFlowEnabled(cfg.flowEnabled);
        setFlowPreset(cfg.flowPreset);
        setFlowBars(cfg.flowBars);
        setFlowSmartSkip(cfg.flowSmartSkip);
      } catch {
        // Ignore in offline environments
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hasOwnerStudio, setFlowBars, setIsFlowEnabled, setFlowPreset, setFlowSmartSkip, setSyncOffsetMs]);

  async function persistStudioPatch(patch: Partial<OwnerStudioConfig>) {
    if (!hasOwnerStudio) return;
    const state = usePlayerStore.getState();
    const nextConfig: OwnerStudioConfig = {
      syncOffsetMs: patch.syncOffsetMs ?? state.syncOffsetMs,
      flowEnabled: patch.flowEnabled ?? state.isFlowEnabled,
      flowPreset: patch.flowPreset ?? state.flowPreset,
      flowBars: patch.flowBars ?? state.flowBars,
      flowSmartSkip: patch.flowSmartSkip ?? state.flowSmartSkip,
    };

    if (patch.syncOffsetMs !== undefined) setSyncOffsetMs(patch.syncOffsetMs);
    if (patch.flowEnabled !== undefined) setIsFlowEnabled(patch.flowEnabled);
    if (patch.flowPreset !== undefined) setFlowPreset(patch.flowPreset);
    if (patch.flowBars !== undefined) setFlowBars(patch.flowBars);
    if (patch.flowSmartSkip !== undefined) setFlowSmartSkip(patch.flowSmartSkip);

    try {
      const { data } = await accountClient().auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;
      await fetch('/api/account/studio', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(nextConfig),
      });
    } catch {
      // Keep local override active
    }
  }

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Please retry.');
    } finally {
      setBusy(false);
    }
  }

  function openMusicSection(eventName?: 'gatekeep:open-library' | 'gatekeep:open-migrate') {
    setOpen(false);
    useLibraryStore.setState({ activePlaylist: null });
    usePlayerStore.getState().setIsSearchDrawerOpen(true);
    if (eventName) {
      window.dispatchEvent(new Event(eventName));
    }
  }

  async function signOut(everywhere: boolean) {
    const { error } = await accountClient().auth.signOut({ scope: everywhere ? 'global' : 'local' });
    if (error) throw new Error('Sign-out failed. Reconnect and try again.');
  }

  async function download() {
    const payload = await exportAccountData();
    const link = document.createElement('a');
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
    );
    link.href = url;
    link.download = 'gatekeep-personal-library.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function remove() {
    const { data } = await accountClient().auth.getSession();
    const response = await fetch('/api/account/delete', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        Authorization: 'Bearer ' + data.session?.access_token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ confirmation: confirm }),
    });
    if (!response.ok)
      throw new Error(
        response.status === 401
          ? 'Sign in again, then confirm within five minutes.'
          : 'Deletion unavailable. Your request can be retried.',
      );
    await accountClient().auth.signOut({ scope: 'local' });
    setOpen(false);
  }

  const displayName = user
    ? String(user.user_metadata.full_name || user.email || 'Account')
    : 'Guest';
  const initials = displayName
    .split(/\s+/)
    .map((p) => p[0] || '')
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'GK';
  const avatarUrl =
    typeof user?.user_metadata.avatar_url === 'string' &&
    /^https:\/\/lh[0-9]+\.googleusercontent\.com\/[a-zA-Z0-9_=/.-]+$/.test(user.user_metadata.avatar_url)
      ? user.user_metadata.avatar_url
      : '';

  const spotifyAccountSummary = spotifyProfileName
    ? `Connected as ${spotifyProfileName}${spotifyProfileProduct ? ` (${spotifyProfileProduct})` : ''}`
    : spotifyDevice?.name
      ? `Connected · ${spotifyDevice.name}`
      : 'Connected for optional external playback';

  const activeThemeName = getThemeMeta(visualizerMode)?.name || visualizerMode;
  const normalizedFilter = searchQuery.trim().toLowerCase();
  const matchesFilter = (terms: string) =>
    !normalizedFilter || terms.toLowerCase().includes(normalizedFilter);

  const viewTitles: Record<ProfileView, string> = {
    profile: 'PROFILE',
    account: 'Account',
    preferences: 'Visuals & Playback',
    connections: 'Connections',
    library: 'Sync & Backup',
    support: 'Legal & Shortcuts',
    studio: 'Studio · Owner Only',
    merge: 'Merge guest library',
    delete: 'Delete account',
    nexus: 'NEXUS Diagnostics',
  };

  const goBack = () => {
    setConfirmSignOutAll(false);
    if (view === 'merge' || view === 'library') setView(view === 'merge' ? 'library' : 'profile');
    else if (view === 'delete') setView('account');
    else if (view === 'nexus') setView('studio');
    else setView('profile');
  };

  return (
    open && (
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby="profile-title"
        onCancel={() => setOpen(false)}
        onKeyDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            const r = e.currentTarget.getBoundingClientRect();
            if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
              setOpen(false);
          }
        }}
      >
        {/* Top GATEKEEP header: Close/Back - Identity Title - Shortcuts/Close */}
        <div className={styles.topBar}>
          <button
            type="button"
            className={styles.circleBtn}
            aria-label={view === 'profile' ? 'Close profile' : 'Back'}
            onClick={() => (view === 'profile' ? setOpen(false) : goBack())}
          >
            {view === 'profile' ? <X size={16} /> : <ArrowLeft size={16} />}
          </button>

          <div className={styles.topTitleWrap}>
            <span className={styles.topKicker}>GATEKEEP.</span>
            <h1 id="profile-title" className={styles.topTitle}>
              {viewTitles[view]}
            </h1>
            {user && status === 'Synced' && (
              <span className={styles.syncBadge} role="status">
                <span className={styles.syncDot} aria-hidden="true" />
                <span>Cloud Synced</span>
              </span>
            )}
          </div>

          <button
            type="button"
            className={styles.circleBtn}
            aria-label={view === 'profile' ? 'Support & info' : 'Close profile'}
            title={view === 'profile' ? 'Shortcuts & legal' : 'Close'}
            onClick={() => (view === 'profile' ? setView('support') : setOpen(false))}
          >
            {view === 'profile' ? <HelpCircle size={15} /> : <X size={16} />}
          </button>
        </div>

        {/* Inline top filter strip (keeps bottom clear and distinct from generic sheets) */}
        {view === 'profile' && (
          <div className={styles.searchBarWrap}>
            <div className={styles.searchPill}>
              <Search size={14} className="shrink-0 text-neutral-500" />
              <input
                type="search"
                aria-label="Filter preferences"
                placeholder="Filter GATEKEEP controls..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={styles.searchInput}
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear filter"
                  onClick={() => setSearchQuery('')}
                  className="text-neutral-500 hover:text-white"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>
        )}

        <div className={styles.dialogBody}>
          {view === 'profile' && (
            <>
              {/* GATEKEEP IDENTITY HERO CARD */}
              {(matchesFilter('account google sign in session profile email out') || !normalizedFilter) && (
                <div className={styles.cardGroup}>
                  <button
                    type="button"
                    className={styles.identityCard}
                    onClick={() => setView('account')}
                  >
                    <span className={styles.rowLeft}>
                      <span className="w-10 h-10 rounded-full bg-zinc-800 border border-white/15 text-xs font-mono font-bold text-white grid place-items-center shrink-0 overflow-hidden">
                        {avatarUrl ? (
                          <img src={avatarUrl} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                        ) : (
                          initials
                        )}
                      </span>
                      <span className={styles.rowTextWrap}>
                        <span className="block text-[13px] font-mono font-semibold tracking-[0.06em] uppercase text-white truncate">
                          {displayName}
                        </span>
                        <span className={styles.actionMeta}>
                          {user?.email || (accountsEnabled ? 'Guest listening · Local session' : 'Local session')}
                        </span>
                      </span>
                    </span>
                    <span className={styles.rowRightWrap}>
                      <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400">
                        Account
                      </span>
                      <ChevronRight size={15} className="text-neutral-500" />
                    </span>
                  </button>

                  {!user && accountsEnabled && (
                    <button
                      type="button"
                      className={styles.listRow}
                      disabled={busy}
                      onClick={() => run(googleLogin)}
                    >
                      <span className={styles.rowLeft}>
                        <span className={styles.rowIcon}><LogIn size={16} /></span>
                        <span className={styles.rowTextWrap}>
                          <span className={styles.rowTitle}>Sign in with Google</span>
                          <span className={styles.actionMeta}>Sync playlists, likes &amp; theme defaults across devices</span>
                        </span>
                      </span>
                      <ChevronRight size={15} className="text-neutral-500" />
                    </button>
                  )}
                </div>
              )}

              {/* OWNER STUDIO EXCLUSIVE CARD */}
              {hasOwnerStudio && matchesFilter('studio flow dj mix sync offset calibration vault nexus') && (
                <>
                  <span className={styles.groupLabel} aria-hidden="true">STUDIO · OWNER ONLY</span>
                  <div className={styles.cardGroup}>
                    <button
                      type="button"
                      className={styles.listRow}
                      onClick={() => setView('studio')}
                    >
                      <span className={styles.rowLeft}>
                        <span className={styles.rowIcon}><SlidersHorizontal size={17} className="text-[#F28B99]" /></span>
                        <span className={styles.rowTextWrap}>
                          <span className={styles.rowTitle}>Studio · Owner Only</span>
                          <span className={styles.actionMeta}>
                            DJ FLOW curves, lyric sync calibration &amp; vault
                          </span>
                        </span>
                      </span>
                      <ChevronRight size={15} className="text-neutral-500" />
                    </button>
                  </div>
                </>
              )}

              {/* VISUALIZER & EXPERIENCE */}
              {matchesFilter('visuals playback source visualizer default theme moment snow frost lite mode motion graphics remix studio cinema lock screen wallpaper') && (
                <>
                  <span className={styles.groupLabel} aria-hidden="true">EXPERIENCE &amp; VISUALS</span>
                  <div className={styles.cardGroup}>
                    {matchesFilter('visuals playback source visualizer default theme') && (
                      <button
                        type="button"
                        className={styles.listRow}
                        onClick={() => setView('preferences')}
                      >
                        <span className={styles.rowLeft}>
                          <span className={styles.rowIcon}><Palette size={17} /></span>
                          <span className={styles.rowTextWrap}>
                            <span className={styles.rowTitle}>Theme &amp; Playback Source</span>
                          </span>
                        </span>
                        <span className={styles.rowRightWrap}>
                          <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-neutral-300 bg-white/5 border border-white/10 px-2 py-0.5 rounded-full">
                            {activeThemeName}
                          </span>
                          <ChevronRight size={15} className="text-neutral-500" />
                        </span>
                      </button>
                    )}

                    {canUseTheMoment && matchesFilter('the moment share card') && (
                      <button
                        type="button"
                        className={styles.listRow}
                        onClick={() => {
                          setOpen(false);
                          setIsMomentsDrawerOpen(true);
                        }}
                      >
                        <span className={styles.rowLeft}>
                          <span className={styles.rowIcon}><Sparkles size={17} className="text-sky-400" /></span>
                          <span className={styles.rowTextWrap}>
                            <span className={styles.rowTitle}>THE MOMENT · Lyric Card</span>
                          </span>
                        </span>
                        <ChevronRight size={15} className="text-neutral-500" />
                      </button>
                    )}

                    {creative && matchesFilter('gatekeep cinema video capture lock screen wallpaper') && (
                      <>
                        {(['cinema', 'wallpaper'] as const).map(panel => (
                          <button key={panel} type="button" className={styles.listRow} onClick={() => {
                            setOpen(false);
                            useCreative.setState({ panel });
                          }}>
                            <span className={styles.rowLeft}>
                              <span className={styles.rowIcon}>{panel === 'cinema' ? <Clapperboard size={17} /> : <Wallpaper size={17} />}</span>
                              <span className={styles.rowTitle}>{panel === 'cinema' ? 'Gatekeep Cinema' : 'Living Lock Screen'}</span>
                            </span>
                            <ChevronRight size={15} />
                          </button>
                        ))}
                      </>
                    )}
                    {canRemix && matchesFilter('remix theme studio') && (
                      <button type="button" className={styles.listRow} onClick={() => {
                        setOpen(false);
                        useRemixStore.setState({ open: true });
                      }}>
                        <span className={styles.rowLeft}>
                          <span className={styles.rowIcon}><SlidersHorizontal size={17} /></span>
                          <span className={styles.rowTitle}>Theme Remix Studio</span>
                        </span>
                        <ChevronRight size={15} />
                      </button>
                    )}
                    {matchesFilter('lite mode motion graphics') && (
                      <button type="button" className={styles.actionRow} aria-pressed={lite}
                        onClick={() => setLiteMode(!lite)}>
                        <span className={styles.rowLeft}>
                          <span className={styles.rowIcon}><Feather size={17} /></span>
                          <span className={styles.rowTextWrap}>
                            <span className={styles.rowTitle}>Lite Mode</span>
                            <span className={styles.actionMeta}>Reduce app motion and keep lyrics moving in sync</span>
                          </span>
                        </span>
                        <span className={`${styles.pillToggle} ${lite ? styles.pillToggleOn : ''}`} aria-hidden="true">
                          <span className={styles.pillKnob} />
                        </span>
                      </button>
                    )}
                    {!lite && matchesFilter('seasonal snow frost winter') && (
                      <button
                        type="button"
                        className={styles.actionRow}
                        aria-pressed={isSnowVisible}
                        onClick={toggleSnow}
                      >
                        <span className={styles.rowLeft}>
                          <span className={styles.rowIcon}><Snowflake size={17} /></span>
                          <span className={styles.rowTextWrap}>
                            <span className={styles.rowTitle}>Seasonal snow</span>
                          </span>
                        </span>
                        <span className={`${styles.pillToggle} ${isSnowVisible ? styles.pillToggleOn : ''}`} aria-hidden="true">
                          <span className={styles.pillKnob} />
                        </span>
                      </button>
                    )}
                  </div>
                </>
              )}

              {/* CONNECTIONS (SPOTIFY OPTIONAL) */}
              {matchesFilter('spotify connections external playback device') && (
                <>
                  <span className={styles.groupLabel} aria-hidden="true">CONNECTIONS</span>
                  <div className={styles.cardGroup}>
                    <button
                      type="button"
                      className={styles.listRow}
                      onClick={() => setView('connections')}
                    >
                      <span className={styles.rowLeft}>
                        <span className={styles.rowIcon}>
                          <SpotifyBrandIcon
                            className="w-[17px] h-[17px]"
                            fill={isSpotifyConnected ? '#1DB954' : '#a1a1aa'}
                          />
                        </span>
                        <span className={styles.rowTextWrap}>
                          <span className={styles.rowTitle}>Spotify Connect</span>
                          <span className={styles.actionMeta}>
                            {isSpotifyConnected ? spotifyAccountSummary : 'Optional · External Premium playback'}
                          </span>
                        </span>
                      </span>
                      <span className={styles.rowRightWrap}>
                        <span className={`text-[10px] font-mono uppercase tracking-[0.12em] ${
                          isSpotifyConnected ? 'text-emerald-400' : 'text-neutral-400'
                        }`}>
                          {isSpotifyConnected ? 'Active' : 'Optional'}
                        </span>
                        <ChevronRight size={15} className="text-neutral-500" />
                      </span>
                    </button>
                  </div>
                </>
              )}

              {/* LIBRARY & STORAGE */}
              {matchesFilter('your library playlists monochrome import migrate storage data sync backup') && (
                <>
                  <span className={styles.groupLabel} aria-hidden="true">LIBRARY &amp; ARCHIVE</span>
                  <div className={styles.cardGroup}>
                    {matchesFilter('your library playlists monochrome search') && (
                      <button
                        type="button"
                        className={styles.listRow}
                        onClick={() => openMusicSection('gatekeep:open-library')}
                      >
                        <span className={styles.rowLeft}>
                          <span className={styles.rowIcon}><ListMusic size={17} /></span>
                          <span className={styles.rowTextWrap}>
                            <span className={styles.rowTitle}>Library &amp; Playlists</span>
                          </span>
                        </span>
                        <ChevronRight size={15} className="text-neutral-500" />
                      </button>
                    )}

                    {matchesFilter('import migrate spotify youtube playlist') && (
                      <button
                        type="button"
                        className={styles.listRow}
                        onClick={() => openMusicSection('gatekeep:open-migrate')}
                      >
                        <span className={styles.rowLeft}>
                          <span className={styles.rowIcon}><Download size={17} /></span>
                          <span className={styles.rowTextWrap}>
                            <span className={styles.rowTitle}>Import &amp; Migrate Playlists</span>
                          </span>
                        </span>
                        <ChevronRight size={15} className="text-neutral-500" />
                      </button>
                    )}

                    {matchesFilter('storage data sync backup export merge json') && (
                      <button
                        type="button"
                        className={styles.listRow}
                        onClick={() => setView('library')}
                      >
                        <span className={styles.rowLeft}>
                          <span className={styles.rowIcon}><Database size={17} /></span>
                          <span className={styles.rowTextWrap}>
                            <span className={styles.rowTitle}>Sync Status &amp; JSON Backup</span>
                          </span>
                        </span>
                        <span className={styles.rowRightWrap}>
                          <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-neutral-400">
                            {user ? (status === 'Synced' ? 'Synced' : 'Active') : 'Local'}
                          </span>
                          <ChevronRight size={15} className="text-neutral-500" />
                        </span>
                      </button>
                    )}
                  </div>
                </>
              )}

              {/* SUPPORT & SHORTCUTS */}
              {(matchesFilter('keyboard shortcuts hotkeys help privacy terms support legal about') || (installPlatform && matchesFilter('gatekeep for android download install apk desktop computer home screen shortcut'))) && (
                <>
                  <span className={styles.groupLabel} aria-hidden="true">SUPPORT</span>
                  <div className={styles.cardGroup}>
                    {matchesFilter('keyboard shortcuts hotkeys help') && (
                      <button
                        type="button"
                        className={styles.listRow}
                        onClick={() => {
                          setOpen(false);
                          window.dispatchEvent(new Event('gatekeep:open-shortcuts'));
                        }}
                      >
                        <span className={styles.rowLeft}>
                          <span className={styles.rowIcon}><Command size={17} /></span>
                          <span className={styles.rowTextWrap}>
                            <span className={styles.rowTitle}>Keyboard Shortcuts</span>
                          </span>
                        </span>
                        <ChevronRight size={15} className="text-neutral-500" />
                      </button>
                    )}

                    {installPlatform && matchesFilter('gatekeep for android download install apk desktop computer home screen shortcut') && (
                      <InstallPromptButton profile />
                    )}

                    {matchesFilter('privacy terms support legal about') && (
                      <button
                        type="button"
                        className={styles.listRow}
                        onClick={() => setView('support')}
                      >
                        <span className={styles.rowLeft}>
                          <span className={styles.rowIcon}><Shield size={17} /></span>
                          <span className={styles.rowTextWrap}>
                            <span className={styles.rowTitle}>Terms &amp; Privacy</span>
                          </span>
                        </span>
                        <ChevronRight size={15} className="text-neutral-500" />
                      </button>
                    )}
                  </div>
                </>
              )}
            </>
          )}

          {/* ACCOUNT SUB-VIEW */}
          {view === 'account' && (
            <>
              <div className={styles.cardGroup}>
                <div className={styles.fieldCard}>
                  <span className={styles.rowTitle}>{displayName}</span>
                  <span className={styles.actionMeta}>
                    {user?.email || (accountsEnabled ? 'Not signed in · Guest session' : 'Guest mode active on this device')}
                  </span>
                </div>
                {!user && accountsEnabled && (
                  <button
                    type="button"
                    className={styles.listRow}
                    disabled={busy}
                    onClick={() => run(googleLogin)}
                  >
                    <span className={styles.rowLeft}>
                      <span className={styles.rowIcon}><LogIn size={18} /></span>
                      <span className={styles.rowTitle}>Sign in with Google</span>
                    </span>
                    <ChevronRight size={16} className="text-[#6e6e73]" />
                  </button>
                )}
              </div>

              {user && (
                <div className={styles.cardGroup}>
                  <button
                    type="button"
                    className={styles.actionRow}
                    disabled={busy}
                    onClick={() => run(() => signOut(false))}
                  >
                    <span className={styles.rowLeft}>
                      <span className={styles.rowIcon}><LogOut size={18} /></span>
                      <span className={styles.rowTitle}>Sign out</span>
                    </span>
                  </button>
                  {!confirmSignOutAll ? (
                    <button
                      type="button"
                      className={styles.actionRow}
                      disabled={busy}
                      onClick={() => setConfirmSignOutAll(true)}
                    >
                      <span className={styles.rowLeft}>
                        <span className={styles.rowIcon}><RefreshCw size={18} /></span>
                        <span className={styles.rowTitle}>Sign out everywhere</span>
                      </span>
                    </button>
                  ) : (
                    <div className={styles.fieldCard}>
                      <p className="mb-2">Revoke all active sessions?</p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          className="px-3 py-1.5 rounded-xl bg-white text-black text-xs font-semibold"
                          disabled={busy}
                          onClick={() => {
                            setConfirmSignOutAll(false);
                            void run(() => signOut(true));
                          }}
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          className="px-3 py-1.5 rounded-xl bg-[#2c2c2e] text-neutral-200 text-xs"
                          onClick={() => setConfirmSignOutAll(false)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                  <button
                    type="button"
                    className={styles.dangerRow}
                    onClick={() => setView('delete')}
                  >
                    <span className={styles.rowLeft}>
                      <span className={styles.rowIcon}><Trash2 size={18} className="text-[#ff6961]" /></span>
                      <span>Delete account</span>
                    </span>
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
            </>
          )}

          {/* PREFERENCES SUB-VIEW */}
          {view === 'preferences' && (
            <>
              <span className={styles.groupLabel}>PLAYBACK SOURCE</span>
              <div className={styles.cardGroup}>
                <div className={styles.fieldCard}>
                  <div className={styles.segmented} role="group" aria-label="Preferred playback source">
                    {(
                      [
                        { id: 'auto', label: 'Auto' },
                        { id: 'gatekeep', label: 'GATEKEEP' },
                        { id: 'spotify', label: 'Spotify' },
                      ] as Array<{ id: PreferredPlaybackSource; label: string }>
                    ).map((opt) => {
                      const active = preferredPlaybackSource === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setPreferredPlaybackSource(opt.id);
                            setMessage(
                              opt.id === 'gatekeep'
                                ? 'Playback source locked to GATEKEEP Library.'
                                : opt.id === 'spotify'
                                  ? 'Spotify preferred when connected.'
                                  : 'Playback source set to Auto.'
                            );
                          }}
                          className={`${styles.segmentedBtn} ${active ? styles.segmentedBtnActive : ''}`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <span className={styles.groupLabel}>DEFAULT VISUALIZER</span>
              <div className={styles.cardGroup}>
                <div className={styles.fieldCard}>
                  <span className="flex items-center gap-2 text-xs text-neutral-400">
                    <Palette size={14} />
                    <span>Default theme preference</span>
                  </span>
                  {user && (
                    <div className={styles.selectWrap}>
                      <select
                        aria-label="Preference scope"
                        className={styles.select}
                        value={scope}
                        onChange={(e) => setScope(e.target.value as typeof scope)}
                      >
                        <option value="global">Library default visualizer</option>
                        <option value="song">Current song visualizer</option>
                        <option value="playlist">Playing playlist visualizer</option>
                      </select>
                      <ChevronDown size={14} className={styles.selectChevron} aria-hidden="true" />
                    </div>
                  )}
                  <div className={styles.selectWrap}>
                    <select
                      aria-label="Default visualizer"
                      className={styles.select}
                      value={scope === 'global' && !user ? visualizerMode : ''}
                      onChange={(e) => {
                        const choice = e.target.value;
                        if (!choice) return;
                        if (user) {
                          void run(async () => {
                            await saveTheme(scope, choice === 'inherit' ? '' : choice);
                            if (scope === 'global' && choice !== 'inherit') {
                              setVisualizerMode(choice as typeof visualizerMode);
                            }
                            setMessage('Visualizer preference saved.');
                          });
                        } else {
                          setVisualizerMode(choice as typeof visualizerMode);
                          setMessage(`Visualizer set to ${getThemeMeta(choice as typeof visualizerMode)?.name || choice}.`);
                        }
                      }}
                    >
                      {(!user || scope !== 'global') ? null : (
                        <option value="" disabled>
                          Choose default visualizer
                        </option>
                      )}
                      {user && scope !== 'global' && (
                        <option value="" disabled>
                          Choose visualizer
                        </option>
                      )}
                      {user && scope !== 'global' && <option value="inherit">Inherit default</option>}
                      {THEME_MODES.map((m) => (
                        <option key={m} value={m}>
                          {getThemeMeta(m)?.name || m}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={14} className={styles.selectChevron} aria-hidden="true" />
                  </div>
                </div>
              </div>
            </>
          )}

          {/* CONNECTIONS SUB-VIEW */}
          {view === 'connections' && (
            <>
              <span className={styles.groupLabel}>CONNECTIONS</span>
              <div className={styles.cardGroup}>
                <div className={styles.fieldCard}>
                  <div className="flex items-center gap-3">
                    <SpotifyBrandIcon
                      className="w-6 h-6 shrink-0"
                      fill={isSpotifyConnected ? '#1DB954' : '#737373'}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className={styles.rowTitle}>Spotify</span>
                        <span className="text-[11px] text-neutral-400">
                          {isSpotifyConnected ? '· Connected' : '· Not connected'}
                        </span>
                      </div>
                      <span className={styles.actionMeta}>
                        {isSpotifyConnected
                          ? spotifyAccountSummary
                          : 'Optional external playback; GATEKEEP music works independently.'}
                      </span>
                    </div>
                  </div>
                </div>

                {!isSpotifyConnected ? (
                  <button
                    type="button"
                    className={styles.listRow}
                    onClick={() => {
                      setOpen(false);
                      openSpotifySetup();
                    }}
                  >
                    <span className={styles.rowTitle}>Connect Spotify</span>
                    <ChevronRight size={16} className="text-[#6e6e73]" />
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className={styles.listRow}
                      onClick={() => {
                        setOpen(false);
                        openSpotifySetup();
                      }}
                    >
                      <span className={styles.rowTitle}>Playback device &amp; setup</span>
                      <ChevronRight size={16} className="text-[#6e6e73]" />
                    </button>
                    <button
                      type="button"
                      className={styles.dangerRow}
                      onClick={() => {
                        disconnectSpotify();
                        setMessage('Spotify disconnected. GATEKEEP library remains active.');
                      }}
                    >
                      <span>Disconnect Spotify</span>
                      <ChevronRight size={16} />
                    </button>
                  </>
                )}
              </div>
            </>
          )}

          {/* LIBRARY & STORAGE SUB-VIEW */}
          {view === 'library' && (
            <>
              <span className={styles.groupLabel}>LIBRARY &amp; BACKUP</span>
              <div className={styles.cardGroup}>
                <button type="button" className={styles.listRow} onClick={() => openMusicSection('gatekeep:open-library')}>
                  <span className={styles.rowTitle}>Your Library</span>
                  <ChevronRight size={16} className="text-[#6e6e73]" />
                </button>
                {user && (
                  <>
                    <button type="button" className={styles.actionRow} onClick={() => run(resumeLibrarySession)}>
                      <span className={styles.rowTitle}>Resume saved playback</span>
                      <span className={styles.actionRight}>Resume</span>
                    </button>
                    <button type="button" className={styles.listRow} onClick={() => setView('merge')}>
                      <span className={styles.rowTextWrap}>
                        <span className={styles.rowTitle}>Merge guest library</span>
                        <span className={styles.actionMeta}>Combine local playlists &amp; likes into your account</span>
                      </span>
                      <ChevronRight size={16} className="text-[#6e6e73]" />
                    </button>
                    <button
                      type="button"
                      className={styles.actionRow}
                      disabled={busy}
                      onClick={() => {
                        retrySync();
                        setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
                        setMessage('Library synchronized.');
                      }}
                    >
                      <span className={styles.rowTitle}>Sync now</span>
                      <span className={styles.actionRight}>{lastSyncedAt ? `Last: ${lastSyncedAt}` : status}</span>
                    </button>
                  </>
                )}
                <button type="button" className={styles.actionRow} disabled={busy} onClick={() => run(download)}>
                  <span className={styles.rowTextWrap}>
                    <span className={styles.rowTitle}>Export JSON backup</span>
                    <span className={styles.actionMeta}>Download playlists and library state</span>
                  </span>
                  <Download size={16} className="text-[#8e8e93]" />
                </button>
              </div>
            </>
          )}

          {/* SUPPORT & LEGAL SUB-VIEW */}
          {view === 'support' && (
            <>
              <span className={styles.groupLabel}>SUPPORT</span>
              <div className={styles.cardGroup}>
                <button
                  type="button"
                  className={styles.listRow}
                  onClick={() => {
                    setOpen(false);
                    window.dispatchEvent(new Event('gatekeep:open-shortcuts'));
                  }}
                >
                  <span className={styles.rowLeft}>
                    <span className={styles.rowIcon}><HelpCircle size={18} /></span>
                    <span className={styles.rowTitle}>Keyboard shortcuts</span>
                  </span>
                  <ChevronRight size={16} className="text-[#6e6e73]" />
                </button>
                <a className={styles.listRow} href="/terms" target="_blank" rel="noreferrer">
                  <span className={styles.rowTitle}>Terms of Service</span>
                  <ExternalLink size={15} className="text-[#6e6e73]" />
                </a>
                <a className={styles.listRow} href="/privacy" target="_blank" rel="noreferrer">
                  <span className={styles.rowTitle}>Privacy Policy</span>
                  <ExternalLink size={15} className="text-[#6e6e73]" />
                </a>
              </div>
            </>
          )}

          {/* OWNER-ONLY STUDIO VIEW */}
          {view === 'studio' && hasOwnerStudio && (
            <>
              <span className={styles.groupLabel}>LYRIC SYNC CALIBRATION</span>
              <div className={styles.cardGroup}>
                <div className={styles.fieldCard}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-neutral-400">Sync offset</span>
                    <span className="font-mono text-sm font-bold text-white">
                      {syncOffsetMs > 0 ? `+${syncOffsetMs}ms` : `${syncOffsetMs}ms`}
                    </span>
                  </div>
                  <div className={styles.studioStepper}>
                    <button
                      type="button"
                      className={styles.studioStepBtn}
                      onClick={() => void persistStudioPatch({ syncOffsetMs: Math.max(-2000, syncOffsetMs - 50) })}
                      aria-label="Delay lyrics 50ms"
                    >
                      <Minus size={14} />
                    </button>
                    <button
                      type="button"
                      className={styles.studioChip}
                      onClick={() => void persistStudioPatch({ syncOffsetMs: DEFAULT_SYNC_OFFSET_MS })}
                    >
                      <RotateCcw size={11} className="inline mr-1" />
                      Reset ({DEFAULT_SYNC_OFFSET_MS}ms)
                    </button>
                    <button
                      type="button"
                      className={styles.studioStepBtn}
                      onClick={() => void persistStudioPatch({ syncOffsetMs: Math.min(2000, syncOffsetMs + 50) })}
                      aria-label="Advance lyrics 50ms"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                  <div className={styles.studioPresetRow}>
                    {[-300, -150, 0, 150, 300].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => void persistStudioPatch({ syncOffsetMs: preset })}
                        className={`${styles.studioChip} ${syncOffsetMs === preset ? styles.studioChipActive : ''}`}
                      >
                        {preset > 0 ? `+${preset}` : `${preset}`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <span className={styles.groupLabel}>AUTONOMOUS DJ FLOW ENGINE</span>
              <div className={styles.cardGroup}>
                <button
                  type="button"
                  className={styles.actionRow}
                  aria-pressed={isFlowEnabled}
                  onClick={() => void persistStudioPatch({ flowEnabled: !isFlowEnabled })}
                >
                  <span className={styles.rowTextWrap}>
                    <span className={styles.rowTitle}>Autonomous FLOW mixing</span>
                    <span className={styles.actionMeta}>Automated DJ transitions across GATEKEEP playback</span>
                  </span>
                  <span className={`${styles.pillToggle} ${isFlowEnabled ? styles.pillToggleOn : ''}`} aria-hidden="true">
                    <span className={styles.pillKnob} />
                  </span>
                </button>

                <div className={styles.fieldCard}>
                  <span className={styles.fieldLabel}>Owner transition curve override</span>
                  <div className={styles.studioPresetRow}>
                    {STUDIO_PRESET_OPTIONS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => void persistStudioPatch({ flowPreset: p.id })}
                        className={`${styles.studioChip} ${flowPreset === p.id ? styles.studioChipActive : ''}`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className={styles.fieldCard}>
                  <span className={styles.fieldLabel}>Phrase length</span>
                  <div className={styles.studioPresetRow}>
                    {STUDIO_BARS_OPTIONS.map((b) => (
                      <button
                        key={String(b.id)}
                        type="button"
                        onClick={() => void persistStudioPatch({ flowBars: b.id })}
                        className={`${styles.studioChip} ${flowBars === b.id ? styles.studioChipActive : ''}`}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  className={styles.actionRow}
                  aria-pressed={flowSmartSkip}
                  onClick={() => void persistStudioPatch({ flowSmartSkip: !flowSmartSkip })}
                >
                  <span className={styles.rowTextWrap}>
                    <span className={styles.rowTitle}>Smart intro / outro skip</span>
                    <span className={styles.actionMeta}>Trim dead intros &amp; outros around beat drops</span>
                  </span>
                  <span className={`${styles.pillToggle} ${flowSmartSkip ? styles.pillToggleOn : ''}`} aria-hidden="true">
                    <span className={styles.pillKnob} />
                  </span>
                </button>
              </div>

              <span className={styles.groupLabel}>OWNER TOOLS</span>
              <div className={styles.cardGroup}>
                {canUseVaultLibrary && (
                  <button
                    type="button"
                    className={styles.actionRow}
                    aria-pressed={isVaultLibraryEnabled}
                    onClick={toggleVaultLibrary}
                  >
                    <span className={styles.rowTitle}>VAULT LIBRARY · Personal Catalog</span>
                    <span className={`${styles.pillToggle} ${isVaultLibraryEnabled ? styles.pillToggleOn : ''}`} aria-hidden="true">
                      <span className={styles.pillKnob} />
                    </span>
                  </button>
                )}
                {canUseNexusDiagnostics && (
                  <button type="button" className={styles.listRow} onClick={() => setView('nexus')}>
                    <span className={styles.rowTitle}>NEXUS Infrastructure Diagnostics</span>
                    <ChevronRight size={16} className="text-[#6e6e73]" />
                  </button>
                )}
              </div>
            </>
          )}

          {user && view === 'merge' && (
            <div className={styles.cardGroup}>
              <div className={styles.fieldCard}>
                <p className="mb-3">
                  Copy this device’s guest playlists, likes and history into your private account. Existing account entries take precedence.
                </p>
                <button
                  type="button"
                  className={styles.primary}
                  disabled={busy || status !== 'Synced'}
                  onClick={() =>
                    run(async () => {
                      const count = await mergeGuestLibrary();
                      setView('library');
                      setMessage(count + ' library records added.');
                      retrySync();
                    })
                  }
                >
                  Confirm merge
                </button>
              </div>
            </div>
          )}

          {user && view === 'delete' && (
            <div className={styles.cardGroup}>
              <div className={styles.fieldCard}>
                <p className="mb-3">
                  This permanently removes your account and its private library. Sign in again, then type DELETE to confirm.
                </p>
                {user.app_metadata.provider === 'email' ? (
                  <p className="mb-3">Sign out and sign in with your password before confirming deletion.</p>
                ) : (
                  <button type="button" className={styles.listRow} disabled={busy} onClick={() => run(googleLogin)}>
                    <span>Verify with Google</span>
                    <ChevronRight size={16} className="text-[#6e6e73]" />
                  </button>
                )}
                <input
                  aria-label="Type DELETE to confirm"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="off"
                />
                <button
                  type="button"
                  className={styles.primary}
                  disabled={busy || confirm !== 'DELETE'}
                  onClick={() => run(remove)}
                >
                  Permanently delete account
                </button>
              </div>
            </div>
          )}

          {user && view === 'nexus' && canUseNexusDiagnostics && <OwnerNexusDiagnosticsPanel />}

          {user && status === 'Conflicting edits' && (
            <div className={styles.cardGroup}>
              <div className={styles.fieldCard}>
                <p className="mb-2">
                  This device and another device changed the library. Export a copy before choosing the version to keep.
                </p>
              </div>
              <button type="button" className={styles.listRow} onClick={() => run(download)}>
                <span>Export device copy</span>
              </button>
              <button type="button" className={styles.listRow} onClick={() => resolveSync('cloud')}>
                <span>Use cloud version</span>
              </button>
              <button type="button" className={styles.listRow} onClick={() => resolveSync('device')}>
                <span>Keep device version</span>
              </button>
            </div>
          )}

          {message && (
            <p role="status" className="px-2 text-xs text-lime-300">
              {message}
            </p>
          )}
        </div>
      </dialog>
    )
  );
}
