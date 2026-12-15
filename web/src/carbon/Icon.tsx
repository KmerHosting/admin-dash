import { splitProps, type JSX } from 'solid-js';

/** The shape of a Carbon icon module (`@carbon/icons/es/<name>/<size>.js`). */
export type CarbonIconNode = { elem: string; attrs: Record<string, string | number>; content?: CarbonIconNode[] };
export type CarbonIconDescriptor = CarbonIconNode & { name: string; size: number };

const escape = (value: string | number) => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

function markup(nodes: CarbonIconNode[] | undefined): string {
  return (nodes ?? [])
    .map((node) => `<${node.elem}${Object.entries(node.attrs).map(([key, value]) => ` ${key}="${escape(value)}"`).join('')}>${markup(node.content)}</${node.elem}>`)
    .join('');
}

// `focusable` is an SVG attribute Solid's types do not list (Carbon sets it for old Edge and IE).
const FOCUSABLE = { focusable: 'false' } as JSX.SvgSVGAttributes<SVGSVGElement>;

export type IconProps = Omit<JSX.SvgSVGAttributes<SVGSVGElement>, 'children'> & { icon: CarbonIconDescriptor; size?: number; class?: string };

/**
 * Renders a Carbon icon descriptor as Carbon's React icons do: `focusable="false"`,
 * `preserveAspectRatio="xMidYMid meet"`, and `aria-hidden` unless it carries a label.
 */
export function Icon(props: IconProps) {
  const [local, rest] = splitProps(props, ['icon', 'size', 'class']);
  const size = () => local.size ?? local.icon.size;
  const labelled = () => Boolean(rest['aria-label'] || rest['aria-labelledby']);
  return (
    <svg
      {...FOCUSABLE}
      preserveAspectRatio="xMidYMid meet"
      fill="currentColor"
      width={size()}
      height={size()}
      viewBox={String(local.icon.attrs.viewBox)}
      aria-hidden={labelled() ? undefined : 'true'}
      role={labelled() ? 'img' : undefined}
      xmlns="http://www.w3.org/2000/svg"
      class={local.class}
      {...rest}
      innerHTML={markup(local.icon.content)}
    />
  );
}

/** A component that draws one icon: what Carbon's `renderIcon` props take. */
export type IconComponent = (props: { size?: number; class?: string }) => JSX.Element;

/** Makes an icon component from descriptors of the sizes it is drawn at (16 is the default). */
export function icon(byDefault: CarbonIconDescriptor, bySize: Partial<Record<number, CarbonIconDescriptor>> = {}): IconComponent {
  // Carbon draws sizes above 20 from the 20 px (or larger) artwork; 16 px has its own.
  const pick = (size: number | undefined) => (size && (bySize[size] ?? (size > 20 ? bySize[20] : undefined))) || byDefault;
  return (props) => <Icon icon={pick(props.size)} size={props.size ?? byDefault.size} class={props.class} />;
}
