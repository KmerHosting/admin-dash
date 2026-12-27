import { For } from 'solid-js';
import { Column, Grid, Layer, SkeletonText } from '@/carbon';

// Loading placeholders with the footprint of the loaded part, as in the customer Dashboard
// (dash components/loading-skeletons.tsx). Spinners stay only for actions in progress.
const list = (count: number) => Array.from({ length: count }, (_, index) => index);
const WIDTHS = [90, 75, 82, 60, 70, 55];

export function TableSkeleton(props: { columns?: number; rows?: number; label?: string }) {
  return (
    <div class="kd-table-skeleton cds--skeleton cds--data-table-container" role="status" aria-busy="true" aria-label={props.label ?? 'Loading'}>
      <table class="cds--skeleton cds--data-table" aria-hidden="true">
        <thead><tr><For each={list(props.columns ?? 5)}>{() => <th><span /></th>}</For></tr></thead>
        <tbody><For each={list(props.rows ?? 6)}>{() => <tr><For each={list(props.columns ?? 5)}>{() => <td><span /></td>}</For></tr>}</For></tbody>
      </table>
    </div>
  );
}

export function LinesSkeleton(props: { lines?: number; label?: string }) {
  return (
    <div class="kh-skel-section" role="status" aria-busy="true" aria-label={props.label ?? 'Loading'}>
      <For each={list(props.lines ?? 3)}>{(index) => <SkeletonText width={`${WIDTHS[index % WIDTHS.length]}%`} />}</For>
    </div>
  );
}

/** Cards side by side: maintenance, figures. */
export function CardsSkeleton(props: { count?: number; lines?: number; label?: string }) {
  return (
    <div class="kh-skel-split" role="status" aria-busy="true" aria-label={props.label ?? 'Loading'}>
      <For each={list(props.count ?? 3)}>{() => <div class="kh-skel-panel"><SkeletonText heading width="40%" /><For each={list(props.lines ?? 4)}>{(index) => <SkeletonText width={`${WIDTHS[index % WIDTHS.length]}%`} />}</For></div>}</For>
    </div>
  );
}

/** The overview: greeting, eight figures, the charts and the two side lists. */
export function OverviewSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading the overview"><Grid class="home admin-overview">
      <Column sm={4} md={8} lg={16} class="home-cell"><div class="home-hero"><div class="home-hero__text--skeleton"><SkeletonText heading width="18rem" /><SkeletonText width="28rem" /></div></div></Column>
      <For each={list(8)}>{() => <Column sm={2} md={4} lg={4} class="home-cell"><div class="cds--tile home-kpi"><SkeletonText width="45%" /><SkeletonText heading width="55%" /><SkeletonText width="35%" /></div></Column>}</For>
      <Column sm={4} md={8} lg={10} class="home-cell">
        <Layer withBackground class="dash-section home-panel"><SkeletonText heading width="30%" /><div class="home-charts__grid home-charts-skeleton"><For each={list(2)}>{() => <div class="cds--skeleton__placeholder home-charts__cell--wide" />}</For></div></Layer>
      </Column>
      <Column sm={4} md={8} lg={6} class="home-cell home-side-column">
        <For each={list(2)}>{(side) => <Layer withBackground class="dash-section home-side"><SkeletonText heading width="45%" /><For each={list(4 - side)}>{() => <div class="home-list-skeleton"><SkeletonText width="60%" /><SkeletonText width="2rem" /></div>}</For></Layer>}</For>
      </Column>
    </Grid></div>
  );
}
