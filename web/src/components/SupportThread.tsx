import { createEffect, createSignal, For, on, Show } from 'solid-js';
import {
  Button,
  ComposedModal,
  Download,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Select,
  TextArea,
  ThumbsDownFilled,
  ThumbsUpFilled,
} from '@/carbon';
import { authRequest } from '@/lib/api';
import { Refresh } from './Refresh';
import { State } from './StatusDot';
import { LinesSkeleton } from './Skeletons';

export const supportStatuses = [
  ['open', 'Open'],
  ['answered', 'Answered'],
  ['customer_reply', 'Customer reply'],
  ['in_progress', 'In progress'],
  ['on_hold', 'On hold'],
  ['closed', 'Closed'],
] as const;

const statusOptions = supportStatuses.map(([value, text]) => ({ value, text }));

export function supportStatusLabel(status: string) {
  return supportStatuses.find(([value]) => value === status)?.[1] || status;
}

/** The customer's rating of a request: a filled thumb, the comment on hover and below. */
export function SupportRatingMark(props: { rating: 'up' | 'down'; comment?: string | null; showComment?: boolean }) {
  const label = () => (props.rating === 'up' ? 'Rated helpful' : 'Rated not helpful');
  return (
    <span class={`admin-support-rating admin-support-rating--${props.rating}`} title={props.comment ? `${label()}: ${props.comment}` : label()}>
      <Show when={props.rating === 'up'} fallback={<ThumbsDownFilled size={16} />}><ThumbsUpFilled size={16} /></Show>
      <span>{label()}</span>
      <Show when={props.showComment && props.comment}><q>{props.comment}</q></Show>
    </span>
  );
}

export function supportStatusTag(status: string) {
  if (status === 'open' || status === 'customer_reply') return 'red' as const;
  if (status === 'answered') return 'green' as const;
  if (status === 'in_progress') return 'blue' as const;
  if (status === 'on_hold') return 'warm-gray' as const;
  return 'gray' as const;
}

/** The priority the customer gave. A request sent before the choice existed counts as medium. */
export function supportPriority(priority?: string | null) {
  if (priority === 'high') return { type: 'red', label: 'High' } as const;
  if (priority === 'low') return { type: 'gray', label: 'Low' } as const;
  return { type: 'warm-gray', label: 'Medium' } as const;
}

type ThreadMessage = {
  id: string;
  author: 'customer' | 'staff';
  authorName: string | null;
  body: string;
  createdAt: string;
  attachments: Array<{ id: string; name: string }>;
};
type Thread = {
  ticket: { id: string; reference: string; department: string; subject: string; status: string; priority?: string | null; createdAt: string; rating?: 'up' | 'down' | null; ratingComment?: string | null };
  messages: ThreadMessage[];
};

const when = (value: string) => new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

/** Read a customer request, reply to it and set its status. */
export function SupportThreadModal(props: {
  ticketId: string | null;
  customer: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [thread, setThread] = createSignal<Thread | null>(null);
  const [reply, setReply] = createSignal('');
  const [replyStatus, setReplyStatus] = createSignal('answered');
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const load = (ticketId: string) => authRequest<Thread>('/admin/support/view', { ticketId })
    .then((response) => { if (props.ticketId === ticketId) setThread(response); })
    .catch((cause) => { if (props.ticketId === ticketId) setError(cause instanceof Error ? cause.message : 'Unable to load this request.'); });
  createEffect(on(() => props.ticketId, (ticketId) => { if (ticketId) void load(ticketId); }));

  const close = () => {
    setThread(null);
    setReply('');
    setReplyStatus('answered');
    setError(null);
    props.onClose();
  };

  const run = async (path: string, body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      setThread(await authRequest<Thread>(path, body));
      props.onChanged();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The action failed.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const sendReply = async () => {
    if (!props.ticketId || !reply().trim()) return;
    if (await run('/admin/support/reply', { ticketId: props.ticketId, message: reply(), status: replyStatus() })) setReply('');
  };

  const openAttachment = async (attachmentId: string) => {
    try {
      const response = await authRequest<{ url: string }>('/admin/support/attachment', { attachmentId });
      window.open(response.url, '_blank', 'noopener,noreferrer');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to open the attachment.');
    }
  };

  return (
    <ComposedModal open={Boolean(props.ticketId)} onClose={close} size="lg" passive={false}>
      <ModalHeader title={thread()?.ticket.subject || 'Loading…'} />
      <ModalBody class="admin-support-thread">
        <Show when={error()}>
          <InlineNotification kind="error" lowContrast title="Support" subtitle={error()} onClose={() => setError(null)} />
        </Show>
        <Show when={thread()} fallback={<LinesSkeleton lines={6} label="Loading the conversation" />}>
          {(current) => (
            <>
              <p class="table-secondary">{current().ticket.reference} · {current().ticket.department} · {props.customer}</p>
              <div class="admin-support-thread__status">
                <State type={supportStatusTag(current().ticket.status)}>{supportStatusLabel(current().ticket.status)}</State>
                <State type={supportPriority(current().ticket.priority).type}>{`${supportPriority(current().ticket.priority).label} priority`}</State>
                <Refresh part="/admin/support/view" label="this conversation" onRefresh={() => props.ticketId && load(props.ticketId)} />
                <Select
                  id="admin-support-status"
                  size="sm"
                  labelText="Status"
                  hideLabel
                  value={current().ticket.status}
                  disabled={busy()}
                  options={statusOptions}
                  onChange={(event) => void run('/admin/support/status', { ticketId: props.ticketId, status: event.currentTarget.value })}
                />
                <Show when={current().ticket.rating}>
                  {(rating) => <SupportRatingMark rating={rating()} comment={current().ticket.ratingComment} showComment />}
                </Show>
              </div>
              <ol class="admin-support-thread__messages">
                <For each={current().messages}>
                  {(message) => (
                    <li class={`admin-support-message admin-support-message--${message.author}`}>
                      <p class="admin-support-message__meta">
                        <strong>{message.author === 'staff' ? message.authorName || 'KmerHosting support' : message.authorName || props.customer}</strong>
                        <span>{when(message.createdAt)}</span>
                      </p>
                      <p class="admin-support-message__body">{message.body}</p>
                      <For each={message.attachments}>
                        {(file) => <Button kind="ghost" size="sm" renderIcon={Download} onClick={() => void openAttachment(file.id)}>{file.name}</Button>}
                      </For>
                    </li>
                  )}
                </For>
              </ol>
              <TextArea id="admin-support-reply" labelText="Reply to the customer" helperText="The customer is notified by email and in the dashboard." rows={5} maxLength={10000} value={reply()} onInput={(event) => setReply(event.currentTarget.value)} />
              <Select id="admin-support-reply-status" labelText="Status after reply" value={replyStatus()} options={statusOptions} onChange={(event) => setReplyStatus(event.currentTarget.value)} />
            </>
          )}
        </Show>
      </ModalBody>
      <ModalFooter>
        <Button kind="secondary" onClick={close}>Close</Button>
        <Button disabled={busy() || !reply().trim() || !thread()} onClick={() => void sendReply()}>{busy() ? 'Sending…' : 'Send reply'}</Button>
      </ModalFooter>
    </ComposedModal>
  );
}
