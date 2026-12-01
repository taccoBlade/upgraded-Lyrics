import type { RecordingVersionType } from './types';

interface VersionRule {
  readonly type: RecordingVersionType;
  readonly pattern: RegExp;
  readonly label: string;
}

const VERSION_RULES: readonly VersionRule[] = [
  { type: 'slowed', pattern: /\b(slowed|reverb\s*mix|slowed\s*\+?\s*reverb|lo-fi\s*flip)\b/i, label: 'Slowed / Reverb' },
  { type: 'sped_up', pattern: /\b(sped\s*up|nightcore|speed\s*up|8d\s*audio)\b/i, label: 'Sped Up / Nightcore' },
  { type: 'karaoke', pattern: /\b(karaoke|backing\s*track|in\s+the\s+style\s+of)\b/i, label: 'Karaoke' },
  { type: 'cover', pattern: /\b(cover|tribute|fingerstyle|piano\s*version|violin\s*cover|guitar\s*cover)\b/i, label: 'Cover / Tribute' },
  { type: 'live', pattern: /\b(live(\s+(at|from|in|on|session|version))?|mtv\s+unplugged|concert)\b/i, label: 'Live' },
  { type: 'acoustic', pattern: /\b(acoustic|unplugged)\b/i, label: 'Acoustic' },
  { type: 'instrumental', pattern: /\b(instrumental|acapella|a\s*cappella)\b/i, label: 'Instrumental / Acapella' },
  { type: 'remix', pattern: /\b(remix|rework|vip|bootleg|club\s*mix|flip)\b/i, label: 'Remix / Rework' },
  { type: 'radio_edit', pattern: /\b(radio\s*edit|single\s*edit)\b/i, label: 'Radio Edit' },
  { type: 'remaster', pattern: /\b(remaster(?:ed)?|anniversary\s+edition|\d{4}\s+mix)\b/i, label: 'Remaster' },
  { type: 'demo', pattern: /\b(demo(\s+version)?)\b/i, label: 'Demo' },
];

/** Classify recording edition from title and album context without false positives. */
export function classifyRecordingVersion(title: string, album = ''): {
  versionType: RecordingVersionType;
  matchedLabel?: string;
} {
  const titleText = title || '';
  const combined = `${titleText} ${album || ''}`;

  for (const rule of VERSION_RULES) {
    // Allow live/remaster tags in album context, but restrict cover/karaoke/slowed mostly to title unless explicit
    const targetText = rule.type === 'live' || rule.type === 'remaster' ? combined : titleText;
    if (rule.pattern.test(targetText)) {
      return { versionType: rule.type, matchedLabel: rule.label };
    }
  }
  return { versionType: 'studio' };
}

/**
 * Determine if two classified versions can safely substitute for one another.
 * Prevents substituting covers, slowed/sped-up edits, karaoke, or live tracks for studio originals.
 */
export function checkVersionCompatibility(
  requested: RecordingVersionType,
  candidate: RecordingVersionType,
  candidateTitle = '',
  requestedTitle = ''
): { compatible: boolean; conflictReason?: string } {
  if (requested === candidate) {
    return { compatible: true };
  }
  if (requested === 'studio' && candidate === 'remaster') {
    return { compatible: true };
  }
  if (requested === 'remaster' && candidate === 'studio') {
    return { compatible: true };
  }
  if (requested === 'studio' && candidate === 'radio_edit') {
    return { compatible: true };
  }
  if (candidate === 'cover' || candidate === 'karaoke') {
    return { compatible: false, conflictReason: `Candidate is ${candidate} while original recording requested` };
  }
  if (requested === 'studio' && candidate === 'live') {
    return { compatible: false, conflictReason: `Live version conflict (${candidateTitle || 'Live'} vs Studio)` };
  }
  if (requested === 'live' && candidate === 'studio') {
    return { compatible: false, conflictReason: `Studio version returned when Live requested (${requestedTitle})` };
  }
  return {
    compatible: false,
    conflictReason: `Version mismatch: requested ${requested}, got ${candidate}`,
  };
}
