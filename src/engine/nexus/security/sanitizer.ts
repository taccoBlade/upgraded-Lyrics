const SECRET_KEY_PATTERN = /(secret|token|apikey|api_key|password|authorization|cookie|credential|service_role)/i;
const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]/g;

/** Strip control chars and bound metadata field lengths cleanly. */
export function sanitizeMetadataText(value: unknown, maxLength = 240, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(CONTROL_CHARS_RE, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength).trimEnd() : cleaned;
}

/** Deep-redact sensitive fields from logs or diagnostic payloads before emission. */
export function redactSecretValues<T>(input: T, seen = new WeakSet<object>()): T {
  if (input === null || input === undefined || typeof input !== 'object') {
    return input;
  }
  if (seen.has(input as object)) {
    return '[Circular]' as unknown as T;
  }
  seen.add(input as object);

  if (Array.isArray(input)) {
    return input.map((item) => redactSecretValues(item, seen)) as unknown as T;
  }

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (SECRET_KEY_PATTERN.test(k)) {
      out[k] = v ? '[REDACTED]' : null;
    } else {
      out[k] = redactSecretValues(v, seen);
    }
  }
  return out as T;
}
