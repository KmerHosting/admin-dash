import { createSignal, For, Show } from 'solid-js';
import { Accordion, AccordionItem, Button, InlineNotification, Layer, Modal, TabPanel, Tabs, Tag, TextArea } from '@/carbon';
import { serviceAdminRequest } from '@/lib/api';
import type { AccountAnalysis } from '@/lib/admin-types';
import { formatDate, statusTag } from '@/lib/format';
import { useCanWrite } from '@/lib/permissions';
import { useConfirm } from './ConfirmDialog';
import { FloatingToast } from './FloatingToast';
import { CarbonBarChart, CarbonDonutChart, CarbonLineChart } from './CarbonDataVisualization';
import { ResellerPasswordModal } from './UserModals';
import { CardsSkeleton } from './Skeletons';
import { Refresh } from './Refresh';
import { State } from './StatusDot';

type Service = AccountAnalysis['services'][number];

export function readableLabel(value: string) {
  return value.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replaceAll('_', ' ').replace(/^./, (character) => character.toUpperCase());
}

export function readableValue(value: unknown) {
  if (value === null || value === undefined || value === '') return 'Not set';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.length ? value.map(String).join(', ') : 'None';
  if (typeof value === 'number') return value.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return String(value);
}

function dollars(value: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
}

export function centralServiceId(id: string) {
  for (const prefix of ['service:', 'legacy:']) {
    if (id.startsWith(prefix)) return id.slice(prefix.length);
  }
  return id;
}

function detailValue(service: Service, key: string) {
  return service.details?.[key];
}

export function isFreeHostingService(service: Service, serviceType: string) {
  if (serviceType !== 'shared_hosting') return false;
  const identifiers = [
    service.name,
    service.plan,
    service.product,
    detailValue(service, 'planId'),
    detailValue(service, 'plan_id'),
    detailValue(service, 'planSlug'),
    detailValue(service, 'plan_slug'),
  ].map((value) => String(value || '').toLowerCase());
  return identifiers.some((value) => value.includes('free hosting') || value.includes('free-hosting') || value === 'free-cpanel' || value === 'free-da');
}

