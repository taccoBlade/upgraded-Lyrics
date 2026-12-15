'use client';

import { useEffect } from 'react';
import { create } from 'zustand';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { mapCurrentTrackToGatekeepTrack } from '@/engine/adapters';
import { accountClient } from '@/lib/account/client';
import { useIdentity } from '@/lib/account/session';
import { describeDevice, isDevice, portableTrack, validLevel, type Device, type DeviceAction } from '@/lib/devicePlayback';

type Devices = {
  peers: Device[];
  status: 'guest' | 'connecting' | 'ready' | 'offline';
  message: string;
  command: (to: string, action: DeviceAction, value?: number) => void;
};

export const useDevices = create<Devices>(() => ({
  peers: [], status: 'guest', message: '', command: () => {},
}));

function deviceName() {
  if ('GatekeepAndroidPlayback' in window) return 'Gatekeep · Android';
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android'
    : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'Computer';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox/.test(ua) ? 'Firefox' : /Chrome/.test(ua) ? 'Chrome' : 'Browser';
  return os + ' · ' + browser;
}

export function DevicePlayback() {
  const owner = useIdentity(s => s.user?.id);
  useEffect(() => {
    if (!owner) return;
    const client = accountClient();
    const id = crypto.randomUUID();
    const name = deviceName();
    const channel = client.channel('gatekeep-devices:' + owner, {
      config: { private: true, presence: { key: id }, broadcast: { ack: true } },
    });
    let stopped = false;
    let connected = false;
    let pending: { peer: string; request: string; track: string } | undefined;
    let outboundTimer: ReturnType<typeof setTimeout>;
    let receiving: ReturnType<typeof setInterval> | undefined;
    let announceTimer: ReturnType<typeof setTimeout> | undefined;
    const active = () => !stopped && useIdentity.getState().user?.id === owner;
    const notice = (message: string) => { if (active()) useDevices.setState({ message }); };
    const send = (to: string, action: string, extra: Record<string, unknown> = {}) => {
      if (!connected || !active()) return;
      void channel.send({ type: 'broadcast', event: 'control', payload: { from: id, to, action, ...extra } })
        .then(result => { if (result !== 'ok') notice('Device unavailable. Try again.'); })
        .catch(() => notice('Device unavailable. Try again.'));
    };
    const publish = () => {
      if (!connected || !active()) return;
      void channel.track({ ...describeDevice(id, name, usePlayerStore.getState()) })
        .catch(() => notice('Could not update device status.'));
    };
    function schedule() {
      if (announceTimer || !connected) return;
      announceTimer = setTimeout(() => { announceTimer = undefined; publish(); }, 500);
    }
    function offer(peer: string) {
      const s = usePlayerStore.getState();
      const track = portableTrack({ ...s.currentTrack, durationMs: s.durationMs || s.currentTrack.durationMs });
      if (!track || s.mode !== 'demo' || pending) return;
      const request = crypto.randomUUID();
      pending = { peer, request, track: track.id };
      notice('Connecting to player…');
      send(peer, 'offer', { track, request, position: s.currentTimeMs });
      outboundTimer = setTimeout(() => {
        pending = undefined;
        notice('No playback confirmation. Open Gatekeep and tap Play on the other device.');
      }, 16000);
    }

    const command: Devices['command'] = (to, action, value) => {
      if (!useDevices.getState().peers.some(d => d.id === to)) return;
      notice('');
      if (action === 'move') offer(to);
      else {
        if (action === 'pull') notice('Requesting playback…');
        send(to, action, { value });
      }
    };
    useDevices.setState({ command, status: 'connecting' });

    channel.on('presence', { event: 'sync' }, () => {
      if (!active()) return;
      const peers = Object.values(channel.presenceState()).flat() as unknown[];
      useDevices.setState({ peers: peers.filter(isDevice).filter(d => d.id !== id) });
    }).on('broadcast', { event: 'control' }, ({ payload: msg }) => {
      if (!active() || msg?.to !== id || typeof msg.from !== 'string' || msg.from === id) return;
      const s = usePlayerStore.getState();
      if (msg.action === 'started' || msg.action === 'blocked') {
        if (!pending || pending.peer !== msg.from || pending.request !== msg.request) return;
        clearTimeout(outboundTimer);
        const sameTrack = pending.track === s.currentTrack.id && s.mode === 'demo';
        pending = undefined;
        if (msg.action === 'started') {
          if (sameTrack) s.setIsPlaying(false);
          notice('Playing on the other device.');
        } else notice('Transfer failed. Open Gatekeep and allow playback on the other device.');
        return;
      }
      // Spotify Connect controls its own session and device selection.
      if (s.mode !== 'demo') return;
      switch (msg.action) {
        case 'pull': offer(msg.from); break;
        case 'play': if (s.currentTrack.title) s.setIsPlaying(true); break;
        case 'pause': s.setIsPlaying(false); break;
        case 'next': s.nextTrack(); break;
        case 'previous': s.prevTrack(); break;
        case 'volume': if (validLevel(msg.value)) s.setVolume(msg.value); break;
        case 'mute': case 'unmute': usePlayerStore.setState({ isMuted: msg.action === 'mute' }); break;
        case 'seek': if (validLevel(msg.value) && s.durationMs > 0) s.seekTo(msg.value * s.durationMs); break;
        case 'offer': {
          const track = portableTrack(msg.track);
          const request = msg.request;
          if (!track || receiving || pending || typeof request !== 'string' || !Number.isFinite(msg.position)) {
            send(msg.from, 'blocked', { request });
            return;
          }
          const position = Math.min(track.durationMs, Math.max(0, msg.position));
          usePlayerStore.setState({ isAutoplayBlocked: false });
          s.playGatekeepTrack(mapCurrentTrackToGatekeepTrack(track));
          usePlayerStore.getState().seekTo(position);
          notice('Starting playback here…');
          const start = Date.now();
          let last = position;
          receiving = setInterval(() => {
            const now = usePlayerStore.getState();
            const failed = now.currentTrack.id !== track.id || !!now.playbackError || now.isAutoplayBlocked || Date.now() - start > 13000;
            const advancing = now.isPlaying && !now.isBuffering && now.currentTimeMs >= position && now.currentTimeMs > last + 20;
            last = now.currentTimeMs;
            if (!failed && !advancing) return;
            clearInterval(receiving);
            receiving = undefined;
            if (failed && now.currentTrack.id === track.id) now.setIsPlaying(false);
            send(msg.from, failed ? 'blocked' : 'started', { request });
            notice(failed ? 'Tap Play here to allow audio, then retry.' : 'Playing on this device.');
          }, 200);
          break;
        }
      }
    }).subscribe(status => {
      if (!active()) return;
      connected = status === 'SUBSCRIBED';
      if (connected) {
        useDevices.setState({ status: 'ready' });
        publish();
      } else useDevices.setState({ status: 'offline', peers: [] });
    });

    const unsubscribe = usePlayerStore.subscribe((s, prev) => {
      if (s.currentTrack.id !== prev.currentTrack.id || s.isPlaying !== prev.isPlaying || s.seekTarget !== prev.seekTarget ||
          s.volume !== prev.volume || s.isMuted !== prev.isMuted || s.mode !== prev.mode ||
          s.durationMs !== prev.durationMs || Math.abs(s.currentTimeMs - prev.currentTimeMs) > 1500) schedule();
    });
    const heartbeat = setInterval(() => {
      if (usePlayerStore.getState().isPlaying) schedule();
    }, 5000);

    return () => {
      stopped = true;
      unsubscribe();
      clearInterval(heartbeat);
      clearInterval(receiving);
      clearTimeout(announceTimer);
      clearTimeout(outboundTimer);
      void client.removeChannel(channel);
      useDevices.setState(useDevices.getInitialState());
    };
  }, [owner]);
  return null;
}
