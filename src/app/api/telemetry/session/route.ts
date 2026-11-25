import { NextRequest, NextResponse } from 'next/server';
import { parseUserAgent, getGeoLocation, sendTelegramNotification } from '@/lib/telemetry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Anti-spam debounce cache: prevents repeat notifications on fast reloads
const recentLogins = new Map<string, number>();

// Rate limiting map: max 6 telemetry calls per IP per 60 seconds
const ipRateLimits = new Map<string, { count: number; resetAt: number }>();

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return 'Just opened';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  if (m === 0) return `${s}s`;
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return `${h}h ${remM}m ${s}s`;
}

function escapeHtml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatNetworkLine(org: string, isp: string): string {
  const net = (org || isp || '').trim();
  if (!net) return '';
  const isCampus = /university|college|institute|campus|school|academy|education|pdeu|iit|nit|bits/i.test(net);
  const icon = isCampus ? '🎓 <b>Campus:</b>' : '🌐 <b>Network:</b>';
  return `${icon} ${escapeHtml(net)}`;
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
      userId = '',
      visitCount = 1,
      isReturning = false,
      userName = 'Guest Listener',
      isSpotify = false,
      theme = 'ASTRAEUS',
      currentTrack = '',
      sessionDurationSec = 0,
    } = body;

    const ip =
      req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      req.headers.get('x-real-ip') ||
      '';

    const host = req.headers.get('host') || '';
    const userAgent = req.headers.get('user-agent') || '';
    const cleanIp = (ip || '').split(',')[0].trim().replace(/^::ffff:/, '');

    // Completely silence Telegram notifications for local dev, test runs, and synthetic calls
    const isLocalHost = host.includes('localhost') || host.includes('127.0.0.1');
    const isLocalIp =
      !cleanIp ||
      cleanIp === '127.0.0.1' ||
      cleanIp === '::1' ||
      cleanIp === 'localhost' ||
      cleanIp.startsWith('192.168.') ||
      cleanIp.startsWith('10.');
    const isTestCall =
      sessionId.startsWith('test_') ||
      sessionId.startsWith('s_live_verify') ||
      sessionId.startsWith('anon') ||
      userName.toLowerCase().includes('test') ||
      userAgent.includes('node-fetch') ||
      userAgent.includes('undici') ||
      !userAgent;

    if (isLocalHost || isLocalIp || isTestCall) {
      return NextResponse.json({ ok: true, skipped: 'local_or_test_environment' });
    }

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

      // Evict stale entries if map gets too large and enforce hard ceiling
      if (ipRateLimits.size > 500) {
        for (const [k, v] of ipRateLimits.entries()) {
          if (nowMs >= v.resetAt) ipRateLimits.delete(k);
        }
        while (ipRateLimits.size > 500) {
          const oldestKey = ipRateLimits.keys().next().value;
          if (oldestKey) ipRateLimits.delete(oldestKey);
          else break;
        }
      }
    }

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

    const cleanUserId = (userId || '').trim().toUpperCase();
    const shortFallback = (sessionId.replace(/[^a-zA-Z0-9]/g, '').slice(-4) || 'SESS').toUpperCase();
    const userTag = cleanUserId ? `User #${cleanUserId}` : `#${shortFallback}`;
    const networkLine = formatNetworkLine(geo.org, geo.isp);

    if (event === 'visitor_named') {
      const displayName = (userName && userName !== 'Guest Listener') ? userName.trim() : 'Guest Listener';
      const chosenMode = body?.chosenMode ? ` (${String(body.chosenMode)})` : '';
      const lines = [
        `📝 <b>VISITOR IDENTIFIED${escapeHtml(chosenMode)}</b>  •  <code>${userTag}</code>`,
        '━━━━━━━━━━━━━━━━━━━━',
        `👤 <b>Name:</b> ${escapeHtml(displayName)}${isReturning ? ` (Visit #${visitCount || 2})` : ''}`,
        `📍 <b>Location:</b> ${escapeHtml(locationLine || 'Unknown Location')}`,
      ];
      if (networkLine) lines.push(networkLine);
      lines.push(
        `📱 <b>Device:</b> ${escapeHtml(device.device)} (${escapeHtml(device.os)} • ${escapeHtml(device.browser)})`,
        `🔗 <b>Site:</b> gatekeep.saumya.space`,
        `🕒 <b>Time:</b> ${timeStr} IST`
      );
      await sendTelegramNotification(lines.join('\n'));
      return NextResponse.json({ ok: true });
    }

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

      const headerTitle = isSpotifyLogin ? '🟢 <b>REAL VISITOR SPOTIFY CONNECTED</b>' : '⚡ <b>REAL VISITOR ONLINE</b>';
      const hasCustomName = Boolean(userName && userName !== 'Guest Listener');

      let identityLine = '';
      if (isSpotifyLogin) {
        identityLine = `👤 <b>Account:</b> ${escapeHtml(userName)} 🟢 (Spotify)`;
      } else if (hasCustomName) {
        identityLine = `👤 <b>Name:</b> ${escapeHtml(userName)} (${isReturning ? `Visit #${visitCount || 2}` : '1st Visit'}) 🔵`;
      } else if (isReturning) {
        identityLine = `👤 <b>Visitor:</b> Returning Friend (Visit #${visitCount || 2}) 🔵`;
      } else {
        identityLine = `👤 <b>Visitor:</b> New Visitor (1st Visit) ⚪`;
      }

      const lines = [
        `${headerTitle}  •  <code>${userTag}</code>`,
        '━━━━━━━━━━━━━━━━━━━━',
        identityLine,
        `📍 <b>Location:</b> ${escapeHtml(locationLine || 'Unknown Location')}`,
      ];

      if (networkLine) {
        lines.push(networkLine);
      }

      lines.push(
        `📱 <b>Device:</b> ${escapeHtml(device.device)} (${escapeHtml(device.os)} • ${escapeHtml(device.browser)})`
      );

      if (theme) {
        lines.push(`🎨 <b>Theme:</b> ${escapeHtml(theme)}`);
      }

      if (currentTrack) {
        lines.push(`🎵 <b>Playing:</b> ${escapeHtml(currentTrack)}`);
      }

      lines.push(`🔗 <b>Site:</b> gatekeep.saumya.space`);
      lines.push(`🕒 <b>Time:</b> ${timeStr} IST`);

      await sendTelegramNotification(lines.join('\n'));
      return NextResponse.json({ ok: true });
    }

    if (event === 'spotify_logout') {
      const lines = [
        `🟡 <b>REAL VISITOR SPOTIFY DISCONNECTED</b>  •  <code>${userTag}</code>`,
        '━━━━━━━━━━━━━━━━━━━━',
        `👤 <b>User:</b> ${escapeHtml(userName)}`,
        `📍 <b>Location:</b> ${escapeHtml(locationLine || 'Unknown Location')}`,
      ];

      if (networkLine) {
        lines.push(networkLine);
      }

      lines.push(
        `📱 <b>Device:</b> ${escapeHtml(device.device)} (${escapeHtml(device.os)})`,
        `🔗 <b>Site:</b> gatekeep.saumya.space`,
        `🕒 <b>Time:</b> ${timeStr} IST`
      );

      await sendTelegramNotification(lines.join('\n'));
      return NextResponse.json({ ok: true });
    }

    if (event === 'offline' || event === 'logout') {
      recentLogins.delete(`${sessionId}_online`);
      recentLogins.delete(`${sessionId}_spotify`);

      let offlineVisitorLine = '';
      const hasCustomName = Boolean(userName && userName !== 'Guest Listener');
      if (isSpotify) {
        offlineVisitorLine = `👤 <b>User:</b> ${escapeHtml(userName)} 🟢`;
      } else if (hasCustomName) {
        offlineVisitorLine = `👤 <b>Name:</b> ${escapeHtml(userName)} (${isReturning ? `Visit #${visitCount || 2}` : '1st Visit'}) 🔵`;
      } else if (isReturning) {
        offlineVisitorLine = `👤 <b>Visitor:</b> Returning (Visit #${visitCount || 2}) 🔵`;
      } else {
        offlineVisitorLine = `👤 <b>Visitor:</b> Guest ⚪`;
      }

      const lines = [
        `🔴 <b>REAL VISITOR OFFLINE</b>  •  <code>${userTag}</code>`,
        '━━━━━━━━━━━━━━━━━━━━',
        `⏱ <b>Active For:</b> <b>${formatDuration(sessionDurationSec)}</b>`,
        offlineVisitorLine,
        `📍 <b>Location:</b> ${escapeHtml(locationLine || 'Unknown Location')}`,
      ];

      if (networkLine) {
        lines.push(networkLine);
      }

      lines.push(
        `📱 <b>Device:</b> ${escapeHtml(device.device)} (${escapeHtml(device.os)})`,
        `🔗 <b>Site:</b> gatekeep.saumya.space`,
        `🕒 <b>Time:</b> ${timeStr} IST`
      );

      await sendTelegramNotification(lines.join('\n'));
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.warn('[Telemetry /api/telemetry/session] Error:', err?.message || err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  try {
    const ip =
      req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      req.headers.get('x-real-ip') ||
      '';
    const geo = await getGeoLocation(ip, req.headers);
    return NextResponse.json({ ok: true, city: geo.city });
  } catch {
    return NextResponse.json({ ok: true });
  }
}
