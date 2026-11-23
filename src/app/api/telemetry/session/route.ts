import { NextRequest, NextResponse } from 'next/server';
import { parseUserAgent, getGeoLocation, sendTelegramNotification } from '@/lib/telemetry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Anti-spam debounce cache: prevents repeat notifications on fast reloads
const recentLogins = new Map<string, number>();

// Rate limiting map: max 6 telemetry calls per IP per 60 seconds
const ipRateLimits = new Map<string, { count: number; resetAt: number }>();

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return 'Just visited';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  if (m === 0) return `${s}s`;
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function escapeHtml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function POST(req: NextRequest) {
  try {
    let body: any = {};
    try {
      body = await req.json();
    } catch {
      // In case navigator.sendBeacon sent text/plain or blob
      body = {};
    }

    const {
      event = 'login',
      sessionId = 'anon',
      userName = 'Guest Listener',
      isSpotify = false,
      theme = 'Heaven in Morse',
      currentTrack = '',
      sessionDurationSec = 0,
    } = body;

    const ip =
      req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      req.headers.get('x-real-ip') ||
      '';

    // IP Rate Limiting protection: block abuse/spam attacks
    if (ip) {
      const nowMs = Date.now();
      const record = ipRateLimits.get(ip);
      if (record && nowMs < record.resetAt) {
        if (record.count >= 6) {
          return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
        }
        record.count++;
      } else {
        ipRateLimits.set(ip, { count: 1, resetAt: nowMs + 60_000 });
      }

      // Evict stale entries if map gets too large
      if (ipRateLimits.size > 500) {
        for (const [k, v] of ipRateLimits.entries()) {
          if (nowMs >= v.resetAt) ipRateLimits.delete(k);
        }
      }
    }

    const userAgent = req.headers.get('user-agent') || '';
    const device = parseUserAgent(userAgent);
    const geo = await getGeoLocation(ip, req.headers);

    const now = new Date();
    const timeStr = now.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    });

    const locationLine = [geo.city, geo.region, geo.country]
      .filter(Boolean)
      .join(', ');

    if (event === 'online' || event === 'login' || event === 'spotify_login') {
      const isSpotifyLogin = event === 'spotify_login' || (event === 'login' && isSpotify);

      // Debounce repeat signals for the exact same session within 45s
      const dedupeKey = `${sessionId}_${isSpotifyLogin ? 'spotify' : 'online'}`;
      const lastSignal = recentLogins.get(dedupeKey) || 0;
      if (Date.now() - lastSignal < 45_000) {
        return NextResponse.json({ ok: true, skipped: 'debounced' });
      }
      recentLogins.set(dedupeKey, Date.now());

      // Trim map if large
      if (recentLogins.size > 200) {
        const oldestKey = recentLogins.keys().next().value;
        if (oldestKey) recentLogins.delete(oldestKey);
      }

      const title = isSpotifyLogin
        ? '🟢 <b>GATEKEEP — Spotify Logged In</b>'
        : '⚡ <b>GATEKEEP — Visitor Came Online</b>';

      const userBadge = isSpotifyLogin ? '🟢 (Spotify Connected)' : '⚪ (Guest / Demo)';
      const lines = [
        title,
        '',
        `👤 <b>User:</b> ${escapeHtml(userName)} ${userBadge}`,
        `📍 <b>Location:</b> ${escapeHtml(locationLine || 'Unknown Location')}`,
      ];

      if (geo.org) {
        lines.push(`🏛 <b>Network / Org:</b> ${escapeHtml(geo.org)}`);
      }

      lines.push(
        `📱 <b>Device:</b> ${escapeHtml(device.device)} (${escapeHtml(device.os)} • ${escapeHtml(device.browser)})`
      );

      if (theme) {
        lines.push(`🎨 <b>Theme:</b> ${escapeHtml(theme)}`);
      }

      if (currentTrack) {
        lines.push(`🎵 <b>Now Playing:</b> ${escapeHtml(currentTrack)}`);
      }

      lines.push(`⏰ <b>Time:</b> ${timeStr} IST`);

      await sendTelegramNotification(lines.join('\n'));
      return NextResponse.json({ ok: true });
    }

    if (event === 'spotify_logout') {
      const lines = [
        '🟡 <b>GATEKEEP — Spotify Logged Out</b>',
        '',
        `👤 <b>User:</b> ${escapeHtml(userName)}`,
        `📍 <b>Location:</b> ${escapeHtml(locationLine || 'Unknown Location')}`,
        `📱 <b>Device:</b> ${escapeHtml(device.device)} (${escapeHtml(device.os)})`,
        `⏰ <b>Logged Out:</b> ${timeStr} IST`,
      ];

      await sendTelegramNotification(lines.join('\n'));
      return NextResponse.json({ ok: true });
    }

    if (event === 'offline' || event === 'logout') {
      recentLogins.delete(`${sessionId}_online`);
      recentLogins.delete(`${sessionId}_spotify`);

      const lines = [
        '🔴 <b>GATEKEEP — Visitor Gone Offline</b>',
        '',
        `👤 <b>User:</b> ${escapeHtml(userName)}`,
        `📍 <b>Location:</b> ${escapeHtml(locationLine || 'Unknown Location')}`,
        `📱 <b>Device:</b> ${escapeHtml(device.device)} (${escapeHtml(device.os)})`,
        `⏱ <b>Total Time Online:</b> ${formatDuration(sessionDurationSec)}`,
        `⏰ <b>Gone Offline:</b> ${timeStr} IST`,
      ];

      await sendTelegramNotification(lines.join('\n'));
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.warn('[Telemetry /api/telemetry/session] Error:', err?.message || err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
