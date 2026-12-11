const SEVERITY_ROWS = [
  { key: 'sev1', label: 'SEV1', note: 'critical', color: 'var(--color-sev1)' },
  { key: 'sev2', label: 'SEV2', note: 'major', color: 'var(--color-sev2)' },
  { key: 'sev3', label: 'SEV3', note: 'minor', color: 'var(--color-sev3)' },
  { key: 'sev4', label: 'SEV4', note: 'low', color: 'var(--color-sev4)' },
];

/**
 * Incidents detected in the window, by severity.
 *
 * Severity is ordered, not categorical, so the colours are a single-hue
 * ordinal ramp (lightest = most severe on this dark surface) rather than four
 * unrelated hues. Every row is labelled and shows its count, so the ramp is
 * decoration on top of text, not the only signal.
 *
 * Built from plain elements rather than a chart library: four labelled bars
 * need layout, not a rendering engine.
 */
export function SeverityBreakdown({ bySeverity, total }) {
  const max = Math.max(1, ...SEVERITY_ROWS.map((row) => bySeverity?.[row.key] ?? 0));

  return (
    <figure className="m-0">
      <figcaption className="mb-3">
        <h3 className="text-sm font-semibold text-ink">Incidents by severity</h3>
        <p className="text-xs text-muted">
          {total === 0 ? 'Nothing detected in this window.' : `${total} detected in this window.`}
        </p>
      </figcaption>

      <ul className="space-y-2.5">
        {SEVERITY_ROWS.map((row) => {
          const count = bySeverity?.[row.key] ?? 0;
          return (
            <li key={row.key} className="flex items-center gap-3">
              <span className="w-10 shrink-0 text-xs font-medium text-ink-2">{row.label}</span>
              <span className="h-5 min-w-0 flex-1 overflow-hidden rounded bg-raised">
                <span
                  className="block h-full rounded transition-[width]"
                  style={{
                    width: `${(count / max) * 100}%`,
                    backgroundColor: row.color,
                    // A zero-width bar would vanish; a sliver reads as "none".
                    minWidth: count > 0 ? '0.5rem' : '0',
                  }}
                />
              </span>
              <span className="tabular w-6 shrink-0 text-right text-sm text-ink">{count}</span>
              <span className="w-14 shrink-0 text-xs text-muted">{row.note}</span>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}
