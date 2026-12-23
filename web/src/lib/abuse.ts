// Labels and rules of abuse alerts (admin-data-tools admin_abuse_* actions).

export type AbuseSeverity = 'info' | 'warning' | 'critical';
export type AbuseStatus = 'new' | 'investigating' | 'confirmed' | 'false_positive';

export const SIGNAL_LABELS: Record<string, string> = {
  smtp_volume: 'Outbound mail volume (spam)',
  fanout_scan: 'Connections to many hosts (scan)',
  ssh_bruteforce: 'Outbound SSH brute force',
  mining: 'Crypto mining',
  traffic_spike: 'Outbound traffic spike',
  domain_feed: 'Domain listed in an abuse feed',
  c2_contact: 'Contact with botnet C2',
  disk_over_limit: 'Disk use above the plan',
  orphan_server: 'Cancelled server still running',
};

/** Unit of the measured value of each signal, for the evidence chart. */
export const SIGNAL_UNITS: Record<string, string> = {
  smtp_volume: 'new SMTP connections / interval',
  fanout_scan: 'new connections / interval',
  ssh_bruteforce: 'new SSH connections / interval',
  mining: 'CPU %',
  traffic_spike: 'Mbit/s out',
  domain_feed: 'listed domains',
  c2_contact: 'C2 connections',
  disk_over_limit: 'GB used',
  orphan_server: '',
};

export const STATUS_LABELS: Record<AbuseStatus, string> = { new: 'New', investigating: 'Investigating', confirmed: 'Confirmed', false_positive: 'False positive' };

export function severityTone(severity: string): 'error' | 'warning' | 'info' {
  return severity === 'critical' ? 'error' : severity === 'warning' ? 'warning' : 'info';
}

export function statusTone(status: string): 'warning' | 'info' | 'error' | 'neutral' {
  if (status === 'new') return 'warning';
  if (status === 'investigating') return 'info';
  if (status === 'confirmed') return 'error';
  return 'neutral';
}

/** Status changes offered from a status: new -> investigating -> confirmed / false positive. */
export function nextStatuses(status: string): AbuseStatus[] {
  if (status === 'new') return ['investigating', 'confirmed', 'false_positive'];
  if (status === 'investigating') return ['confirmed', 'false_positive'];
  return [];
}

/** A confirmed or false-positive decision needs a note (the backend checks it too). */
export function needsNote(status: AbuseStatus) {
  return status === 'confirmed' || status === 'false_positive';
}

export function signalLabel(signal: string) {
  return SIGNAL_LABELS[signal] || signal;
}
