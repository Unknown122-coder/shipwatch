import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatShortDate } from '../../lib/format.js';

/**
 * Production deployments per bucket, split into healthy changes and failed
 * ones.
 *
 * Why a stacked bar and not two lines: the two series add up to a meaningful
 * total (deployments that bucket), the buckets are discrete, and the question
 * being asked is "how much did we ship, and how much of it broke?" - a part
 * of a whole. A single axis carries both series because they share a unit.
 *
 * Colours come from a validated palette (blue / red, adjacent-pair safe for
 * colour-vision deficiency on this surface) and both series are named in the
 * legend, so the split never depends on telling the hues apart.
 */
const SERIES = {
  healthy: { key: 'healthy', label: 'Healthy', color: 'var(--color-series-1)' },
  failed: { key: 'failedChanges', label: 'Failed changes', color: 'var(--color-series-2)' },
};

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;

  const healthy = payload.find((entry) => entry.dataKey === 'healthy')?.value ?? 0;
  const failed = payload.find((entry) => entry.dataKey === 'failedChanges')?.value ?? 0;

  return (
    <div className="rounded-md border border-line bg-surface px-3 py-2 text-xs shadow-lg">
      <p className="font-medium text-ink">{formatShortDate(label)}</p>
      <ul className="mt-1.5 space-y-1">
        <li className="flex items-center gap-2 text-ink-2">
          <span
            className="size-2 rounded-full"
            style={{ backgroundColor: SERIES.healthy.color }}
            aria-hidden
          />
          Healthy <span className="tabular ml-auto text-ink">{healthy}</span>
        </li>
        <li className="flex items-center gap-2 text-ink-2">
          <span
            className="size-2 rounded-full"
            style={{ backgroundColor: SERIES.failed.color }}
            aria-hidden
          />
          Failed changes <span className="tabular ml-auto text-ink">{failed}</span>
        </li>
      </ul>
      <p className="tabular mt-1.5 border-t border-line pt-1.5 text-muted">
        {healthy + failed} deployment{healthy + failed === 1 ? '' : 's'}
      </p>
    </div>
  );
}

export function DeploymentTrendChart({ buckets, granularity = 'day' }) {
  // The API returns the total and the failures; the stack needs the healthy
  // remainder so the two segments sum to the total rather than overlapping.
  const data = buckets.map((bucket) => ({
    bucket: bucket.bucket,
    healthy: Math.max(bucket.deployments - bucket.failedChanges, 0),
    failedChanges: bucket.failedChanges,
  }));

  return (
    <figure className="m-0">
      <figcaption className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-ink">Production deployments</h3>
          <p className="text-xs text-muted">
            One bar per {granularity}. A failed change is a deployment that failed, was rolled back,
            or had an incident attributed to it.
          </p>
        </div>
        <ul className="flex items-center gap-4 text-xs text-ink-2">
          {Object.values(SERIES).map((series) => (
            <li key={series.key} className="flex items-center gap-1.5">
              <span
                className="size-2.5 rounded-sm"
                style={{ backgroundColor: series.color }}
                aria-hidden
              />
              {series.label}
            </li>
          ))}
        </ul>
      </figcaption>

      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -20 }} barGap={2}>
            {/* Horizontal rules only: vertical ones add nothing over labelled bars. */}
            <CartesianGrid vertical={false} stroke="var(--color-grid)" />
            <XAxis
              dataKey="bucket"
              tickFormatter={formatShortDate}
              tick={{ fill: 'var(--color-muted)', fontSize: 11 }}
              stroke="var(--color-line)"
              interval="preserveStartEnd"
              minTickGap={24}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fill: 'var(--color-muted)', fontSize: 11 }}
              stroke="var(--color-line)"
              width={44}
            />
            <Tooltip
              content={<ChartTooltip />}
              // `stroke: none` is load-bearing: the library's default cursor
              // draws a stroked rectangle, which reads as a stray outline on
              // a dark surface. The hover band should be a quiet wash.
              cursor={{ fill: '#ffffff', fillOpacity: 0.06, stroke: 'none' }}
            />
            {/* Failures sit on top so they read against the baseline of the
                healthy segment and are never hidden inside the stack. */}
            <Bar
              dataKey="healthy"
              stackId="deployments"
              fill={SERIES.healthy.color}
              stroke="var(--color-surface)"
              strokeWidth={2}
              maxBarSize={28}
              // Both segments are rounded: with the 2px surface-coloured gap
              // between them the bar reads as segments, and the top of the
              // stack stays rounded whether or not there were failures.
              radius={[4, 4, 0, 0]}
            />
            <Bar
              dataKey="failedChanges"
              stackId="deployments"
              fill={SERIES.failed.color}
              stroke="var(--color-surface)"
              strokeWidth={2}
              maxBarSize={28}
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
