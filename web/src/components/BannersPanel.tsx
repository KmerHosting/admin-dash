import { createSignal, For, onMount, Show } from 'solid-js';
import { Add, Button, Checkbox, Edit, InlineNotification, Modal, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextInput, Toggle, TrashCan } from '@/carbon';
import { siteCampaignsRequest } from '@/lib/api';
import { BANNER_LANGUAGES, CAMPAIGN_TEMPLATES } from '@/lib/campaign-templates';
import { useCanWrite } from '@/lib/permissions';
import { TableSkeleton } from './Skeletons';
import { createListFilter, EmptyList, ListBar } from './ListBar';
import { State } from './StatusDot';

// Promotional banners shown at the top of the website, the Dashboard and LXC
// (dash repo: site_campaigns table and the dashboard-site-campaigns function).
// A top-up bonus campaign also gives the extra credit on top-ups while it runs.
type Campaign = {
  id: string; label: string; purpose: Purpose; percent: number | null; minTopupMicros: number | null;
  maxBonusMicros: number | null; promoCode: string | null; message: { en: string; fr: string };
  actionLabel: { en: string | null; fr: string | null }; actionUrl: string | null; surfaces: Surface[];
  translations?: Translations;
  startsAt: string; endsAt: string; active: boolean; updatedAt: string;
};
type Purpose = 'topup_bonus' | 'promo_code' | 'announcement';
type Translations = Record<string, { message: string; action?: string }>;
type Surface = 'dash' | 'website' | 'lxc';
type CampaignsResponse = { campaigns: Campaign[] };

const PURPOSES: Array<{ key: Purpose; label: string; help: string }> = [
  { key: 'topup_bonus', label: 'Top-up bonus', help: 'Customers get this percentage as extra credit on top-ups made while the banner runs. The button opens the top-up window.' },
  { key: 'promo_code', label: 'Promo code', help: 'Advertises an existing promo code. The discount itself comes from the promo code settings.' },
  { key: 'announcement', label: 'Announcement', help: 'A message only. Add a button link if you want one.' },
];
const SURFACES: Array<{ key: Surface; label: string }> = [
  { key: 'dash', label: 'Dashboard' },
  { key: 'website', label: 'Website' },
  { key: 'lxc', label: 'LXC' },
];
const purposeLabel = (key: string) => PURPOSES.find((item) => item.key === key)?.label || key;

const date = (value: string | null) => value ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
function toLocalInput(iso: string | null) {
  if (!iso) return '';
  const value = new Date(iso);
  if (Number.isNaN(value.getTime())) return '';
  return new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
const fromLocalInput = (value: string) => value ? new Date(value).toISOString() : '';
const dollars = (micros: number | null) => micros ? String(micros / 1_000_000) : '';
const micros = (value: string) => value.trim() ? Math.round(Number(value) * 1_000_000) : null;

type Draft = {
  id: string; label: string; purpose: Purpose; percent: string; minTopup: string; maxBonus: string; promoCode: string;
  messageEn: string; messageFr: string; actionLabelEn: string; actionLabelFr: string; actionUrl: string; translations: Translations;
  surfaces: Surface[]; startsAt: string; endsAt: string; active: boolean;
};

// "1er décembre": the short French month ends with a dot ("déc."), which doubled the full stop.
function frenchDate(value: Date) {
  const day = Number(value.toLocaleDateString('fr-FR', { day: 'numeric', timeZone: 'Africa/Douala' }));
  const month = value.toLocaleDateString('fr-FR', { month: 'long', timeZone: 'Africa/Douala' });
  return `${day === 1 ? '1er' : day} ${month}`;
}

// Same filling as the banner component in the apps, for the preview line.
function preview(draft: Draft, french: boolean) {
  const minimum = Number(draft.minTopup) || 0;
  const lastDay = draft.endsAt ? new Date(new Date(draft.endsAt).getTime() - 1000) : null;
  const end = !lastDay ? '…' : french ? frenchDate(lastDay) : lastDay.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'Africa/Douala' });
  return (french ? draft.messageFr : draft.messageEn)
    .replaceAll('{percent}', () => draft.percent || '…')
    .replaceAll('{min}', () => (minimum ? (french ? `${minimum} $` : `$${minimum}`) : ''))
    .replaceAll('{code}', () => draft.promoCode || '…')
    .replaceAll('{end}', () => end);
}

