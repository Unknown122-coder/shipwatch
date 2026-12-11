/**
 * Loading indicator.
 *
 * `label` is rendered for screen readers (and visibly when `showLabel` is
 * set), because a bare spinning icon announces nothing.
 */
export function Spinner({ label = 'Loading', showLabel = false, className = '' }) {
  return (
    <div className={`flex items-center gap-3 ${className}`} role="status">
      <span className="size-5 animate-spin rounded-full border-2 border-line border-t-series-1" />
      <span className={showLabel ? 'text-sm text-ink-2' : 'sr-only'}>{label}</span>
    </div>
  );
}
