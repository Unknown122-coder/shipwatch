import { BandPill } from './Pill.jsx';

/**
 * One DORA metric as a stat tile.
 *
 * These are headline figures, not trends, so they are numbers rather than
 * charts. The sample size is shown next to each one because a median over
 * three deployments and a median over three hundred deserve different levels
 * of trust, and hiding that would make the dashboard quietly misleading.
 */
export function MetricCard({ label, value, unit, band, detail, sampleSize }) {
  return (
    <article className="rounded-lg border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">{label}</h3>
        {band && <BandPill band={band} />}
      </div>

      <p className="mt-3 flex items-baseline gap-1.5">
        <span className="text-3xl leading-none font-semibold text-ink">{value}</span>
        {unit && <span className="text-sm text-ink-2">{unit}</span>}
      </p>

      <p className="mt-2 text-xs text-muted">
        {detail}
        {sampleSize !== undefined && sampleSize !== null && (
          <span className="tabular">
            {detail ? ' · ' : ''}
            {sampleSize === 0 ? 'no samples' : `n = ${sampleSize}`}
          </span>
        )}
      </p>
    </article>
  );
}
