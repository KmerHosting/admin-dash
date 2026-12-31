// Overview figures drawn with Carbon Charts (@carbon/charts, the official Carbon chart library, the
// library @carbon/charts-react wraps), the same charts as the customer Dashboard home. Each chart
// sits in a rounded cell (home-charts__cell) with its title and a one-line description; put them in
// a .home-charts__grid. The console runs in the browser only, which Carbon Charts needs to measure
// the page.
import '@carbon/charts/styles.css';
import { DonutChart, LineChart, ScaleTypes, SimpleBarChart } from '@carbon/charts';
import { createEffect, on, onCleanup, onMount, Show, type JSX } from 'solid-js';
import { isDark } from '@/lib/theme';

export type CarbonChartDatum = {
  label: string;
  value: number;
};

type ChartProps = {
  title: string;
  description: string;
  items: CarbonChartDatum[];
  valueFormatter?: (value: number) => string;
  /** A small control at the top right, such as the refresh button of this chart. */
  action?: JSX.Element;
};

type Chart = { model: { setData: (data: unknown) => void; setOptions: (options: unknown) => void }; destroy?: () => void };
type ChartClass = new (holder: HTMLElement, config: { data: never; options: never }) => unknown;

function usable(items: CarbonChartDatum[]) {
  return items
    .map((item) => ({ group: String(item.label || 'Other'), value: Number(item.value) }))
    .filter((item) => Number.isFinite(item.value) && item.value >= 0);
}

function common() {
  return { theme: isDark() ? 'g100' : 'white', toolbar: { enabled: false }, animations: true, resizable: true } as const;
}

/** Brand blue from the Carbon theme (no hard-coded colour), as the dash's one-colour bars. */
function brandBlue() {
  const dark = isDark();
  if (typeof window === 'undefined') return undefined;
  const value = getComputedStyle(document.documentElement).getPropertyValue(dark ? '--cds-link-primary' : '--cds-interactive').trim();
  return value || undefined;
}

function oneColour(groups: string[], colour: string | undefined) {
  return colour ? { color: { scale: Object.fromEntries(groups.map((group) => [group, colour])) } } : {};
}

/**
 * The `div.chart-holder` of @carbon/charts-react: creates the chart once, then passes new data and
 * options to its model when they change.
 */
function ChartHolder(props: { chart: ChartClass; data: unknown[]; options: Record<string, unknown> }) {
  let holder: HTMLDivElement | undefined;
  let chart: Chart | undefined;
  onMount(() => {
    if (holder) chart = new props.chart(holder, { data: props.data as never, options: props.options as never }) as Chart;
  });
  createEffect(on(() => props.data, (data) => chart?.model.setData(data), { defer: true }));
  createEffect(on(() => props.options, (options) => chart?.model.setOptions(options), { defer: true }));
  onCleanup(() => chart?.destroy?.());
  return <div ref={holder} class="chart-holder" />;
}

function ChartCell(props: { action?: JSX.Element; title: string; description: string; empty: boolean; wide?: boolean; children: JSX.Element }) {
  return (
    <div class={`home-charts__cell admin-chart${props.wide ? ' home-charts__cell--wide' : ''}`}>
      <div class="carbon-viz__header"><h3>{props.title}</h3><p>{props.description}</p><Show when={props.action}><div class="admin-chart__action">{props.action}</div></Show></div>
      <Show when={!props.empty} fallback={<p class="carbon-viz__empty">No data available.</p>}>{props.children}</Show>
    </div>
  );
}

export function CarbonDonutChart(props: ChartProps & { centerLabel?: string; centerValue?: string | number }) {
  const data = () => usable(props.items).filter((item) => item.value > 0);
  const options = () => {
    const formatter = props.valueFormatter;
    const total = data().reduce((sum, item) => sum + item.value, 0);
    return {
      ...common(),
      height: '16rem',
      donut: { center: { label: props.centerLabel ?? 'Total', number: Number(props.centerValue ?? total), ...(formatter && props.centerValue === undefined ? { numberFormatter: formatter } : {}) }, alignment: 'center' },
      pie: { alignment: 'center' },
      // Addresses such as dash.kmerhosting.com/login stay readable.
      legend: { alignment: 'center', position: 'bottom', truncation: { type: 'end_line', threshold: 34, numCharacters: 32 } },
      ...(formatter ? { tooltip: { valueFormatter: (value: unknown) => formatter(Number(value)) } } : {}),
    };
  };
  return (
    <ChartCell action={props.action} title={props.title} description={props.description} empty={!data().length}>
      <ChartHolder chart={DonutChart as unknown as ChartClass} data={data()} options={options()} />
    </ChartCell>
  );
}

