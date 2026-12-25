export type FailedOperation = {
  id: string; source: 'dash' | 'portal' | 'mail' | 'job'; action: string; email: string; code: string | null; message: string | null;
  status: 'retrying' | 'recovered' | 'failed'; attempts: number; occurrences: number;
  first_at: string; last_at: string; recovered_at: string | null; read_at: string | null;
};

export const SOURCE_LABELS: Record<FailedOperation['source'], string> = { dash: 'Dashboard', portal: 'VPS portal', mail: 'Email', job: 'Order or automatic task' };
export const STATUS_LABELS: Record<FailedOperation['status'], string> = { failed: 'Failed', retrying: 'Still trying', recovered: 'Recovered' };

export const failureStatus = (row: Pick<FailedOperation, 'status'>) => STATUS_LABELS[row.status] || row.status;
export const failureTone = (row: Pick<FailedOperation, 'status'>) => (row.status === 'failed' ? 'error' as const : row.status === 'retrying' ? 'warning' as const : 'success' as const);