export function AdminAccountAnalysisView(props: { analysis: AccountAnalysis | null; loading: boolean; onRefresh: () => Promise<void> }) {
  const confirm = useConfirm();
  const canWrite = useCanWrite();
  const [suspendTarget, setSuspendTarget] = createSignal<Service | null>(null);
  const [suspendReason, setSuspendReason] = createSignal('');
  const [busyAction, setBusyAction] = createSignal<string | null>(null);
  const [actionNotice, setActionNotice] = createSignal<{ kind: 'success' | 'error'; title: string; subtitle: string } | null>(null);
  const [resellerPasswordService, setResellerPasswordService] = createSignal<Service | null>(null);

  const runAction = async (service: Service, action: string, path: '/auto-renew' | '/cancellation' | '/renew' | '/retry' | '/status', body: Record<string, unknown>, success: string) => {
    const key = `${service.id}:${action}`;
    setBusyAction(key);
    setActionNotice(null);
    try {
      await serviceAdminRequest(path, { serviceId: centralServiceId(service.id), ...body });
      await props.onRefresh();
      setActionNotice({ kind: 'success', title: 'Service updated', subtitle: success });
    } catch (reason) {
      setActionNotice({ kind: 'error', title: 'Service action failed', subtitle: reason instanceof Error ? reason.message : 'Unable to complete the service action.' });
    } finally {
      setBusyAction(null);
    }
  };

  const submitStatus = async () => {
    const service = suspendTarget();
    if (!service) return;
    const suspended = service.status.toLowerCase() === 'suspended';
    const reason = suspendReason().trim();
    setSuspendTarget(null);
    setSuspendReason('');
    await runAction(service, 'status', '/status', { action: suspended ? 'unsuspend' : 'suspend', reason }, `${service.name} ${suspended ? 'unsuspended' : 'suspended'}.`);
  };

  const renew = async (service: Service) => {
    const confirmed = await confirm({
      title: `Renew ${service.name} now?`,
      body: <p>This renews the service immediately on behalf of the customer.</p>,
      warning: "This can charge the customer's central KmerHosting credit.",
      acknowledge: 'I confirm the customer asked for this renewal or it is otherwise authorised.',
      confirmLabel: 'Renew now',
    });
    if (confirmed) void runAction(service, 'renew', '/renew', { idempotencyKey: `admin-ui:${centralServiceId(service.id)}:${Date.now()}` }, `${service.name} renewal accepted.`);
  };

  const ServiceItem = (itemProps: { service: Service }) => {
    const service = () => itemProps.service;
    const serviceType = () => String(detailValue(service(), 'serviceType') || '');
    const sourceSystem = () => String(detailValue(service(), 'sourceSystem') || '');
    const billingHold = () => service().billingHold ?? Boolean(detailValue(service(), 'billingHold'));
    const cancellationScheduled = () => Boolean(detailValue(service(), 'cancellationScheduled'));
    const terminal = () => ['cancelled', 'expired', 'terminated', 'deleted'].includes(service().status.toLowerCase());
    const autoRenew = () => Boolean(service().autoRenew);
    const freeHosting = () => isFreeHostingService(service(), serviceType());
    const canCentralRenew = () => !freeHosting() && !billingHold() && !terminal() && !cancellationScheduled() && (
      ['shared_hosting', 'kvm_vps', 'email_hosting'].includes(serviceType())
      || (serviceType() === 'domain' && sourceSystem() === 'domain')
    );
    const canRetry = () => serviceType() === 'shared_hosting' && !terminal();
    const canSyncResellerPassword = () => serviceType() === 'shared_hosting'
      && String(detailValue(service(), 'serviceKind') || '').toLowerCase() === 'reseller'
      && String(detailValue(service(), 'controlPanel') || '').toLowerCase() === 'directadmin'
      && !terminal();
    const suspended = () => service().status.toLowerCase() === 'suspended';
    return (
      <AccordionItem title={`${service().name} - ${service().plan || 'Plan not specified'}`}>
        <div class="admin-analysis-service-meta">
          <State type={statusTag(service().status)}>{service().status}</State><span>{service().category}</span><span>{service().renewsAt ? `Renews ${formatDate(service().renewsAt)}` : 'No renewal date'}</span>
          <Show when={billingHold()}><State type="warm-gray">Billing hold</State></Show>
        </div>
        <Show when={canWrite()} fallback={<p class="admin-service-action-note">Read-only access: only administrators can change services.</p>}>
          <div class="admin-service-actions" aria-label={`Lifecycle controls for ${service().name}`}>
            <Button size="sm" kind="secondary" disabled={freeHosting() || billingHold() || terminal() || busyAction() !== null} onClick={() => void runAction(service(), 'auto-renew', '/auto-renew', { enabled: !autoRenew() }, `${autoRenew() ? 'Automatic renewal disabled' : 'Automatic renewal enabled'} for ${service().name}.`)}>{busyAction() === `${service().id}:auto-renew` ? 'Updating…' : autoRenew() ? 'Disable auto-renew' : 'Enable auto-renew'}</Button>
            <Button size="sm" kind={cancellationScheduled() ? 'secondary' : 'danger--tertiary'} disabled={freeHosting() || billingHold() || terminal() || busyAction() !== null} onClick={() => void runAction(service(), 'cancellation', '/cancellation', { cancel: !cancellationScheduled() }, `${cancellationScheduled() ? 'Scheduled cancellation revoked' : 'Cancellation scheduled at the end of the paid period'} for ${service().name}.`)}>{busyAction() === `${service().id}:cancellation` ? 'Updating…' : cancellationScheduled() ? 'Keep service' : 'Schedule cancellation'}</Button>
            <Button size="sm" disabled={!canCentralRenew() || busyAction() !== null} onClick={() => void renew(service())}>{busyAction() === `${service().id}:renew` ? 'Renewing…' : 'Renew now'}</Button>
            <Show when={canRetry()}>
              <Button size="sm" kind="ghost" disabled={busyAction() !== null} onClick={() => void runAction(service(), 'retry', '/retry', {}, `Provider lifecycle retry requested for ${service().name}.`)}>{busyAction() === `${service().id}:retry` ? 'Retrying…' : 'Retry provider job'}</Button>
            </Show>
            <Show when={canSyncResellerPassword()}>
              <Button size="sm" kind="tertiary" disabled={busyAction() !== null} onClick={() => setResellerPasswordService(service())}>Update DirectAdmin password</Button>
            </Show>
            <Show when={serviceType() === 'shared_hosting' && !terminal()}>
              <Button size="sm" kind={suspended() ? 'tertiary' : 'danger--tertiary'} disabled={busyAction() !== null} onClick={() => { setSuspendReason(''); setSuspendTarget(service()); }}>{busyAction() === `${service().id}:status` ? 'Updating…' : suspended() ? 'Unsuspend' : 'Suspend'}</Button>
            </Show>
          </div>
        </Show>
        <Show when={freeHosting()} fallback={
          <Show when={billingHold()} fallback={
            <Show when={serviceType() === 'lxc_vps'} fallback={
              <Show when={serviceType() === 'domain' && sourceSystem() !== 'domain'}>
                <p class="admin-service-action-note">This imported domain is registrar/support managed. Renewal stays manual until its registrar integration is connected.</p>
              </Show>
            }>
              <p class="admin-service-action-note">LXC manual renewal remains delegated to the LXC runtime so billing and server lifecycle stay atomic.</p>
            </Show>
          }>
            <p class="admin-service-action-note">Central billing actions are disabled while this service is under billing hold or manual support management.</p>
          </Show>
        }>
          <p class="admin-service-action-note">Free Hosting is free indefinitely; it never charges credit. Without control-panel activity: warning at 27 days, inactive at 30, deletion warning at 57, deletion at 60. <a href="https://kmerhosting.com/docs/services/free-hosting#inactivity-lifecycle" target="_blank" rel="noreferrer">Inactivity rules</a></p>
        </Show>
        <dl class="admin-analysis-details">
          <For each={Object.entries(service().details).filter(([, value]) => value !== null && value !== undefined && value !== '')}>
            {([key, value]) => <div><dt>{readableLabel(key)}</dt><dd>{readableValue(value)}</dd></div>}
          </For>
        </dl>
      </AccordionItem>
    );
  };

  return (
    <Show when={!props.loading} fallback={<CardsSkeleton count={2} label="Loading the services of this customer" />}>
      <Show when={props.analysis} fallback={<InlineNotification kind="info" lowContrast hideCloseButton title="Select a customer" subtitle="Choose a customer in the list below to see their services here." />}>
        {(analysis) => {
          const productServices = () => analysis().products.map((product) => ({ label: readableLabel(product.product), value: product.serviceCount }));
          return (
            <section class="admin-analysis" aria-label={`Account analysis for ${analysis().account.email}`}>
              <div class="admin-analysis-heading"><div><h2>{analysis().account.fullName || analysis().account.email}</h2><p>{analysis().account.email}</p></div><div class="admin-panel-tools"><State type={statusTag(analysis().account.status)}>{analysis().account.status}</State><Refresh part="/admin/users/analysis" label="the services of this customer" onRefresh={() => props.onRefresh()} /></div></div>
              <FloatingToast kind={actionNotice()?.kind ?? 'info'} title={actionNotice()?.title} subtitle={actionNotice()?.subtitle} onClose={() => setActionNotice(null)} />
              {/* Management first (the services and their controls); the account charts in the next tab. */}
              <Tabs label={`Account analysis for ${analysis().account.email}`} titles={[`Services (${analysis().services.length})`, 'Account charts']} class="hosting-manage__tabs" panelClass="hosting-manage__panel">
                <TabPanel>
                  <Layer withBackground class="admin-analysis-services">
                    <div class="admin-analysis-section-head"><div><h3>Service details</h3><p>Operational, resource and billing details, with the lifecycle controls of each service.</p></div><Tag type="cool-gray">{analysis().services.length}</Tag></div>
                    <Show when={analysis().services.length} fallback={<p class="admin-muted">No service is attached to this customer.</p>}>
                      <Accordion align="start">
                        <For each={analysis().services}>{(service) => <ServiceItem service={service} />}</For>
                      </Accordion>
                    </Show>
                  </Layer>
                </TabPanel>
                <TabPanel>
                  <div class="home-charts"><div class="home-charts__grid">
                    <CarbonBarChart title="Account balance" description="Available central credit compared with outstanding debt." items={[{ label: 'Available credit', value: analysis().account.creditUsd }, { label: 'Outstanding debt', value: analysis().account.outstandingDebtUsd }]} valueFormatter={dollars} />
                    <CarbonDonutChart title="Services by category" description={`${analysis().summary.activeServices} of ${analysis().summary.services} services are active.`} items={analysis().charts.servicesByCategory} centerLabel="Services" centerValue={analysis().summary.services} />
                    <CarbonDonutChart title="Services by status" description="Operational and billing states across the customer inventory." items={analysis().charts.servicesByStatus} centerLabel="Active" centerValue={analysis().summary.activeServices} />
                    <CarbonLineChart title="Paid receipts" description={`${dollars(analysis().summary.paidReceiptsUsd)} captured in the available billing history.`} items={analysis().charts.billingByMonth.map((item) => ({ label: item.label, value: item.valueUsd }))} valueFormatter={dollars} />
                    <CarbonLineChart title="Upcoming renewals" description={`${analysis().summary.renewalsWithin30Days} renewal${analysis().summary.renewalsWithin30Days === 1 ? '' : 's'} due within 30 days.`} items={analysis().charts.renewalsByMonth} />
                    <CarbonBarChart title="API calls by product" description={`${analysis().summary.apiCalls.toLocaleString()} central API calls recorded.`} items={analysis().charts.apiUsageByProduct.map((item) => ({ label: readableLabel(item.label), value: item.calls }))} />
                    <CarbonBarChart title="API cost by product" description={`${dollars(analysis().summary.apiCostUsd)} in billed API usage.`} items={analysis().charts.apiUsageByProduct.map((item) => ({ label: readableLabel(item.label), value: item.costUsd }))} valueFormatter={dollars} />
                    <CarbonDonutChart title="Connected products" description="Central product identities attached to this customer." items={productServices()} centerLabel="Products" centerValue={analysis().products.length} />
                  </div></div>
                </TabPanel>
              </Tabs>
            </section>
          );
        }}
      </Show>
      <Modal
        open={Boolean(suspendTarget())}
        size="sm"
        danger={suspendTarget()?.status.toLowerCase() !== 'suspended'}
        modalHeading={suspendTarget() ? `${suspendTarget()!.status.toLowerCase() === 'suspended' ? 'Unsuspend' : 'Suspend'} ${suspendTarget()!.name}?` : ''}
        primaryButtonText={suspendTarget()?.status.toLowerCase() === 'suspended' ? 'Unsuspend' : 'Suspend'}
        secondaryButtonText="Cancel"
        primaryButtonDisabled={suspendReason().trim().length < 5}
        onRequestClose={() => setSuspendTarget(null)}
        onRequestSubmit={() => void submitStatus()}
      >
        <p>This changes the service on the hosting server and is recorded in the audit log.</p>
        <TextArea id="service-status-reason" labelText="Reason (required, at least 5 characters)" rows={3} maxLength={500} value={suspendReason()} onInput={(event) => setSuspendReason(event.currentTarget.value)} />
      </Modal>
      <ResellerPasswordModal
        open={Boolean(resellerPasswordService())}
        service={resellerPasswordService()}
        onClose={() => setResellerPasswordService(null)}
        onComplete={(message) => {
          setResellerPasswordService(null);
          setActionNotice({ kind: 'success', title: 'DirectAdmin credential synchronized', subtitle: message });
          void props.onRefresh();
        }}
      />
    </Show>
  );
}
