import { createContext, createSignal, For, Show, splitProps, useContext, type JSX } from 'solid-js';
import { IconTooltip } from './Button';
import { Add, ChevronDown, Close, SearchIcon, Subtract, View, ViewOff } from './icons';
import { cx, uid } from './util';

type FieldSize = 'sm' | 'md' | 'lg';

type TextInputProps = Omit<JSX.InputHTMLAttributes<HTMLInputElement>, 'size' | 'class'> & {
  id: string;
  labelText: JSX.Element;
  hideLabel?: boolean;
  helperText?: JSX.Element;
  size?: FieldSize;
  class?: string;
  /** A 16px icon drawn inside the field, before the text (KmerHosting addition). */
  leadingIcon?: JSX.Element;
};

/** Carbon `TextInput`. Listen with the native `onInput`. */
export function TextInput(props: TextInputProps) {
  const [local, rest] = splitProps(props, ['id', 'labelText', 'hideLabel', 'helperText', 'size', 'class', 'type', 'readOnly', 'disabled', 'leadingIcon']);
  const helperId = () => (local.helperText ? `${local.id}-helper-text` : undefined);
  return (
    <div class={cx('cds--form-item cds--text-input-wrapper', local.readOnly && 'cds--text-input-wrapper--readonly', local.leadingIcon ? 'kh-field--icon' : undefined, local.class)}>
      <div class="cds--text-input__label-wrapper">
        <label for={local.id} class={cx('cds--label', local.hideLabel && 'cds--visually-hidden', local.disabled && 'cds--label--disabled')}>{local.labelText}</label>
      </div>
      <div class="cds--text-input__field-outer-wrapper">
        <div class="cds--text-input__field-wrapper">
          <Show when={local.leadingIcon}>
            <span class="kh-field-icon" aria-hidden="true">{local.leadingIcon}</span>
          </Show>
          <input
            id={local.id}
            type={local.type ?? 'text'}
            class={cx('cds--text-input', local.size && `cds--text-input--${local.size} cds--layout--size-${local.size}`)}
            aria-describedby={helperId()}
            readOnly={local.readOnly}
            disabled={local.disabled}
            {...rest}
          />
          <span class="cds--text-input__counter-alert" role="alert" aria-live="assertive" aria-atomic="true" />
        </div>
        <Show when={local.helperText}>
          <div id={helperId()} class={cx('cds--form__helper-text', local.disabled && 'cds--form__helper-text--disabled')}>{local.helperText}</div>
        </Show>
      </div>
    </div>
  );
}

/** Carbon `PasswordInput`: a text input with a show/hide toggle. */
export function PasswordInput(props: Omit<TextInputProps, 'type'>) {
  const [local, rest] = splitProps(props, ['id', 'labelText', 'hideLabel', 'helperText', 'size', 'class', 'disabled', 'leadingIcon']);
  const [visible, setVisible] = createSignal(false);
  const helperId = () => (local.helperText ? `${local.id}-helper-text` : undefined);
  return (
    <div class={cx('cds--form-item cds--text-input-wrapper cds--password-input-wrapper', local.leadingIcon ? 'kh-field--icon' : undefined, local.class)}>
      <label for={local.id} class={cx('cds--label', local.hideLabel && 'cds--visually-hidden', local.disabled && 'cds--label--disabled')}>{local.labelText}</label>
      <div class="cds--text-input__field-outer-wrapper">
        <div class={cx('cds--text-input__field-wrapper', local.size && `cds--layout--size-${local.size}`)}>
          <Show when={local.leadingIcon}>
            <span class="kh-field-icon" aria-hidden="true">{local.leadingIcon}</span>
          </Show>
          <input
            id={local.id}
            type={visible() ? 'text' : 'password'}
            class={cx('cds--text-input cds--password-input', local.size && `cds--text-input--${local.size}`)}
            aria-describedby={helperId()}
            data-toggle-password-visibility={visible() ? 'false' : 'true'}
            disabled={local.disabled}
            {...rest}
          />
          <IconTooltip label={visible() ? 'Hide password' : 'Show password'} align="bottom-end" class="cds--toggle-password-tooltip">
            {(tooltipId) => (
              <button
                type="button"
                class="cds--text-input--password__visibility__toggle cds--btn cds--tooltip__trigger cds--tooltip--a11y cds--tooltip--bottom cds--tooltip--align-end"
                aria-labelledby={tooltipId}
                disabled={local.disabled}
                onClick={() => setVisible(!visible())}
              >
                {visible() ? <ViewOff class="cds--icon-visibility-off" /> : <View class="cds--icon-visibility-on" />}
              </button>
            )}
          </IconTooltip>
        </div>
        <Show when={local.helperText}>
          <div id={helperId()} class="cds--form__helper-text">{local.helperText}</div>
        </Show>
      </div>
    </div>
  );
}

