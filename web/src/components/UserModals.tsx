import { createEffect, createSignal, For, on } from 'solid-js';
import { Locked, Modal, PasswordInput, Select, TextArea, TextInput } from '@/carbon';
import { authRequest, serviceAdminRequest } from '@/lib/api';
import type { AccountAnalysisService, AdminUser } from '@/lib/admin-types';
import { FloatingToast } from './FloatingToast';

type BaseProps = { open: boolean; onClose: () => void; onComplete: (message: string) => void };

function ErrorNotice(props: { error: string | null }) {
  return <FloatingToast kind="error" title={props.error ? 'Request failed' : null} subtitle={props.error ?? undefined} />;
}

export function CreateUserModal(props: BaseProps) {
  const [form, setForm] = createSignal({ email: '', fullName: '', phone: '', countryCode: '' });
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  const submit = async () => {
    setBusy(true); setError(null);
    try {
      const result = await authRequest<{ setupEmailSent: boolean }>('/admin/users/create', form());
      props.onComplete(result.setupEmailSent ? 'Customer created and password setup email sent.' : 'Customer created, but the setup email failed. Ask the customer to use Forgot password.');
      setForm({ email: '', fullName: '', phone: '', countryCode: '' });
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to create the customer.'); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={props.open} modalHeading="Create customer" primaryButtonText={busy() ? 'Creating…' : 'Create customer'} secondaryButtonText="Cancel" onRequestClose={() => props.onClose()} onRequestSubmit={() => void submit()} primaryButtonDisabled={busy() || !form().email || !form().fullName}>
      <p class="admin-modal-intro">The account is created with no shared password. The customer receives a one-time setup code by email.</p>
      <div class="admin-form-grid">
        <TextInput id="create-email" type="email" labelText="Email" value={form().email} onInput={(event) => setForm((current) => ({ ...current, email: event.currentTarget.value }))} required />
        <TextInput id="create-name" labelText="Full name" value={form().fullName} onInput={(event) => setForm((current) => ({ ...current, fullName: event.currentTarget.value }))} required />
        <TextInput id="create-country-code" labelText="Country calling code" placeholder="237" value={form().countryCode} onInput={(event) => setForm((current) => ({ ...current, countryCode: event.currentTarget.value }))} />
        <TextInput id="create-phone" labelText="Phone" value={form().phone} onInput={(event) => setForm((current) => ({ ...current, phone: event.currentTarget.value }))} />
      </div>
      <ErrorNotice error={error()} />
    </Modal>
  );
}

const editableFields = [
  ['full_name', 'Full name'], ['first_name', 'First name'], ['last_name', 'Last name'], ['username', 'Username'],
  ['company_name', 'Company'], ['country_code', 'Country calling code'], ['phone', 'Phone'], ['whatsapp', 'WhatsApp'],
  ['address', 'Address'], ['city', 'City'], ['state_region', 'State / region'], ['postal_code', 'Postal code'],
  ['country', 'Country'], ['timezone', 'Timezone'], ['website', 'Website'], ['profile_photo_url', 'Profile photo URL'],
] as const;

const languageOptions = [
  ['en', 'English'],
  ['fr', 'French'],
  ['es', 'Spanish'],
  ['pt', 'Portuguese'],
  ['de', 'German'],
  ['zh-Hans', 'Chinese (Simplified)'],
  ['ar', 'Arabic'],
  ['hi', 'Hindi'],
  ['bn', 'Bengali'],
  ['id', 'Indonesian'],
  ['ja', 'Japanese'],
  ['ru', 'Russian'],
  ['it', 'Italian'],
  ['ko', 'Korean'],
  ['tr', 'Turkish'],
  ['vi', 'Vietnamese'],
  ['ur', 'Urdu'],
  ['nl', 'Dutch'],
  ['pl', 'Polish'],
  ['fa', 'Persian'],
] as const;

const contactOptions = [{ value: 'email', text: 'Email' }, { value: 'phone', text: 'Phone' }, { value: 'whatsapp', text: 'WhatsApp' }];

export function EditUserModal(props: BaseProps & { user: AdminUser | null }) {
  const [profile, setProfile] = createSignal<Record<string, string>>({});
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  createEffect(on([() => props.open, () => props.user], ([open, user]) => {
    if (!open || !user) return;
    const next: Record<string, string> = { email: user.email, bio: user.bio || '', preferred_language: user.preferred_language || 'en', preferred_contact_method: user.preferred_contact_method || 'email' };
    for (const [field] of editableFields) next[field] = String(user[field] || '');
    setProfile(next); setError(null);
  }));
  const set = (field: string, value: string) => setProfile((current) => ({ ...current, [field]: value }));
  const submit = async () => {
    const user = props.user;
    if (!user) return;
    setBusy(true); setError(null);
    try {
      const result = await authRequest<{ emailSent: boolean; productEmailSyncRequired: boolean }>('/admin/users/update', { userId: user.id, profile: profile() });
      props.onComplete(`${result.emailSent ? 'Customer profile updated and notified.' : 'Customer profile updated; notification email failed.'}${result.productEmailSyncRequired ? ' Product portal emails must be reviewed separately.' : ''}`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to update the customer.'); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={props.open} size="lg" modalHeading="Edit customer profile" primaryButtonText={busy() ? 'Saving…' : 'Save changes'} secondaryButtonText="Cancel" onRequestClose={() => props.onClose()} onRequestSubmit={() => void submit()} primaryButtonDisabled={busy() || !props.user}>
      <p class="admin-modal-intro">Identity, role, password and account status use separate protected workflows. Changing the central email does not silently rewrite product portal identities.</p>
      <div class="admin-form-grid admin-form-grid--wide">
        <TextInput id="edit-email" type="email" labelText="Email" value={profile().email || ''} onInput={(event) => set('email', event.currentTarget.value)} />
        <For each={editableFields}>
          {([field, label]) => <TextInput id={`edit-${field}`} labelText={label} value={profile()[field] || ''} onInput={(event) => set(field, event.currentTarget.value)} />}
        </For>
        <Select id="edit-language" labelText="Preferred language" value={profile().preferred_language || 'en'} options={languageOptions.map(([value, text]) => ({ value, text }))} onChange={(event) => set('preferred_language', event.currentTarget.value)} />
        <Select id="edit-contact" labelText="Preferred contact" value={profile().preferred_contact_method || 'email'} options={contactOptions} onChange={(event) => set('preferred_contact_method', event.currentTarget.value)} />
        <div class="admin-form-span"><TextArea id="edit-bio" labelText="Bio" value={profile().bio || ''} onInput={(event) => set('bio', event.currentTarget.value)} /></div>
      </div>
      <ErrorNotice error={error()} />
    </Modal>
  );
}

export function PasswordModal(props: BaseProps & { user: AdminUser | null }) {
  const [password, setPassword] = createSignal('');
  const [confirmation, setConfirmation] = createSignal('');
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  createEffect(on(() => props.open, (open) => {
    if (!open) return;
    setPassword(''); setConfirmation(''); setError(null);
  }));
  const submit = async () => {
    const user = props.user;
    if (!user) return;
    if (password().length < 12) { setError('Use at least 12 characters.'); return; }
    if (password() !== confirmation()) { setError('The password confirmation does not match.'); return; }
    setBusy(true); setError(null);
    try {
      await authRequest<{ changed: boolean; sessionsRevoked: boolean }>('/admin/users/password', { userId: user.id, password: password() });
      props.onComplete('Password changed and all sessions revoked.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to change the customer password.'); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={props.open} modalHeading="Set customer password" primaryButtonText={busy() ? 'Changing…' : 'Change password'} secondaryButtonText="Cancel" onRequestClose={() => props.onClose()} onRequestSubmit={() => void submit()} primaryButtonDisabled={busy() || !props.user || password().length < 12 || password() !== confirmation()}>
      <p class="admin-modal-intro">This protected action updates central and Supabase authentication and revokes every active session. The password is never emailed or stored in the admin interface.</p>
      <div class="admin-form-stack">
        <PasswordInput id="admin-user-password" labelText="New password" hideLabel placeholder="New password" leadingIcon={<Locked size={16} />} helperText="12 to 128 characters" value={password()} onInput={(event) => setPassword(event.currentTarget.value)} />
        <PasswordInput id="admin-user-password-confirm" labelText="Confirm password" hideLabel placeholder="Confirm password" leadingIcon={<Locked size={16} />} value={confirmation()} onInput={(event) => setConfirmation(event.currentTarget.value)} />
      </div>
      <ErrorNotice error={error()} />
    </Modal>
  );
}

export function ResellerPasswordModal(props: BaseProps & { service: AccountAnalysisService | null }) {
  const [password, setPassword] = createSignal('');
  const [confirmation, setConfirmation] = createSignal('');
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);

  createEffect(on([() => props.open, () => props.service?.id], ([open]) => {
    if (!open) return;
    setPassword('');
    setConfirmation('');
    setError(null);
  }));

  const submit = async () => {
    const service = props.service;
    if (!service) return;
    if (password().length < 8) { setError('Enter the current DirectAdmin password (at least 8 characters).'); return; }
    if (password() !== confirmation()) { setError('The password confirmation does not match.'); return; }
    setBusy(true);
    setError(null);
    try {
      const serviceId = service.id.replace(/^(?:service:|legacy:)/, '');
      await serviceAdminRequest<{ synced: boolean; verified: boolean; username: string }>('/reseller-password', { serviceId, password: password() });
      setPassword('');
      setConfirmation('');
      props.onComplete('DirectAdmin Reseller password verified and synchronized.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to synchronize the DirectAdmin password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={props.open} modalHeading="Update DirectAdmin Reseller password" primaryButtonText={busy() ? 'Verifying…' : 'Verify and save'} secondaryButtonText="Cancel" onRequestClose={() => props.onClose()} onRequestSubmit={() => void submit()} primaryButtonDisabled={busy() || !props.service || password().length < 8 || password() !== confirmation()}>
      <p class="admin-modal-intro">Enter the password currently configured in DirectAdmin. KmerHosting verifies it with the provider before replacing the encrypted credential used by one-click login. The password is never stored in this browser or written to audit logs.</p>
      <div class="admin-form-stack">
        <PasswordInput id="reseller-panel-password" labelText="Current DirectAdmin password" hideLabel placeholder="Current DirectAdmin password" leadingIcon={<Locked size={16} />} value={password()} onInput={(event) => setPassword(event.currentTarget.value)} autocomplete="new-password" />
        <PasswordInput id="reseller-panel-password-confirm" labelText="Confirm DirectAdmin password" hideLabel placeholder="Confirm DirectAdmin password" leadingIcon={<Locked size={16} />} value={confirmation()} onInput={(event) => setConfirmation(event.currentTarget.value)} autocomplete="new-password" />
      </div>
      <ErrorNotice error={error()} />
    </Modal>
  );
}

const directionOptions = [{ value: 'add', text: 'Add credit' }, { value: 'reduce', text: 'Reduce credit' }];

export function CreditModal(props: BaseProps & { user: AdminUser | null }) {
  const [direction, setDirection] = createSignal('add');
  const [amount, setAmount] = createSignal('');
  const [reason, setReason] = createSignal('');
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  const submit = async () => {
    const user = props.user;
    if (!user) return;
    const usd = Number(amount());
    if (!Number.isFinite(usd) || usd <= 0) { setError('Enter a positive USD amount.'); return; }
    setBusy(true); setError(null);
    try {
      await authRequest('/admin/credit/adjust', { userId: user.id, amountMicros: Math.round(usd * 1_000_000) * (direction() === 'reduce' ? -1 : 1), reason: reason(), idempotencyKey: `admin-${crypto.randomUUID()}` });
      props.onComplete('Credit adjusted, recorded permanently and user notified.');
      setAmount(''); setReason('');
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Unable to adjust credit.'); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={props.open} modalHeading="Adjust account credit" primaryButtonText={busy() ? 'Applying…' : 'Apply adjustment'} secondaryButtonText="Cancel" danger={direction() === 'reduce'} onRequestClose={() => props.onClose()} onRequestSubmit={() => void submit()} primaryButtonDisabled={busy() || !props.user || !amount() || reason().length < 5}>
      <p class="admin-modal-intro">Current balance: <strong>${((props.user?.credit.balance_micros || 0) / 1_000_000).toFixed(2)}</strong>. Reductions cannot make the balance negative.</p>
      <div class="admin-form-stack">
        <Select id="credit-direction" labelText="Adjustment" value={direction()} options={directionOptions} onChange={(event) => setDirection(event.currentTarget.value)} />
        <TextInput id="credit-amount" type="number" min="0.01" step="0.01" labelText="Amount (USD)" value={amount()} onInput={(event) => setAmount(event.currentTarget.value)} />
        <TextArea id="credit-reason" labelText="Reason (stored in audit history)" value={reason()} onInput={(event) => setReason(event.currentTarget.value)} />
      </div>
      <ErrorNotice error={error()} />
    </Modal>
  );
}

export function StatusModal(props: BaseProps & { user: AdminUser | null }) {
  const nextStatus = () => (props.user?.status === 'suspended' ? 'active' : 'suspended');
  const [reason, setReason] = createSignal('');
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  const submit = async () => {
    const user = props.user;
    if (!user) return;
    const status = nextStatus();
    setBusy(true); setError(null);
    try {
      const result = await authRequest<{ emailSent: boolean }>('/admin/users/status', { userId: user.id, status, reason: reason() });
      props.onComplete(`${status === 'suspended' ? 'Customer suspended and sessions revoked.' : 'Customer reactivated.'}${result.emailSent ? ' The customer gets an email within a minute.' : ' Email notification failed.'}`);
      setReason('');
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Unable to change account status.'); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={props.open} danger={nextStatus() === 'suspended'} modalHeading={nextStatus() === 'suspended' ? 'Suspend customer' : 'Reactivate customer'} primaryButtonText={busy() ? 'Applying…' : nextStatus() === 'suspended' ? 'Suspend account' : 'Reactivate account'} secondaryButtonText="Cancel" onRequestClose={() => props.onClose()} onRequestSubmit={() => void submit()} primaryButtonDisabled={busy() || !props.user || reason().length < 5}>
      <p class="admin-modal-intro">{nextStatus() === 'suspended' ? 'The sessions are closed and the hosting stops; nothing is deleted. VPS keep running until you stop them in LXC servers. The customer gets an email from abuse@kmerhosting.com and can write to support within 48 hours.' : 'The customer can sign in again, gets an email, and the fraud protection leaves the account alone.'}</p>
      <TextArea id="status-reason" labelText="Reason (the customer does not see it)" value={reason()} onInput={(event) => setReason(event.currentTarget.value)} />
      <ErrorNotice error={error()} />
    </Modal>
  );
}

export function ReminderModal(props: BaseProps & { user: AdminUser | null; defaults?: { serviceName?: string; renewalDate?: string; renewalPrice?: string } }) {
  const [subject, setSubject] = createSignal('Renewal reminder for {{service_name}}');
  const [message, setMessage] = createSignal('Hello {{customer_name}},\n\nYour {{service_name}} renewal is due on {{renewal_date}}. Amount: {{renewal_price}}.\n\nPlease review your service before the due date.');
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  const submit = async () => {
    const user = props.user;
    if (!user) return;
    setBusy(true); setError(null);
    try {
      await authRequest('/admin/reminders/send', { userId: user.id, subject: subject(), message: message(), variables: { service_name: props.defaults?.serviceName || 'KmerHosting service', renewal_date: props.defaults?.renewalDate || 'the scheduled date', renewal_price: props.defaults?.renewalPrice || 'shown in your portal' } });
      props.onComplete('Reminder recorded, shown in the user dash and sent by email.');
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Unable to send the reminder.'); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={props.open} modalHeading="Send renewal reminder" primaryButtonText={busy() ? 'Sending…' : 'Send reminder'} secondaryButtonText="Cancel" onRequestClose={() => props.onClose()} onRequestSubmit={() => void submit()} primaryButtonDisabled={busy() || !props.user || subject().length < 3 || message().length < 10}>
      <p class="admin-modal-intro">Available variables: <code>{'{{customer_name}}'}</code>, <code>{'{{customer_email}}'}</code>, <code>{'{{service_name}}'}</code>, <code>{'{{renewal_date}}'}</code>, <code>{'{{renewal_price}}'}</code>.</p>
      <div class="admin-form-stack">
        <TextInput id="reminder-subject" labelText="Subject template" value={subject()} onInput={(event) => setSubject(event.currentTarget.value)} />
        <TextArea id="reminder-message" rows={9} labelText="Message template" value={message()} onInput={(event) => setMessage(event.currentTarget.value)} />
      </div>
      <ErrorNotice error={error()} />
    </Modal>
  );
}