const campaignState = (campaign: Campaign) => (!campaign.active ? 'Off' : Date.now() < Date.parse(campaign.startsAt) ? 'Scheduled' : Date.now() >= Date.parse(campaign.endsAt) ? 'Ended' : 'Showing');
function CampaignStatus(props: { campaign: Campaign }) {
  const now = Date.now();
  return (
    <Show when={props.campaign.active} fallback={<State type="gray">Off</State>}>
      <Show when={!(now < Date.parse(props.campaign.startsAt))} fallback={<State type="blue">Scheduled</State>}>
        <Show when={!(now >= Date.parse(props.campaign.endsAt))} fallback={<State type="warm-gray">Ended</State>}>
          <State type="green">Showing</State>
        </Show>
      </Show>
    </Show>
  );
}

const PURPOSE_OPTIONS = PURPOSES.map((item) => ({ value: item.key, text: item.label }));

export function BannersPanel(props: { onNotice: (message: string) => void; onError: (message: string) => void }) {
  const canWrite = useCanWrite();
  const [campaigns, setCampaigns] = createSignal<Campaign[] | null>(null);
  const [saving, setSaving] = createSignal(false);
  const [draft, setDraft] = createSignal<Draft | null>(null);
  const [deleting, setDeleting] = createSignal<Campaign | null>(null);
  const [formError, setFormError] = createSignal('');

  const load = () => siteCampaignsRequest<CampaignsResponse>({ action: 'list' })
    .then((response) => setCampaigns(response.campaigns))
    .catch((error) => {
      setCampaigns((current) => current ?? []);
      props.onError(error instanceof Error ? error.message : 'Unable to load the banners.');
    });
  onMount(() => { void load(); });

  const rows = createListFilter(() => campaigns() ?? [], {
    text: (campaign) => `${campaign.label} ${campaign.message.en} ${campaign.promoCode || ''}`,
    facets: [
      { id: 'state', all: 'All statuses', value: campaignState, text: (value) => value },
      { id: 'purpose', all: 'All purposes', value: (campaign) => campaign.purpose, text: (value) => purposeLabel(value as Campaign['purpose']) },
    ],
  });
  const applyTemplate = (key: string) => {
    const template = CAMPAIGN_TEMPLATES.find((item) => item.key === key);
    const current = draft();
    if (!template || !current) return;
    const { en, fr, ...others } = template.texts;
    setDraft({
      ...current, purpose: template.purpose, messageEn: en[0], actionLabelEn: en[1], messageFr: fr[0], actionLabelFr: fr[1],
      translations: Object.fromEntries(Object.entries(others).map(([code, [message, action]]) => [code, { message, action }])),
    });
  };
  const setTranslation = (code: string, change: { message?: string; action?: string }) => {
    const current = draft();
    if (!current) return;
    const previous = current.translations[code] || { message: '' };
    setDraft({ ...current, translations: { ...current.translations, [code]: { ...previous, ...change } } });
  };
  const missing = () => BANNER_LANGUAGES.filter((item) => !draft()?.translations[item.code]?.message.trim());

  const newCampaign = () => {
    const start = new Date();
    const end = new Date(start.getTime() + 7 * 86_400_000);
    setFormError('');
    setDraft({
      id: '', label: '', purpose: 'topup_bonus', percent: '20', minTopup: '25', maxBonus: '100', promoCode: '',
      messageEn: '+{percent}% bonus credit on every top-up of {min} or more, until {end}.',
      messageFr: '+{percent} % de crédit offert sur chaque recharge de {min} ou plus, jusqu’au {end}.',
      actionLabelEn: 'Get the offer', actionLabelFr: 'Profiter de l’offre', actionUrl: '', translations: {},
      surfaces: ['dash', 'website', 'lxc'], startsAt: toLocalInput(start.toISOString()), endsAt: toLocalInput(end.toISOString()), active: true,
    });
    applyTemplate('topup');
  };
  const editCampaign = (campaign: Campaign) => {
    setFormError('');
    setDraft({
      id: campaign.id, label: campaign.label, purpose: campaign.purpose, percent: campaign.percent ? String(campaign.percent) : '',
      minTopup: dollars(campaign.minTopupMicros), maxBonus: dollars(campaign.maxBonusMicros), promoCode: campaign.promoCode || '',
      messageEn: campaign.message.en, messageFr: campaign.message.fr, actionLabelEn: campaign.actionLabel.en || '', actionLabelFr: campaign.actionLabel.fr || '',
      translations: campaign.translations || {},
      actionUrl: campaign.actionUrl || '', surfaces: campaign.surfaces, startsAt: toLocalInput(campaign.startsAt), endsAt: toLocalInput(campaign.endsAt), active: campaign.active,
    });
  };

  const save = async () => {
    const current = draft();
    if (!current) return;
    setSaving(true);
    setFormError('');
    try {
      const response = await siteCampaignsRequest<CampaignsResponse>({
        action: 'save',
        campaign: {
          id: current.id || undefined, label: current.label, purpose: current.purpose, percent: current.percent ? Number(current.percent) : null,
          minTopupMicros: micros(current.minTopup), maxBonusMicros: micros(current.maxBonus), promoCode: current.promoCode,
          messageEn: current.messageEn, messageFr: current.messageFr, actionLabelEn: current.actionLabelEn, actionLabelFr: current.actionLabelFr,
          translations: current.translations, actionUrl: current.actionUrl, surfaces: current.surfaces, startsAt: fromLocalInput(current.startsAt), endsAt: fromLocalInput(current.endsAt), active: current.active,
        },
      });
      setCampaigns(response.campaigns);
      setDraft(null);
      props.onNotice(`Banner ${current.label.trim()} saved. The sites show the change within a minute.`);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Unable to save this banner.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    const target = deleting();
    if (!target) return;
    setSaving(true);
    try {
      const response = await siteCampaignsRequest<CampaignsResponse>({ action: 'delete', id: target.id });
      setCampaigns(response.campaigns);
      props.onNotice(`Banner ${target.label} deleted.`);
      setDeleting(null);
    } catch (error) {
      props.onError(error instanceof Error ? error.message : 'Unable to delete this banner.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Show when={campaigns()} fallback={<TableSkeleton columns={6} label="Loading banners" />}>
        <>
          <div class="admin-offers__toolbar">
            <p>The banner at the top of the website, the Dashboard and LXC. It shows between its start and end dates. A top-up bonus also adds the extra credit while it runs.</p>
            <Show when={canWrite()}><Button size="sm" renderIcon={Add} onClick={newCampaign}>New banner</Button></Show>
          </div>
          <ListBar id="banners" part="dashboard-site-campaigns:list" label="banners" list={rows} search="Name, text or code" onRefresh={load} />
          <Show when={rows.rows().length} fallback={<EmptyList label="banners" list={rows} />}>
            <TableContainer>
              <Table size="lg">
                <TableHead><TableRow><TableHeader>Banner</TableHeader><TableHeader>Purpose</TableHeader><TableHeader>Sites</TableHeader><TableHeader>Runs</TableHeader><TableHeader>Status</TableHeader><TableHeader>Action</TableHeader></TableRow></TableHead>
                <TableBody>
                  <For each={rows.rows()}>
                    {(campaign) => (
                      <TableRow>
                        <TableCell><strong>{campaign.label}</strong><br /><small>{campaign.message.en}</small></TableCell>
                        <TableCell>
                          {purposeLabel(campaign.purpose)}
                          <Show when={campaign.percent}><br /><small>{campaign.percent}%{campaign.purpose === 'topup_bonus' && campaign.minTopupMicros ? ` from $${campaign.minTopupMicros / 1_000_000}` : ''}{campaign.maxBonusMicros ? `, max $${campaign.maxBonusMicros / 1_000_000}` : ''}</small></Show>
                          <Show when={campaign.promoCode}><br /><small>{campaign.promoCode}</small></Show>
                        </TableCell>
                        <TableCell>{campaign.surfaces.map((key) => SURFACES.find((item) => item.key === key)?.label || key).join(', ')}</TableCell>
                        <TableCell>{date(campaign.startsAt)}<br /><small>to {date(campaign.endsAt)}</small></TableCell>
                        <TableCell><CampaignStatus campaign={campaign} /></TableCell>
                        <TableCell>
                          <div class="admin-offers__actions">
                            <Show when={canWrite()}><Button size="sm" kind="ghost" renderIcon={Edit} onClick={() => editCampaign(campaign)}>Edit</Button></Show>
                            <Show when={canWrite()}><Button size="sm" kind="danger--ghost" renderIcon={TrashCan} onClick={() => setDeleting(campaign)}>Delete</Button></Show>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </For>
                </TableBody>
              </Table>
            </TableContainer>
          </Show>

          <Modal
            open={Boolean(draft())}
            modalHeading={draft()?.id ? `Edit ${draft()!.label}` : 'New banner'}
            primaryButtonText={saving() ? 'Saving…' : 'Save'}
            secondaryButtonText="Cancel"
            primaryButtonDisabled={saving()}
            onRequestClose={() => setDraft(null)}
            onRequestSubmit={() => void save()}
          >
            <Show when={draft()}>
              {(current) => (
                <div class="admin-offers__form">
                  <Show when={formError()}><InlineNotification kind="error" lowContrast hideCloseButton title={formError()} /></Show>
                  <TextInput id="banner-label" labelText="Label" helperText="Shown in bold at the start of the banner." placeholder="Black Friday" value={current().label} onInput={(event) => setDraft({ ...current(), label: event.currentTarget.value })} />
                  <Select id="banner-purpose" labelText="Purpose" helperText={PURPOSES.find((item) => item.key === current().purpose)?.help} value={current().purpose} options={PURPOSE_OPTIONS} onChange={(event) => setDraft({ ...current(), purpose: event.currentTarget.value as Purpose })} />
                  <TextInput id="banner-percent" labelText={current().purpose === 'topup_bonus' ? 'Bonus (%)' : 'Percentage (optional, for {percent})'} type="number" min={1} max={100} value={current().percent} onInput={(event) => setDraft({ ...current(), percent: event.currentTarget.value })} />
                  <Show when={current().purpose === 'topup_bonus'}>
                    <TextInput id="banner-min" labelText="Minimum top-up (USD)" type="number" min={0} value={current().minTopup} onInput={(event) => setDraft({ ...current(), minTopup: event.currentTarget.value })} />
                    <TextInput id="banner-max" labelText="Bonus cap per top-up (USD, empty = no cap)" type="number" min={0} value={current().maxBonus} onInput={(event) => setDraft({ ...current(), maxBonus: event.currentTarget.value })} />
                  </Show>
                  <Show when={current().purpose === 'promo_code'}>
                    <TextInput id="banner-code" labelText="Promo code" helperText="Must exist in the Promo codes tab." value={current().promoCode} onInput={(event) => { const value = event.currentTarget.value.toUpperCase(); event.currentTarget.value = value; setDraft({ ...current(), promoCode: value }); }} />
                  </Show>
                  <TextInput id="banner-starts" labelText="Starts" type="datetime-local" value={current().startsAt} onInput={(event) => setDraft({ ...current(), startsAt: event.currentTarget.value })} />
                  <TextInput id="banner-ends" labelText="Ends" helperText="The banner and the bonus stop at this time." type="datetime-local" value={current().endsAt} onInput={(event) => setDraft({ ...current(), endsAt: event.currentTarget.value })} />
                  <Select id="banner-template" labelText="Ready message" helperText="Fills the message and the button in every language." value="" options={[{ value: '', text: 'Choose a message' }, ...CAMPAIGN_TEMPLATES.map((item) => ({ value: item.key, text: item.label }))]} onChange={(event) => { applyTemplate(event.currentTarget.value); event.currentTarget.value = ''; }} />
                  <TextInput id="banner-message-en" labelText="Message (English)" helperText="You can use {percent}, {min}, {code} and {end}; they follow the settings above." value={current().messageEn} onInput={(event) => setDraft({ ...current(), messageEn: event.currentTarget.value })} />
                  <TextInput id="banner-message-fr" labelText="Message (French)" value={current().messageFr} onInput={(event) => setDraft({ ...current(), messageFr: event.currentTarget.value })} />
                  <div class="admin-banner-preview">
                    <small>Preview</small>
                    <p><strong>{current().label || 'Label'}</strong>: {preview(current(), false)}</p>
                    <p><strong>{current().label || 'Label'}</strong>: {preview(current(), true)}</p>
                  </div>
                  <TextInput id="banner-action-en" labelText="Button text (English)" value={current().actionLabelEn} onInput={(event) => setDraft({ ...current(), actionLabelEn: event.currentTarget.value })} />
                  <TextInput id="banner-action-fr" labelText="Button text (French)" value={current().actionLabelFr} onInput={(event) => setDraft({ ...current(), actionLabelFr: event.currentTarget.value })} />
                  <details class="admin-banner-languages">
                    <summary>Other languages: {BANNER_LANGUAGES.length - missing().length} of {BANNER_LANGUAGES.length} written</summary>
                    <p>If you change the English message, change these too. A language without a message shows the English one.</p>
                    <For each={BANNER_LANGUAGES}>
                      {(item) => (
                        <>
                          <TextInput id={`banner-message-${item.code}`} labelText={`Message (${item.name})`} value={current().translations[item.code]?.message || ''} onInput={(event) => setTranslation(item.code, { message: event.currentTarget.value })} />
                          <TextInput id={`banner-action-${item.code}`} labelText={`Button text (${item.name})`} value={current().translations[item.code]?.action || ''} onInput={(event) => setTranslation(item.code, { action: event.currentTarget.value })} />
                        </>
                      )}
                    </For>
                  </details>
                  <TextInput id="banner-action-url" labelText="Button link (optional)" helperText={current().purpose === 'topup_bonus' ? 'Empty: opens the top-up window.' : current().purpose === 'promo_code' ? 'Empty: opens the Dashboard.' : 'Empty: no button.'} placeholder="https://" value={current().actionUrl} onInput={(event) => setDraft({ ...current(), actionUrl: event.currentTarget.value })} />
                  <fieldset class="admin-offers__products">
                    <legend>Show on</legend>
                    <For each={SURFACES}>
                      {(surface) => (
                        <Checkbox
                          id={`banner-surface-${surface.key}`}
                          labelText={surface.label}
                          checked={current().surfaces.includes(surface.key)}
                          onChange={(checked) => setDraft({ ...current(), surfaces: checked ? [...current().surfaces, surface.key] : current().surfaces.filter((key) => key !== surface.key) })}
                        />
                      )}
                    </For>
                  </fieldset>
                  <Toggle id="banner-active" labelText="Banner on" labelA="Off" labelB="On" toggled={current().active} onToggle={(active) => setDraft({ ...current(), active })} />
                </div>
              )}
            </Show>
          </Modal>

          <Modal
            open={Boolean(deleting())}
            danger
            modalHeading={deleting() ? `Delete ${deleting()!.label}?` : ''}
            primaryButtonText={saving() ? 'Deleting…' : 'Delete'}
            secondaryButtonText="Cancel"
            primaryButtonDisabled={saving()}
            onRequestClose={() => setDeleting(null)}
            onRequestSubmit={() => void remove()}
          >
            <p>The banner disappears from every site and its top-up bonus stops. Bonuses already given stay. To pause it instead, edit it and switch it off.</p>
          </Modal>
        </>
    </Show>
  );
}