type TextAreaProps = Omit<JSX.TextareaHTMLAttributes<HTMLTextAreaElement>, 'class' | 'value'> & {
  id: string;
  labelText: JSX.Element;
  hideLabel?: boolean;
  helperText?: JSX.Element;
  value?: string;
  /** With `enableCounter`: the character limit, shown as "n/max". */
  maxCount?: number;
  enableCounter?: boolean;
  class?: string;
};

/** Carbon `TextArea`. Listen with the native `onInput`. */
export function TextArea(props: TextAreaProps) {
  const [local, rest] = splitProps(props, ['id', 'labelText', 'hideLabel', 'helperText', 'maxCount', 'enableCounter', 'class', 'disabled', 'value', 'rows']);
  const helperId = uid('text-area-helper-text-id');
  const counter = () => Boolean(local.enableCounter && local.maxCount);
  const describedBy = () => [local.helperText ? helperId : '', counter() ? `${local.id}-counter-desc` : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div class={cx('cds--form-item', local.class)}>
      <div class="cds--text-area__label-wrapper">
        <label for={local.id} class={cx('cds--label', local.hideLabel && 'cds--visually-hidden', local.disabled && 'cds--label--disabled')}>{local.labelText}</label>
        <Show when={counter()}>
          <div class={cx('cds--label', local.disabled && 'cds--label--disabled', 'cds--text-area__label-counter')} aria-hidden="true">{`${(local.value ?? '').length}/${local.maxCount}`}</div>
        </Show>
      </div>
      <Show when={counter()}>
        <span id={`${local.id}-counter-desc`} class="cds--visually-hidden">{`Character limit ${local.maxCount}`}</span>
      </Show>
      <div class="cds--text-area__wrapper">
        <textarea
          id={local.id}
          maxLength={counter() ? local.maxCount : undefined}
          class="cds--text-area"
          aria-invalid="false"
          aria-describedby={describedBy()}
          disabled={local.disabled}
          rows={local.rows ?? 4}
          value={local.value ?? ''}
          {...rest}
        />
        <span class="cds--text-area__counter-alert" role="alert" aria-live="assertive" aria-atomic="true" />
      </div>
      <Show when={local.helperText}>
        <div id={helperId} class={cx('cds--form__helper-text', local.disabled && 'cds--form__helper-text--disabled')}>{local.helperText}</div>
      </Show>
    </div>
  );
}

export type SelectOption = { value: string; text: string; disabled?: boolean };

type SelectProps = Omit<JSX.SelectHTMLAttributes<HTMLSelectElement>, 'size' | 'class' | 'children' | 'value'> & {
  id: string;
  labelText: JSX.Element;
  hideLabel?: boolean;
  helperText?: JSX.Element;
  size?: FieldSize;
  value?: string;
  options: SelectOption[];
  class?: string;
};

/** Carbon `Select` with its `SelectItem`s given as `options`. Listen with the native `onChange`. */
export function Select(props: SelectProps) {
  const [local, rest] = splitProps(props, ['id', 'labelText', 'hideLabel', 'helperText', 'size', 'value', 'options', 'class', 'disabled']);
  const helperId = () => (local.helperText ? `${local.id}-helper-text` : undefined);
  const selectedText = () => local.options.find((option) => option.value === local.value)?.text;
  return (
    <div class={cx('cds--form-item', local.class)}>
      <div class={cx('cds--select', local.size && `cds--select--${local.size} cds--layout--size-${local.size}`, local.disabled && 'cds--select--disabled')}>
        <label for={local.id} class={cx('cds--label', local.hideLabel && 'cds--visually-hidden', local.disabled && 'cds--label--disabled')}>{local.labelText}</label>
        <div class="cds--select-input__wrapper">
          <select aria-describedby={helperId()} id={local.id} class="cds--select-input" title={selectedText()} disabled={local.disabled} {...rest}>
            <For each={local.options}>
              {(option) => <option class="cds--select-option" value={option.value} disabled={option.disabled} selected={option.value === local.value}>{option.text}</option>}
            </For>
          </select>
          <ChevronDown class="cds--select__arrow" />
        </div>
        <Show when={local.helperText}>
          <div id={helperId()} class="cds--form__helper-text">{local.helperText}</div>
        </Show>
      </div>
    </div>
  );
}

