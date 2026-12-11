/**
 * Formatting helpers.
 *
 * The API deliberately returns raw milliseconds and ISO timestamps rather
 * than pre-formatted strings, so every display decision lives here.
 */

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * Human-readable duration: "2d 4h", "6h 12m", "47m", "35s".
 *
 * Two units at most - "2d 4h 13m 6s" is precision nobody reads. A null input
 * means "no data", which must not be shown as "0" (zero lead time would mean
 * something very different from no deployments).
 *
 * @param {number|null|undefined} ms
 * @returns {string}
 */
export function formatDuration(ms) {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
  if (ms < 1000) return '<1s';

  if (ms < MINUTE) return `${Math.round(ms / 1000)}s`;
  if (ms < HOUR) {
    const minutes = Math.floor(ms / MINUTE);
    const seconds = Math.round((ms % MINUTE) / 1000);
    return seconds > 0 && minutes < 10 ? `${minutes}m ${seconds}s` : `${minutes}m`;
  }
  if (ms < DAY) {
    const hours = Math.floor(ms / HOUR);
    const minutes = Math.round((ms % HOUR) / MINUTE);
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }

  const days = Math.floor(ms / DAY);
  const hours = Math.round((ms % DAY) / HOUR);
  return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
}

/**
 * Relative time for list rows: "4 minutes ago", "3 days ago".
 *
 * @param {string|Date|null} value
 */
export function formatRelative(value) {
  if (!value) return '—';
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return '—';

  const diff = Date.now() - then;
  const future = diff < 0;
  const magnitude = Math.abs(diff);

  const units = [
    [DAY * 365, 'year'],
    [DAY * 30, 'month'],
    [DAY, 'day'],
    [HOUR, 'hour'],
    [MINUTE, 'minute'],
  ];

  for (const [size, unit] of units) {
    if (magnitude >= size) {
      const count = Math.floor(magnitude / size);
      const plural = count === 1 ? unit : `${unit}s`;
      return future ? `in ${count} ${plural}` : `${count} ${plural} ago`;
    }
  }
  return 'just now';
}

/**
 * Absolute timestamp for detail views and tooltips.
 *
 * @param {string|Date|null} value
 */
export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Short date for chart axes: "21 Nov". */
export function formatShortDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/**
 * Percentage with one decimal, or an em dash when there is no data.
 *
 * @param {number|null} value
 */
export function formatPercent(value) {
  if (value === null || value === undefined) return '—';
  return `${value}%`;
}

/** An ISO string for an `<input type="datetime-local">` value. */
export function toLocalInputValue(value) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  const offset = date.getTimezoneOffset() * MINUTE;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

/** Turns a datetime-local input value back into an ISO timestamp. */
export function fromLocalInputValue(value) {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export const BAND_LABELS = {
  elite: 'Elite',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  unknown: 'No data',
};

/**
 * Tailwind classes per DORA band.
 *
 * The band is always rendered with its text label, so colour never carries
 * the meaning on its own.
 */
export const BAND_STYLES = {
  elite: 'bg-good/15 text-good border-good/40',
  high: 'bg-series-1/15 text-series-1 border-series-1/40',
  medium: 'bg-warning/15 text-warning border-warning/40',
  low: 'bg-critical/20 text-critical border-critical/50',
  unknown: 'bg-raised text-muted border-line',
};

export const SEVERITY_STYLES = {
  sev1: 'bg-sev1/20 text-sev1 border-sev1/40',
  sev2: 'bg-sev2/20 text-sev2 border-sev2/40',
  sev3: 'bg-sev3/20 text-sev3 border-sev3/40',
  sev4: 'bg-sev4/30 text-sev1 border-sev4/60',
};

export const INCIDENT_STATUS_STYLES = {
  open: 'bg-critical/20 text-critical border-critical/50',
  mitigated: 'bg-warning/15 text-warning border-warning/40',
  resolved: 'bg-good/15 text-good border-good/40',
};

export const DEPLOYMENT_STATUS_STYLES = {
  success: 'bg-good/15 text-good border-good/40',
  failed: 'bg-critical/20 text-critical border-critical/50',
  rolled_back: 'bg-serious/20 text-serious border-serious/50',
};

export const DEPLOYMENT_STATUS_LABELS = {
  success: 'Success',
  failed: 'Failed',
  rolled_back: 'Rolled back',
};