export function CarbonBarChart(props: ChartProps) {
  const data = () => usable(props.items);
  const options = () => {
    const formatter = props.valueFormatter;
    return {
      ...common(),
      height: `${Math.max(10, data().length * 2.75 + 4)}rem`,
      legend: { enabled: false },
      ...oneColour(data().map((item) => item.group), brandBlue()),
      axes: {
        left: { mapsTo: 'group', scaleType: ScaleTypes.LABELS },
        bottom: { mapsTo: 'value', scaleType: ScaleTypes.LINEAR, ...(formatter ? { ticks: { formatter: (value: unknown) => formatter(Number(value)) } } : {}) },
      },
      ...(formatter ? { tooltip: { valueFormatter: (value: unknown) => (typeof value === 'number' ? formatter(value) : String(value)) } } : {}),
    };
  };
  return (
    <ChartCell action={props.action} title={props.title} description={props.description} empty={!data().length}>
      <ChartHolder chart={SimpleBarChart as unknown as ChartClass} data={data()} options={options()} />
    </ChartCell>
  );
}

export function CarbonLineChart(props: ChartProps & { wide?: boolean }) {
  // One series: Carbon Charts groups points by "group", and the label goes on the bottom axis.
  const data = () => usable(props.items).map((item) => ({ group: props.title, key: item.group, value: item.value }));
  const options = () => {
    const formatter = props.valueFormatter;
    return {
      ...common(),
      height: props.wide ? '13rem' : '15rem',
      legend: { enabled: false },
      curve: 'curveMonotoneX',
      ...oneColour([props.title], brandBlue()),
      points: { radius: 3 },
      axes: {
        bottom: { mapsTo: 'key', scaleType: ScaleTypes.LABELS },
        left: { mapsTo: 'value', scaleType: ScaleTypes.LINEAR, ...(formatter ? { ticks: { formatter: (value: unknown) => formatter(Number(value)) } } : {}) },
      },
      ...(formatter ? { tooltip: { valueFormatter: (value: unknown) => (typeof value === 'number' ? formatter(value) : String(value)) } } : {}),
    };
  };
  return (
    <ChartCell title={props.title} description={props.description} empty={!data().length} wide={props.wide} action={props.action}>
      <ChartHolder chart={LineChart as unknown as ChartClass} data={data()} options={options()} />
    </ChartCell>
  );
}

export type SeriesPoint = { t: string; v: number };

/**
 * A measured series against its alert threshold and the container's usual level (abuse alert
 * evidence): three lines on a time axis, the measure in brand blue.
 */
export function CarbonThresholdChart(props: { title: string; description: string; points: SeriesPoint[]; threshold?: number | null; baseline?: number | null; unit?: string }) {
  const data = () => {
    const rows: Array<{ group: string; date: Date; value: number }> = [];
    for (const p of props.points) {
      const date = new Date(p.t);
      if (Number.isNaN(date.getTime()) || !Number.isFinite(p.v)) continue;
      // The chart writes the browser's time: moved by the offset, its axis reads in UTC.
      date.setMinutes(date.getMinutes() + date.getTimezoneOffset());
      rows.push({ group: 'Measured', date, value: p.v });
      if (props.threshold != null) rows.push({ group: 'Threshold', date, value: props.threshold });
      if (props.baseline != null) rows.push({ group: 'Usual level', date, value: props.baseline });
    }
    return rows;
  };
  const options = () => ({
    ...common(),
    height: '15rem',
    legend: { enabled: true },
    curve: 'curveMonotoneX',
    points: { radius: 2 },
    ...(brandBlue() ? { color: { scale: { Measured: brandBlue() } } } : {}),
    axes: {
      bottom: { mapsTo: 'date', scaleType: ScaleTypes.TIME },
      left: { mapsTo: 'value', scaleType: ScaleTypes.LINEAR, title: props.unit || '' },
    },
  });
  return (
    <ChartCell title={props.title} description={props.description} empty={!data().length} wide>
      <ChartHolder chart={LineChart as unknown as ChartClass} data={data()} options={options()} />
    </ChartCell>
  );
}
