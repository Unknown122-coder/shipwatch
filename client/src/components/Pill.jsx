import {
  BAND_LABELS,
  BAND_STYLES,
  DEPLOYMENT_STATUS_LABELS,
  DEPLOYMENT_STATUS_STYLES,
  INCIDENT_STATUS_STYLES,
  SEVERITY_STYLES,
} from '../lib/format.js';

/**
 * Small labelled badge.
 *
 * Every variant pairs its colour with a text label: the DORA bands and the
 * severity ramp are colour-coded for scanning, but the word is what carries
 * the meaning for anyone who cannot separate the hues.
 */
function Pill({ children, className = '' }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${className}`}
    >
      {children}
    </span>
  );
}

export function BandPill({ band }) {
  return (
    <Pill className={BAND_STYLES[band] ?? BAND_STYLES.unknown}>{BAND_LABELS[band] ?? band}</Pill>
  );
}

export function SeverityPill({ severity }) {
  return <Pill className={SEVERITY_STYLES[severity] ?? ''}>{severity.toUpperCase()}</Pill>;
}

export function IncidentStatusPill({ status }) {
  return (
    <Pill className={INCIDENT_STATUS_STYLES[status] ?? ''}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </Pill>
  );
}

export function DeploymentStatusPill({ status }) {
  return (
    <Pill className={DEPLOYMENT_STATUS_STYLES[status] ?? ''}>
      {DEPLOYMENT_STATUS_LABELS[status] ?? status}
    </Pill>
  );
}

export function TierPill({ tier }) {
  const styles = {
    critical: 'border-critical/50 text-critical bg-critical/10',
    high: 'border-warning/40 text-warning bg-warning/10',
    standard: 'border-line text-ink-2 bg-raised',
  };
  return <Pill className={styles[tier] ?? styles.standard}>{tier}</Pill>;
}

export { Pill };
