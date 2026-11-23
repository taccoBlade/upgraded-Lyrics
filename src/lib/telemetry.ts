/**
 * Real-Time Session & Geolocation Telemetry for Telegram Notifications
 */

export interface ClientDeviceInfo {
  device: string;
  os: string;
  browser: string;
}

export interface GeoLocationInfo {
  city: string;
  region: string;
  country: string;
  org: string;
  isp: string;
  ip: string;
}

/**
 * Parse user agent string into human-friendly device, OS, and browser labels
 */
export function parseUserAgent(ua: string): ClientDeviceInfo {
  if (!ua) return { device: 'Unknown Device', os: 'Unknown OS', browser: 'Unknown Browser' };

  let device = 'Desktop PC';
  let os = 'Unknown OS';
  let browser = 'Unknown Browser';

  // OS & Device Detection
  if (/iPhone/i.test(ua)) {
    device = 'Apple iPhone';
    os = 'iOS';
  } else if (/iPad/i.test(ua)) {
    device = 'Apple iPad';
    os = 'iPadOS';
  } else if (/Android/i.test(ua)) {
    device = 'Android Device';
    os = 'Android';
    if (/Mobile/i.test(ua)) device = 'Android Phone';
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    device = 'Apple Mac';
    os = 'macOS';
  } else if (/Windows/i.test(ua)) {
    device = 'Windows PC';
    os = 'Windows';
  } else if (/Linux/i.test(ua)) {
    device = 'Linux Machine';
    os = 'Linux';
  }

  // Browser Detection
  if (/Chrome|CriOS/i.test(ua) && !/Edg|OPR/i.test(ua)) {
    browser = 'Chrome';
  } else if (/Safari/i.test(ua) && !/Chrome|CriOS/i.test(ua)) {
    browser = 'Safari';
  } else if (/Firefox|FxiOS/i.test(ua)) {
    browser = 'Firefox';
  } else if (/Edg/i.test(ua)) {
    browser = 'Edge';
  } else if (/OPR/i.test(ua)) {
    browser = 'Opera';
  }

  return { device, os, browser };
}

/**
 * Resolve client geolocation and campus / ISP organization from IP
 */
export async function getGeoLocation(ip: string, headers?: Headers): Promise<GeoLocationInfo> {
  // 1. Try Vercel edge geolocation headers first
  let city = headers?.get('x-vercel-ip-city') || '';
  let region = headers?.get('x-vercel-ip-country-region') || '';
  let country = headers?.get('x-vercel-ip-country') || '';

  // Decode URI component for UTF-8 city names from Vercel headers
  try {
    if (city) city = decodeURIComponent(city);
  } catch {}

  let org = '';
  let isp = '';

  // Clean IP (strip port or IPv6 mapping if present)
  const cleanIp = (ip || '').split(',')[0].trim().replace(/^::ffff:/, '');

  const isLocal =
    !cleanIp ||
    cleanIp === '127.0.0.1' ||
    cleanIp === '::1' ||
    cleanIp === 'localhost' ||
    cleanIp.startsWith('192.168.') ||
    cleanIp.startsWith('10.');

  if (!isLocal) {
    try {
      // Query IP-API for rich campus/organization/ISP details (free, no token needed)
      const res = await fetch(`http://ip-api.com/json/${cleanIp}?fields=status,country,regionName,city,isp,org,as`, {
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.status === 'success') {
          city = city || data.city || '';
          region = region || data.regionName || '';
          country = country || data.country || '';
          org = data.org || '';
          isp = data.isp || '';
        }
      }
    } catch {
      // Fallback cleanly on timeout or network block
    }
  } else {
    city = city || 'Local Development';
    country = country || 'Localhost';
  }

  return {
    city: city || 'Unknown City',
    region: region || '',
    country: country || 'Unknown Country',
    org: org || isp || '',
    isp: isp || '',
    ip: cleanIp || 'Unknown IP',
  };
}

// Telegram Circuit Breaker
let telegramFailureCount = 0;
let telegramCircuitBreakerUntil = 0;
const MAX_FAILURES_BEFORE_BREAK = 3;
const CIRCUIT_BREAKER_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes

/**
 * Send formatted HTML alert to Telegram Bot
 */
export async function sendTelegramNotification(messageHtml: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    return false;
  }

  const now = Date.now();
  if (now < telegramCircuitBreakerUntil) {
    console.warn('[Telemetry] Telegram circuit breaker active; skipping notification');
    return false;
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: messageHtml,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(4000),
    });

    if (res.ok) {
      telegramFailureCount = 0;
      return true;
    } else {
      telegramFailureCount++;
      if (telegramFailureCount >= MAX_FAILURES_BEFORE_BREAK) {
        telegramCircuitBreakerUntil = Date.now() + CIRCUIT_BREAKER_COOLDOWN_MS;
        console.warn(`[Telemetry] Telegram repeated failures (${telegramFailureCount}). Circuit opened for 5 minutes.`);
      }
      return false;
    }
  } catch (err: any) {
    telegramFailureCount++;
    if (telegramFailureCount >= MAX_FAILURES_BEFORE_BREAK) {
      telegramCircuitBreakerUntil = Date.now() + CIRCUIT_BREAKER_COOLDOWN_MS;
      console.warn(`[Telemetry] Telegram repeated failures (${telegramFailureCount}). Circuit opened for 5 minutes.`);
    }
    console.warn('[Telemetry] Failed to deliver Telegram notification:', err?.message || err);
    return false;
  }
}
