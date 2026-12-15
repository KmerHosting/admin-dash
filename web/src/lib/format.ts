export function formatDate(value: string | null | undefined, withTime = false) {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }).format(parsed);
}

export function formatUsdMicros(value: number | null | undefined) {
  if (value === null || value === undefined) return 'Not set';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(value) / 1_000_000);
}

export function statusTag(status: string) {
  const normalized = String(status || '').toLowerCase();
  if (['active', 'paid', 'sent', 'submitted', 'success', 'completed'].includes(normalized)) return 'green' as const;
  if (['suspended', 'expired', 'failed', 'disabled', 'error'].includes(normalized)) return 'red' as const;
  if (['warning', 'pending', 'queued'].includes(normalized)) return 'warm-gray' as const;
  return 'cool-gray' as const;
}
