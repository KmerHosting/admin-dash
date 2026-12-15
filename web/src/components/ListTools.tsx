import { Show } from 'solid-js';
import { Button, Download, InlineNotification } from '@/carbon';
import { downloadCsv } from '@/lib/csv';

/** Shown when a list was fetched with a row limit and the server holds more rows than were loaded. */
export function TruncationNotice(props: { loaded: number; total?: number | null; limit: number }) {
  const known = () => typeof props.total === 'number' && props.total > props.loaded;
  const shown = () => known() || (props.total == null && props.loaded >= props.limit);
  return (
    <Show when={shown()}>
      <InlineNotification
        kind="warning"
        lowContrast
        hideCloseButton
        role="status"
        title="List truncated"
        subtitle={known()
          ? `Showing the first ${props.loaded.toLocaleString('en-US')} of ${(props.total as number).toLocaleString('en-US')} records. Search and export only cover what is loaded.`
          : `Showing the first ${props.loaded.toLocaleString('en-US')} records; more may exist. Search and export only cover what is loaded.`}
      />
    </Show>
  );
}

export function ExportCsvButton(props: { filename: string; headers: string[]; rows: () => unknown[][]; disabled?: boolean }) {
  return <Button size="sm" kind="ghost" renderIcon={Download} disabled={props.disabled} onClick={() => downloadCsv(props.filename, props.headers, props.rows())}>Export CSV</Button>;
}
