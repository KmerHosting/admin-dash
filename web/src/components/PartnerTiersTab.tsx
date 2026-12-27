import { createSignal, For, onMount, Show } from 'solid-js';
import { Button, InlineNotification, NumberInput, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextInput } from '@/carbon';
import { partnerProgramRequest } from '@/lib/api';
import { useCanWrite } from '@/lib/permissions';
import { useConfirm } from './ConfirmDialog';
import { TableSkeleton } from './Skeletons';
import { Refresh } from './Refresh';

// Reseller discount grid (partner_discount_tiers): tier by reseller MRR at month close.
type Tier = { code: string; name: string; minMrrUsd: number; percent: number };

export function PartnerTiersTab(props: { onNotice: (message: string) => void; onError: (message: string) => void }) {
  const confirm = useConfirm();
  const canWrite = useCanWrite();
  const [tiers, setTiers] = createSignal<Tier[] | null>(null);
  const [saved, setSaved] = createSignal('');
  const [saving, setSaving] = createSignal(false);
  const [problem, setProblem] = createSignal('');

  const apply = (rows: Tier[]) => { setTiers(rows); setSaved(JSON.stringify(rows)); };
  const fetchTiers = async () => {
    const result = await partnerProgramRequest<{ tiers: Tier[] }>('admin_partner_tiers');
    return (result.tiers || []).map((tier) => ({ ...tier, minMrrUsd: Number(tier.minMrrUsd), percent: Number(tier.percent) }));
  };
  const load = () => fetchTiers().then(apply).catch((error) => {
    props.onError(error instanceof Error ? error.message : 'Unable to load the discount tiers.');
    setTiers((current) => current || []);
  });

  onMount(() => { void load(); });

  const patch = (code: string, change: Partial<Tier>) => setTiers((current) => (current || []).map((tier) => (tier.code === code ? { ...tier, ...change } : tier)));
  const dirty = () => (tiers() ? JSON.stringify(tiers()) !== saved() : false);

  const save = async () => {
    const rows = tiers();
    if (!rows) return;
    setProblem('');
    if (rows.some((tier) => !tier.name.trim())) return setProblem('Every tier needs a name.');
    if (rows.some((tier) => !Number.isFinite(tier.minMrrUsd) || tier.minMrrUsd < 0)) return setProblem('Minimum MRR must be 0 or more.');
    if (rows.some((tier) => !Number.isFinite(tier.percent) || tier.percent < 0 || tier.percent > 100)) return setProblem('Discount must be between 0 and 100.');
    const confirmed = await confirm({
      title: 'Save the discount tiers?',
      body: <p>The new percentages apply to the next purchases and renewals of every partner. Partner tiers are recomputed from MRR at month close.</p>,
      confirmLabel: 'Save tiers',
    });
    if (!confirmed) return;
    setSaving(true);
    try {
      await partnerProgramRequest('admin_partner_tiers_update', { tiers: rows.map((tier) => ({ code: tier.code, name: tier.name.trim(), minMrrUsd: tier.minMrrUsd, percent: tier.percent })) });
      props.onNotice('Discount tiers saved.');
      await load();
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to save the discount tiers.');
    } finally {
      setSaving(false);
    }
  };

  // Rows are keyed by code: <For> over the codes keeps each row's inputs (and focus) while typing.
  const codes = () => (tiers() || []).map((tier) => tier.code);
  const tier = (code: string) => (tiers() || []).find((row) => row.code === code)!;

  return (
    <Show when={tiers()} fallback={<TableSkeleton columns={4} label="Loading discount tiers" />}>
      <div class="admin-offers__toolbar">
        <p>Discount on the net price of reseller orders and renewals. A partner is placed in a tier by the MRR of active services at month close, and keeps it the whole next month.</p>
        <Show when={!dirty()}><Refresh part="admin_partner_tiers" label="discount tiers" onRefresh={load} /></Show>
        <Show when={canWrite()}><Button size="sm" disabled={!dirty() || saving()} onClick={() => void save()}>{saving() ? 'Saving…' : 'Save tiers'}</Button></Show>
      </div>
      <Show when={problem()}><InlineNotification kind="error" lowContrast hideCloseButton title={problem()} /></Show>
      <Show when={codes().length} fallback={<p class="admin-empty">No tier defined.</p>}>
        <TableContainer class="admin-table-container">
          <Table size="lg" aria-label="Partner discount tiers">
            <TableHead><TableRow><TableHeader>Code</TableHeader><TableHeader>Name</TableHeader><TableHeader>Minimum MRR (USD)</TableHeader><TableHeader>Discount (%)</TableHeader></TableRow></TableHead>
            <TableBody>
              <For each={codes()}>
                {(code) => (
                  <TableRow>
                    <TableCell><code>{code}</code></TableCell>
                    <TableCell><TextInput id={`tier-name-${code}`} size="sm" labelText={`Name of ${code}`} hideLabel readOnly={!canWrite()} maxLength={40} value={tier(code).name} onInput={(event) => patch(code, { name: event.currentTarget.value })} /></TableCell>
                    <TableCell><NumberInput id={`tier-mrr-${code}`} size="sm" class="admin-tiers__input" label={`Minimum MRR of ${code}`} hideLabel readOnly={!canWrite()} min={0} step={50} value={tier(code).minMrrUsd} onValue={(value) => patch(code, { minMrrUsd: Number(value) })} /></TableCell>
                    <TableCell><NumberInput id={`tier-percent-${code}`} size="sm" class="admin-tiers__input" label={`Discount of ${code}`} hideLabel readOnly={!canWrite()} min={0} max={100} step={0.5} value={tier(code).percent} onValue={(value) => patch(code, { percent: Number(value) })} /></TableCell>
                  </TableRow>
                )}
              </For>
            </TableBody>
          </Table>
        </TableContainer>
      </Show>
    </Show>
  );
}
