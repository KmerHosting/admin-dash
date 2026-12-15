const secretKey = /pass(word|wd)?|secret|token|api[_-]?key|authorization|cookie|credential|private|signature|otp|jwt|bearer/i;
const secretValue = /^(eyJ[\w-]+\.[\w-]+\.[\w-]+|sk_[\w-]{8,}|pk_[\w-]{8,}|Bearer\s+\S+|[A-Za-z0-9_-]{40,})$/;

/** Returns a copy of audit metadata with anything that looks like a secret replaced. */
export function redactMetadata(value: unknown, key = ''): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map((item) => redactMetadata(item, key));
  if (typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([name, item]) => [name, redactMetadata(item, name)]));
  }
  if (secretKey.test(key) && !/^(true|false)$/i.test(String(value)) && typeof value !== 'boolean') return '[redacted]';
  if (typeof value === 'string' && secretValue.test(value.trim())) return '[redacted]';
  return value;
}
