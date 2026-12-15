import { Show } from 'solid-js';
import { Close } from './icons';
import { uid } from './util';

/** Carbon `FileUploaderDropContainer`: a drop zone that also opens the file picker. */
export function FileUploaderDropContainer(props: { labelText: string; accept?: string[]; multiple?: boolean; disabled?: boolean; onAddFiles: (files: File[]) => void }) {
  const id = uid('id');
  let input: HTMLInputElement | undefined;
  let zone: HTMLButtonElement | undefined;
  const accepted = (file: File) => {
    if (!props.accept?.length) return true;
    const name = file.name.toLowerCase();
    return props.accept.some((rule) => (rule.startsWith('.') ? name.endsWith(rule.toLowerCase()) : rule.endsWith('/*') ? file.type.startsWith(rule.slice(0, -1)) : file.type === rule));
  };
  const add = (files: FileList | null | undefined) => {
    const list = [...(files ?? [])].filter(accepted);
    if (list.length) props.onAddFiles(props.multiple ? list : list.slice(0, 1));
  };
  return (
    <div class="cds--file">
      <button
        ref={zone}
        type="button"
        class="cds--file__drop-container cds--file-browse-btn"
        disabled={props.disabled}
        onClick={() => input?.click()}
        onDragOver={(event) => { event.preventDefault(); zone?.classList.add('cds--file__drop-container--drag-over'); }}
        onDragLeave={() => zone?.classList.remove('cds--file__drop-container--drag-over')}
        onDrop={(event) => { event.preventDefault(); zone?.classList.remove('cds--file__drop-container--drag-over'); if (!props.disabled) add(event.dataTransfer?.files); }}
      >
        {props.labelText}
      </button>
      <label for={id} class="cds--visually-hidden">{props.labelText}</label>
      <input
        ref={input}
        type="file"
        id={id}
        class="cds--file-input"
        tabIndex={-1}
        accept={props.accept?.join(',')}
        multiple={props.multiple}
        disabled={props.disabled}
        onChange={(event) => { add(event.currentTarget.files); event.currentTarget.value = ''; }}
      />
    </div>
  );
}

/** Carbon `FileUploaderItem` (status `edit`: with a remove button). */
export function FileUploaderItem(props: { name: string; status?: 'edit' | 'complete' | 'uploading'; onDelete?: () => void }) {
  return (
    <span class="cds--file__selected-file">
      <p title={props.name} class="cds--file-filename">{props.name}</p>
      <div class="cds--file-container-item">
        <span class="cds--file__state-container">
          <Show when={(props.status ?? 'uploading') === 'edit'}>
            <button aria-label={`Delete file - ${props.name}`} class="cds--file-close" type="button" tabIndex={0} onClick={() => props.onDelete?.()}>
              <Close />
            </button>
          </Show>
        </span>
      </div>
    </span>
  );
}
