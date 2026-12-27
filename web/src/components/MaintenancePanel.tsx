import { createSignal, For, onMount, Show } from 'solid-js';
import { Button, InlineNotification, Layer, Save, TextArea, TextInput, Toggle } from '@/carbon';
import { useCanWrite } from '@/lib/permissions';
import { platformStatus, setPlatformStatus, type PlatformTarget, type PlatformTargetState } from '@/lib/api';
import { CardsSkeleton } from './Skeletons';
import { Refresh } from './Refresh';
import { State } from './StatusDot';

const targets: { key: PlatformTarget; title: string; address: string; effect: string }[] = [
  { key: 'website', title: 'Website', address: 'kmerhosting.com', effect: 'Every page answers HTTP 503 with the maintenance screen.' },
  { key: 'dash', title: 'Customer Dashboard', address: 'dash.kmerhosting.com', effect: 'Customers see the maintenance screen instead of the Dashboard. Impersonation sessions keep access.' },
  { key: 'lxc', title: 'LXC platform', address: 'lxc.kmerhosting.com', effect: 'Visitors and customers see the maintenance screen. Running servers are not affected.' },
];

type Draft = { maintenance: boolean; reason: string; expectedEnd: string };

// <input type="datetime-local"> works in local time without a zone; these convert to and from ISO.
export function toLocalInput(iso: string | null) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function draftOf(state: PlatformTargetState | undefined): Draft {
  return { maintenance: Boolean(state?.maintenance), reason: state?.reason ?? '', expectedEnd: toLocalInput(state?.expectedEnd ?? null) };
}

export function MaintenancePanel(props: { onNotice: (message: string) => void; onError: (message: string) => void }) {
  const canWrite = useCanWrite();
  const [saved, setSaved] = createSignal<Record<PlatformTarget, PlatformTargetState> | null>(null);
  const [drafts, setDrafts] = createSignal<Record<PlatformTarget, Draft> | null>(null);
  const [saving, setSaving] = createSignal<PlatformTarget | null>(null);

  const apply = (next: Record<PlatformTarget, PlatformTargetState>) => {
    setSaved(next);
    setDrafts({ website: draftOf(next.website), dash: draftOf(next.dash), lxc: draftOf(next.lxc) });
  };

  const load = () => platformStatus().then((payload) => apply(payload.targets)).catch((reason) => props.onError(reason instanceof Error ? reason.message : 'Unable to load the platform status.'));
  onMount(() => { void load(); });

  const update = (target: PlatformTarget, patch: Partial<Draft>) => setDrafts((current) => current ? { ...current, [target]: { ...current[target], ...patch } } : current);

  const save = async (target: PlatformTarget) => {
    const draft = drafts()![target];
    const expectedEnd = draft.expectedEnd ? new Date(draft.expectedEnd) : null;
    if (draft.maintenance && expectedEnd && expectedEnd.getTime() <= Date.now()) {
      props.onError('The expected end must be in the future. Leave it empty to show "back soon".');
      return;
    }
    setSaving(target);
    try {
      const payload = await setPlatformStatus({ target, maintenance: draft.maintenance, reason: draft.reason.trim(), expectedEnd: draft.maintenance && expectedEnd ? expectedEnd.toISOString() : null });
      apply(payload.targets);
      props.onNotice(draft.maintenance ? 'Maintenance is on. Visitors see it within about 30 seconds.' : 'Maintenance is off. The platform reopens within about 30 seconds.');
    } catch (reason) {
      props.onError(reason instanceof Error ? reason.message : 'Unable to save the platform status.');
    } finally {
      setSaving(null);
    }
  };

  return (
    <Show when={saved() && drafts()} fallback={<CardsSkeleton label="Loading platform status" />}>
      <div class="admin-maintenance">
        <InlineNotification kind="info" lowContrast hideCloseButton title="How it works" subtitle="Switch a platform to maintenance, optionally say why and when it will be back, then save. Without a reason or an end time, visitors read a short default message and “We will be back soon”." />
        <div class="admin-panel-tools"><Refresh part="platform-status" label="the platform status" onRefresh={load} /></div>
        <div class="admin-maintenance__grid">
          <For each={targets}>
            {(target) => {
              const draft = () => drafts()![target.key];
              const live = () => saved()![target.key];
              const changed = () => draft().maintenance !== live().maintenance || draft().reason.trim() !== (live().reason ?? '') || draft().expectedEnd !== toLocalInput(live().expectedEnd);
              return (
                <Layer withBackground class="admin-maintenance__card">
                  <div class="admin-maintenance__head">
                    <div><h2>{target.title}</h2><p>{target.address}</p></div>
                    <State type={live().maintenance ? 'red' : 'green'}>{live().maintenance ? 'In maintenance' : 'Online'}</State>
                  </div>
                  <p class="admin-maintenance__effect">{target.effect}</p>
                  <Toggle id={`maintenance-${target.key}`} labelText="Maintenance mode" labelA="Off" labelB="On" toggled={draft().maintenance} readOnly={!canWrite()} disabled={!canWrite()} onToggle={(checked) => update(target.key, { maintenance: checked })} />
                  <TextArea id={`maintenance-reason-${target.key}`} labelText="Reason shown to visitors (optional)" placeholder="We are upgrading the platform." rows={3} maxCount={500} enableCounter value={draft().reason} disabled={!canWrite() || !draft().maintenance} onInput={(event) => update(target.key, { reason: event.currentTarget.value })} />
                  <TextInput id={`maintenance-end-${target.key}`} type="datetime-local" labelText="Expected back (optional, your local time)" helperText="Visitors see it in their own time zone." value={draft().expectedEnd} disabled={!canWrite() || !draft().maintenance} onInput={(event) => update(target.key, { expectedEnd: event.currentTarget.value })} />
                  <Button size="md" kind={draft().maintenance ? 'danger' : 'primary'} renderIcon={Save} disabled={!canWrite() || !changed() || saving() !== null} onClick={() => void save(target.key)}>
                    {saving() === target.key ? 'Saving…' : draft().maintenance ? 'Save and show maintenance' : 'Save and reopen'}
                  </Button>
                </Layer>
              );
            }}
          </For>
        </div>
      </div>
    </Show>
  );
}