type NumberInputProps = {
  id: string;
  label: JSX.Element;
  hideLabel?: boolean;
  value: number | string;
  min?: number;
  max?: number;
  step?: number;
  size?: FieldSize;
  readOnly?: boolean;
  disabled?: boolean;
  class?: string;
  /** The new value, as typed (a string) or after a step button (a number). */
  onValue: (value: number | string) => void;
};

/** Carbon `NumberInput`, with its decrement and increment buttons. */
export function NumberInput(props: NumberInputProps) {
  const step = () => props.step ?? 1;
  const clamp = (value: number) => Math.min(props.max ?? Infinity, Math.max(props.min ?? -Infinity, value));
  // Round to the step's precision so 0.1 + 0.2 shows as 0.3 (as Carbon does).
  const precision = () => (String(step()).split('.')[1] ?? '').length;
  const bump = (direction: 1 | -1) => {
    if (props.readOnly || props.disabled) return;
    const current = Number(props.value) || 0;
    props.onValue(Number(clamp(current + direction * step()).toFixed(precision())));
  };
  const blocked = () => Boolean(props.readOnly || props.disabled);
  return (
    <div class={cx('cds--form-item', props.class)}>
      <div class={cx('cds--number cds--number--helpertext', props.readOnly && 'cds--number--readonly', props.hideLabel && 'cds--number--nolabel', `cds--number--${props.size ?? 'md'}`)}>
        <label for={props.id} class={cx('cds--label', props.hideLabel && 'cds--visually-hidden', props.disabled && 'cds--label--disabled')}>{props.label}</label>
        <div class="cds--number__input-wrapper">
          <input
            aria-invalid="false"
            aria-readonly={props.readOnly ? 'true' : undefined}
            id={props.id}
            max={props.max}
            min={props.min}
            pattern="[0-9]*"
            inputMode="decimal"
            readOnly={props.readOnly}
            disabled={props.disabled}
            step={props.step}
            type="number"
            value={props.value}
            onInput={(event) => props.onValue(event.currentTarget.value)}
          />
          <div class="cds--number__controls">
            <button aria-label="Decrement number" class="cds--number__control-btn down-icon" disabled={blocked()} tabIndex={-1} title="Decrement number" type="button" onClick={() => bump(-1)}>
              <Subtract class="down-icon" />
            </button>
            <div class="cds--number__rule-divider" />
            <button aria-label="Increment number" class="cds--number__control-btn up-icon" disabled={blocked()} tabIndex={-1} title="Increment number" type="button" onClick={() => bump(1)}>
              <Add class="up-icon" />
            </button>
            <div class="cds--number__rule-divider" />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Carbon `Checkbox`. */
export function Checkbox(props: { id: string; labelText: JSX.Element; checked: boolean; disabled?: boolean; class?: string; onChange: (checked: boolean) => void }) {
  return (
    <div class={cx('cds--form-item cds--checkbox-wrapper', props.class)}>
      <input type="checkbox" class="cds--checkbox" id={props.id} checked={props.checked} disabled={props.disabled} onChange={(event) => props.onChange(event.currentTarget.checked)} />
      <label for={props.id} class="cds--checkbox-label" title="">
        <div class="cds--checkbox-label-text">{props.labelText}</div>
      </label>
      <div class="cds--checkbox__validation-msg" />
    </div>
  );
}

/** Carbon `Toggle` (a switch button). */
export function Toggle(props: {
  id: string;
  labelText: JSX.Element;
  hideLabel?: boolean;
  labelA?: string;
  labelB?: string;
  toggled: boolean;
  size?: 'sm' | 'md';
  readOnly?: boolean;
  disabled?: boolean;
  onToggle: (checked: boolean) => void;
}) {
  const labelId = () => `${props.id}_label`;
  const text = () => (props.hideLabel ? props.labelText : props.toggled ? (props.labelB ?? 'On') : (props.labelA ?? 'Off'));
  return (
    <div class={cx('cds--toggle', props.readOnly && 'cds--toggle--readonly', props.disabled && 'cds--toggle--disabled')}>
      <button
        id={props.id}
        class="cds--toggle__button"
        role="switch"
        type="button"
        aria-checked={props.toggled ? 'true' : 'false'}
        aria-labelledby={labelId()}
        aria-readonly={props.readOnly ? 'true' : undefined}
        disabled={props.disabled}
        onClick={() => { if (!props.readOnly) props.onToggle(!props.toggled); }}
      />
      <label id={labelId()} for={props.id} class="cds--toggle__label">
        <span class={cx('cds--toggle__label-text', props.hideLabel && 'cds--visually-hidden')}>{props.labelText}</span>
        <div class={cx('cds--toggle__appearance', props.size === 'sm' && 'cds--toggle__appearance--sm')}>
          <div class={cx('cds--toggle__switch', props.toggled && 'cds--toggle__switch--checked')}>
            <Show when={props.size === 'sm' && props.toggled}>
              <svg aria-hidden="true" {...({ focusable: 'false' } as JSX.SvgSVGAttributes<SVGSVGElement>)} class="cds--toggle__check" width="6px" height="5px" viewBox="0 0 6 5"><path d="M2.2 2.7L5 0 6 1 2.2 5 0 2.7 1 1.5z" /></svg>
            </Show>
          </div>
          <span class="cds--toggle__text" aria-hidden="true">{text()}</span>
        </div>
      </label>
    </div>
  );
}

const RadioGroupContext = createContext<{ name: string; selected: () => string | undefined; select: (value: string) => void }>();

/** Carbon `RadioButtonGroup`: holds `RadioButton`s. */
export function RadioButtonGroup(props: { name: string; legendText: JSX.Element; valueSelected?: string; class?: string; onChange: (value: string) => void; children: JSX.Element }) {
  return (
    <RadioGroupContext.Provider value={{ name: props.name, selected: () => props.valueSelected, select: (value) => props.onChange(value) }}>
      <div class={cx('cds--form-item', props.class)}>
        <fieldset class="cds--radio-button-group cds--radio-button-group--label-right">
          <legend class="cds--label">{props.legendText}</legend>
          {props.children}
        </fieldset>
        <div class="cds--radio-button__validation-msg" />
      </div>
    </RadioGroupContext.Provider>
  );
}

/** Carbon `RadioButton`, inside a `RadioButtonGroup`. */
export function RadioButton(props: { id: string; value: string; labelText: JSX.Element; disabled?: boolean }) {
  const group = useContext(RadioGroupContext);
  return (
    <div class="cds--radio-button-wrapper">
      <input
        type="radio"
        class="cds--radio-button"
        id={props.id}
        name={group?.name}
        value={props.value}
        checked={group?.selected() === props.value}
        disabled={props.disabled}
        onChange={() => group?.select(props.value)}
      />
      <label for={props.id} class="cds--radio-button__label">
        <span class="cds--radio-button__appearance" />
        <span class="cds--radio-button__label-text">{props.labelText}</span>
      </label>
    </div>
  );
}

/** Carbon `Search`: a search field with a clear button. */
export function Search(props: {
  labelText: string;
  placeholder?: string;
  value: string;
  size?: FieldSize;
  id?: string;
  class?: string;
  autofocus?: boolean;
  ref?: (input: HTMLInputElement) => void;
  onValue: (value: string) => void;
  onKeyDown?: (event: KeyboardEvent & { currentTarget: HTMLInputElement }) => void;
  /** Extra attributes for the input (role, aria-*, data-modal-primary-focus). */
  input?: JSX.InputHTMLAttributes<HTMLInputElement> & Record<`data-${string}`, string | boolean>;
}) {
  const id = props.id ?? uid('search-input');
  let input: HTMLInputElement | undefined;
  return (
    <div role="search" aria-labelledby={`${id}-search`} class={cx('cds--search', props.size && `cds--search--${props.size} cds--layout--size-${props.size}`, props.class)}>
      <div class="cds--search-magnifier" tabIndex={-1} onClick={() => input?.focus()}>
        <SearchIcon class="cds--search-magnifier-icon" />
      </div>
      <label id={`${id}-search`} for={id} class="cds--label">{props.labelText}</label>
      <input
        ref={(element) => { input = element; props.ref?.(element); }}
        autocomplete="off"
        class="cds--search-input"
        id={id}
        placeholder={props.placeholder}
        type="search"
        value={props.value}
        autofocus={props.autofocus}
        {...props.input}
        onInput={(event) => props.onValue(event.currentTarget.value)}
        onKeyDown={(event) => {
          // As in Carbon: the caller's handler first, then Escape clears the field.
          props.onKeyDown?.(event);
          if (event.key === 'Escape' && event.currentTarget.value) props.onValue('');
        }}
      />
      <button
        aria-label="Clear search input"
        class={cx('cds--search-close', !props.value && 'cds--search-close--hidden')}
        title="Clear search input"
        type="button"
        onClick={() => { props.onValue(''); input?.focus(); }}
      >
        <Close />
      </button>
    </div>
  );
}
