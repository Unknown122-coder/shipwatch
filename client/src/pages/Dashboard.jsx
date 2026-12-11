import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Rocket } from 'lucide-react';
import { useDoraMetrics, useServiceMetrics, useServices } from '../hooks/queries.js';
import { MetricCard } from '../components/MetricCard.jsx';
import { DeploymentTrendChart } from '../components/charts/DeploymentTrendChart.jsx';
import { SeverityBreakdown } from '../components/charts/SeverityBreakdown.jsx';
import { BandPill, TierPill } from '../components/Pill.jsx';
import { Table, Td } from '../components/Table.jsx';
import { Button, Select } from '../components/Field.jsx';
import { EmptyState, ErrorState } from '../components/States.jsx';
import { Spinner } from '../components/Spinner.jsx';
import {
  BAND_LABELS,
  formatDateTime,
  formatDuration,
  formatPercent,
  formatRelative,
} from '../lib/format.js';

const WINDOW_PRESETS = [
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 90, label: 'Last 90 days' },
];

const DAY_MS = 24 * 60 * 60 * 1000;

export function Dashboard() {
  const [windowDays, setWindowDays] = useState(30);
  const [serviceId, setServiceId] = useState('');

  // Pinned per window choice. Recomputing `from` on every render would give
  // every render a new query key, and the dashboard would refetch forever.
  const range = useMemo(() => {
    const to = new Date();
    return {
      from: new Date(to.getTime() - windowDays * DAY_MS).toISOString(),
      to: to.toISOString(),
    };
  }, [windowDays]);

  // Daily bars get unreadable past a couple of months.
  const granularity = windowDays > 45 ? 'week' : 'day';

  const servicesQuery = useServices({ limit: 100 });
  const metricsQuery = useDoraMetrics({ ...range, granularity, service: serviceId });
  const breakdownQuery = useServiceMetrics(range);

  const services = servicesQuery.data?.data ?? [];
  const metrics = metricsQuery.data;

  if (servicesQuery.isSuccess && services.length === 0) {
    return (
      <EmptyState
        icon={Rocket}
        title="No services yet"
        description="Add the first service you deploy, then record a deployment against it. The DORA metrics are computed from those records."
        action={
          <Link to="/services">
            <Button>Add a service</Button>
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">Delivery metrics</h1>
          <p className="mt-1 text-sm text-ink-2">
            The four DORA metrics, computed from your production deployments and incidents.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="window">
            Reporting window
          </label>
          <Select
            id="window"
            value={windowDays}
            onChange={(event) => setWindowDays(Number(event.target.value))}
            fullWidth={false}
          >
            {WINDOW_PRESETS.map((preset) => (
              <option key={preset.days} value={preset.days}>
                {preset.label}
              </option>
            ))}
          </Select>

          <label className="sr-only" htmlFor="service-filter">
            Service
          </label>
          <Select
            id="service-filter"
            value={serviceId}
            onChange={(event) => setServiceId(event.target.value)}
            fullWidth={false}
          >
            <option value="">All services</option>
            {services.map((service) => (
              <option key={service.id} value={service.id}>
                {service.name}
              </option>
            ))}
          </Select>
        </div>
      </header>

      {metricsQuery.isError && (
        <ErrorState error={metricsQuery.error} onRetry={() => metricsQuery.refetch()} />
      )}

      {metricsQuery.isPending && (
        <div className="rounded-lg border border-line bg-surface p-8">
          <Spinner label="Computing metrics" showLabel />
        </div>
      )}

      {metrics && (
        <>
          <section className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-line bg-surface px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold tracking-wide text-muted uppercase">
                Overall
              </span>
              <BandPill band={metrics.overall.band} />
            </div>
            <p className="text-xs text-muted">
              {metrics.overall.band === 'unknown'
                ? 'Not enough data in this window to place a band.'
                : `Mean of the four band scores (${metrics.overall.score} of 4). A simplification of the DORA clustering.`}
            </p>
            <p className="ml-auto text-xs text-muted">
              {formatDateTime(metrics.window.from)} → {formatDateTime(metrics.window.to)}
            </p>
          </section>

          <section aria-label="DORA metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Deployment frequency"
              value={metrics.metrics.deploymentFrequency.perWeek ?? 0}
              unit="/ week"
              band={metrics.metrics.deploymentFrequency.band}
              detail={`${metrics.metrics.deploymentFrequency.successfulDeployments} successful of ${metrics.metrics.deploymentFrequency.totalDeployments}`}
            />
            <MetricCard
              label="Lead time for changes"
              value={formatDuration(metrics.metrics.leadTimeForChanges.p50Ms)}
              band={metrics.metrics.leadTimeForChanges.band}
              detail="median commit → production"
              sampleSize={metrics.metrics.leadTimeForChanges.sampleSize}
            />
            <MetricCard
              label="Change failure rate"
              value={formatPercent(metrics.metrics.changeFailureRate.percent)}
              band={metrics.metrics.changeFailureRate.band}
              detail={`${metrics.metrics.changeFailureRate.failedChanges} of ${metrics.metrics.changeFailureRate.totalDeployments} deployments`}
            />
            <MetricCard
              label="Time to restore"
              value={formatDuration(metrics.metrics.timeToRestoreService.p50Ms)}
              band={metrics.metrics.timeToRestoreService.band}
              detail="median detect → resolve"
              sampleSize={metrics.metrics.timeToRestoreService.sampleSize}
            />
          </section>

          <section className="grid gap-4 lg:grid-cols-3">
            <div className="rounded-lg border border-line bg-surface p-4 lg:col-span-2">
              {metrics.trends.deployments.length > 0 ? (
                <DeploymentTrendChart
                  buckets={metrics.trends.deployments}
                  granularity={metrics.window.granularity}
                />
              ) : (
                <EmptyState
                  icon={Rocket}
                  title="No production deployments in this window"
                  description="Record a deployment, or widen the window."
                />
              )}
            </div>

            <div className="space-y-4">
              <div className="rounded-lg border border-line bg-surface p-4">
                <SeverityBreakdown
                  bySeverity={metrics.incidents.bySeverity}
                  total={metrics.incidents.detected}
                />
              </div>
              <div className="rounded-lg border border-line bg-surface p-4">
                <h3 className="text-sm font-semibold text-ink">Incident load</h3>
                <dl className="mt-3 space-y-2 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-ink-2">Detected in window</dt>
                    <dd className="tabular text-ink">{metrics.incidents.detected}</dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-ink-2">Resolved in window</dt>
                    <dd className="tabular text-ink">{metrics.incidents.resolvedInWindow}</dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-ink-2">Currently unresolved</dt>
                    <dd
                      className={`tabular ${
                        metrics.incidents.unresolved > 0 ? 'text-critical' : 'text-ink'
                      }`}
                    >
                      {metrics.incidents.unresolved}
                    </dd>
                  </div>
                </dl>
                <p className="mt-3 text-xs text-muted">
                  Unresolved counts every open incident, including ones detected before this window.
                </p>
              </div>
            </div>
          </section>

          <section className="rounded-lg border border-line bg-surface p-4">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-ink">By service</h2>
                <p className="text-xs text-muted">
                  Same window, each service measured on its own. Dashes mean no data, not zero.
                </p>
              </div>
              <Link to="/services" className="text-xs text-series-1 hover:underline">
                Manage services
              </Link>
            </div>

            {breakdownQuery.isError && <ErrorState error={breakdownQuery.error} />}
            {breakdownQuery.isPending && <Spinner label="Loading service breakdown" showLabel />}

            {breakdownQuery.data && (
              <Table
                caption="Delivery metrics per service"
                headers={[
                  { label: 'Service' },
                  { label: 'Deploys', align: 'right' },
                  { label: 'Failed', align: 'right' },
                  { label: 'Failure rate', align: 'right' },
                  { label: 'Lead time (p50)', align: 'right' },
                  { label: 'Restore (p50)', align: 'right' },
                  { label: 'Open', align: 'right' },
                  { label: 'Last deploy', align: 'right' },
                ]}
              >
                {breakdownQuery.data.rows.map((row) => (
                  <tr key={row.service.id} className="hover:bg-raised/40">
                    <Td>
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-ink">{row.service.name}</span>
                        <TierPill tier={row.service.tier} />
                      </div>
                      <span className="font-mono text-xs text-muted">{row.service.key}</span>
                    </Td>
                    <Td align="right" className="tabular">
                      {row.deployments}
                    </Td>
                    <Td align="right" className="tabular">
                      {row.failedChanges}
                    </Td>
                    <Td align="right" className="tabular">
                      {formatPercent(row.changeFailurePercent)}
                    </Td>
                    <Td align="right" className="tabular">
                      {formatDuration(row.leadTimeP50Ms)}
                    </Td>
                    <Td align="right" className="tabular">
                      {formatDuration(row.timeToRestoreP50Ms)}
                    </Td>
                    <Td align="right" className="tabular">
                      <span className={row.unresolvedIncidents > 0 ? 'text-critical' : ''}>
                        {row.unresolvedIncidents}
                      </span>
                    </Td>
                    <Td align="right" className="text-ink-2">
                      {formatRelative(row.lastDeployedAt)}
                    </Td>
                  </tr>
                ))}
              </Table>
            )}
          </section>

          <section className="rounded-lg border border-line bg-surface p-4">
            <h2 className="text-sm font-semibold text-ink">How these are measured</h2>
            <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
              {Object.entries(metrics.definitions).map(([key, text]) => (
                <div key={key}>
                  <dt className="font-medium text-ink-2">{labelForDefinition(key)}</dt>
                  <dd className="text-muted">{text}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-xs text-muted">
              Bands follow the DORA report thresholds:{' '}
              {Object.values(BAND_LABELS).slice(0, 4).join(' · ')}.
            </p>
          </section>
        </>
      )}
    </div>
  );
}

function labelForDefinition(key) {
  const labels = {
    scope: 'Scope',
    deploymentFrequency: 'Deployment frequency',
    leadTimeForChanges: 'Lead time for changes',
    changeFailureRate: 'Change failure rate',
    timeToRestoreService: 'Time to restore service',
  };
  return labels[key] ?? key;
}
