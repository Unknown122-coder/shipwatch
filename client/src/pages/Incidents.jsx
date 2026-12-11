import { useState } from 'react';
import { Activity, CheckCircle2, Pencil, Plus, Trash2 } from 'lucide-react';
import { ApiError } from '../api/client.js';
import {
  useCreateIncident,
  useDeleteIncident,
  useDeployments,
  useIncidents,
  useServices,
  useUpdateIncident,
} from '../hooks/queries.js';
import { Button, Field, Select, TextArea, TextInput } from '../components/Field.jsx';
import { Modal } from '../components/Modal.jsx';
import { Pagination, Table, Td } from '../components/Table.jsx';
import { IncidentStatusPill, SeverityPill } from '../components/Pill.jsx';
import { EmptyState, ErrorState } from '../components/States.jsx';
import { Spinner } from '../components/Spinner.jsx';
import {
  formatDateTime,
  formatDuration,
  formatRelative,
  fromLocalInputValue,
  toLocalInputValue,
} from '../lib/format.js';

export function IncidentsPage() {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ service: '', status: '', severity: '' });
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const servicesQuery = useServices({ limit: 100 });
  const query = useIncidents({ page, limit: 15, ...filters });
  const resolve = useUpdateIncident();
  const services = servicesQuery.data?.data ?? [];

  const setFilter = (key) => (event) => {
    setFilters({ ...filters, [key]: event.target.value });
    setPage(1);
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">Incidents</h1>
          <p className="mt-1 text-sm text-ink-2">
            Unresolved first. Attributing an incident to a deployment is what makes that deployment
            a failed change.
          </p>
        </div>
        <Button onClick={() => setEditing({})} disabled={services.length === 0}>
          <Plus className="size-4" aria-hidden />
          Log incident
        </Button>
      </header>

      <div className="flex flex-wrap gap-2">
        <Select
          value={filters.service}
          onChange={setFilter('service')}
          fullWidth={false}
          aria-label="Filter by service"
        >
          <option value="">All services</option>
          {services.map((service) => (
            <option key={service.id} value={service.id}>
              {service.name}
            </option>
          ))}
        </Select>
        <Select
          value={filters.status}
          onChange={setFilter('status')}
          fullWidth={false}
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          <option value="open">Open</option>
          <option value="mitigated">Mitigated</option>
          <option value="resolved">Resolved</option>
        </Select>
        <Select
          value={filters.severity}
          onChange={setFilter('severity')}
          fullWidth={false}
          aria-label="Filter by severity"
        >
          <option value="">All severities</option>
          <option value="sev1">SEV1</option>
          <option value="sev2">SEV2</option>
          <option value="sev3">SEV3</option>
          <option value="sev4">SEV4</option>
        </Select>
      </div>

      {query.isError && <ErrorState error={query.error} onRetry={() => query.refetch()} />}
      {query.isPending && <Spinner label="Loading incidents" showLabel />}
      {resolve.isError && <ErrorState error={resolve.error} />}

      {query.data &&
        (query.data.data.length === 0 ? (
          <EmptyState
            icon={Activity}
            title="No incidents"
            description={
              services.length === 0
                ? 'Add a service first - an incident always belongs to one.'
                : 'Nothing logged for these filters. That is the good outcome.'
            }
          />
        ) : (
          <>
            <Table
              caption="Incidents"
              headers={[
                { label: 'Incident' },
                { label: 'Service' },
                { label: 'Severity' },
                { label: 'Status' },
                { label: 'Detected', align: 'right' },
                { label: 'Time to restore', align: 'right' },
                { label: '', key: 'actions', align: 'right' },
              ]}
            >
              {query.data.data.map((incident) => (
                <tr key={incident.id} className="hover:bg-raised/40">
                  <Td>
                    <p className="font-medium text-ink">{incident.title}</p>
                    {incident.causedByDeployment && (
                      <p className="text-xs text-muted">
                        attributed to{' '}
                        <span className="text-serious">{incident.causedByDeployment.version}</span>
                      </p>
                    )}
                  </Td>
                  <Td className="text-ink-2">{incident.service?.name ?? '—'}</Td>
                  <Td>
                    <SeverityPill severity={incident.severity} />
                  </Td>
                  <Td>
                    <IncidentStatusPill status={incident.status} />
                  </Td>
                  <Td
                    align="right"
                    className="text-ink-2"
                    title={formatDateTime(incident.detectedAt)}
                  >
                    {formatRelative(incident.detectedAt)}
                  </Td>
                  <Td align="right" className="tabular text-ink-2">
                    {formatDuration(incident.timeToRestoreMs)}
                  </Td>
                  <Td align="right">
                    <div className="flex justify-end gap-1">
                      {incident.status !== 'resolved' && (
                        <Button
                          variant="ghost"
                          onClick={() =>
                            resolve.mutate({
                              id: incident.id,
                              status: 'resolved',
                              resolvedAt: new Date().toISOString(),
                            })
                          }
                          disabled={resolve.isPending}
                          aria-label={`Resolve ${incident.title}`}
                          className="hover:text-good"
                          title="Mark resolved now"
                        >
                          <CheckCircle2 className="size-4" aria-hidden />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        onClick={() => setEditing(incident)}
                        aria-label={`Edit ${incident.title}`}
                      >
                        <Pencil className="size-4" aria-hidden />
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => setDeleting(incident)}
                        aria-label={`Delete ${incident.title}`}
                        className="hover:text-critical"
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    </div>
                  </Td>
                </tr>
              ))}
            </Table>
            <Pagination meta={query.data.meta} onPageChange={setPage} />
          </>
        ))}

      {editing && (
        <IncidentFormModal
          incident={editing}
          services={services}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && <DeleteIncidentModal incident={deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
}

function IncidentFormModal({ incident, services, onClose }) {
  const isEdit = Boolean(incident.id);
  const create = useCreateIncident();
  const update = useUpdateIncident();
  const mutation = isEdit ? update : create;

  const [form, setForm] = useState(() => ({
    service: incident.service?.id ?? incident.service ?? services[0]?.id ?? '',
    title: incident.title ?? '',
    description: incident.description ?? '',
    severity: incident.severity ?? 'sev3',
    status: incident.status ?? 'open',
    detectedAt: toLocalInputValue(incident.detectedAt ?? new Date()),
    resolvedAt: incident.resolvedAt ? toLocalInputValue(incident.resolvedAt) : '',
    causedByDeployment: incident.causedByDeployment?.id ?? '',
  }));

  // The API only accepts a deployment of the incident's own service.
  const deploymentOptions = useDeployments(
    { service: form.service, limit: 50 },
    { enabled: Boolean(form.service) },
  );

  const error = mutation.error;
  const fieldErrors = error instanceof ApiError ? error.fieldErrors : {};
  const change = (key) => (event) => setForm({ ...form, [key]: event.target.value });

  const handleSubmit = async (event) => {
    event.preventDefault();
    const payload = {
      title: form.title,
      description: form.description,
      severity: form.severity,
      status: form.status,
      detectedAt: fromLocalInputValue(form.detectedAt),
      // An empty field means "not resolved"; null is what clears it server-side.
      resolvedAt: form.resolvedAt ? fromLocalInputValue(form.resolvedAt) : null,
      causedByDeployment: form.causedByDeployment || null,
    };

    try {
      if (isEdit) await mutation.mutateAsync({ id: incident.id, ...payload });
      else await mutation.mutateAsync({ service: form.service, ...payload });
      onClose();
    } catch {
      /* rendered below */
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={isEdit ? 'Edit incident' : 'Log an incident'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} type="button">
            Cancel
          </Button>
          <Button type="submit" form="incident-form" disabled={mutation.isPending}>
            {mutation.isPending ? 'Saving…' : isEdit ? 'Save changes' : 'Log incident'}
          </Button>
        </>
      }
    >
      <form id="incident-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && Object.keys(fieldErrors).length === 0 && <ErrorState error={error} />}

        {!isEdit && (
          <Field label="Service" error={fieldErrors.service} required>
            {(props) => (
              <Select {...props} value={form.service} onChange={change('service')} required>
                {services.map((service) => (
                  <option key={service.id} value={service.id}>
                    {service.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}

        <Field label="Title" error={fieldErrors.title} required>
          {(props) => (
            <TextInput
              {...props}
              value={form.title}
              onChange={change('title')}
              placeholder="Checkout returning 500s"
              required
            />
          )}
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Severity" error={fieldErrors.severity}>
            {(props) => (
              <Select {...props} value={form.severity} onChange={change('severity')}>
                <option value="sev1">SEV1 - critical</option>
                <option value="sev2">SEV2 - major</option>
                <option value="sev3">SEV3 - minor</option>
                <option value="sev4">SEV4 - low</option>
              </Select>
            )}
          </Field>

          <Field label="Status" error={fieldErrors.status}>
            {(props) => (
              <Select {...props} value={form.status} onChange={change('status')}>
                <option value="open">Open</option>
                <option value="mitigated">Mitigated</option>
                <option value="resolved">Resolved</option>
              </Select>
            )}
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Detected at" error={fieldErrors.detectedAt} required>
            {(props) => (
              <TextInput
                {...props}
                type="datetime-local"
                value={form.detectedAt}
                onChange={change('detectedAt')}
                required
              />
            )}
          </Field>

          <Field
            label="Resolved at"
            error={fieldErrors.resolvedAt}
            hint="Leave empty while the incident is ongoing."
          >
            {(props) => (
              <TextInput
                {...props}
                type="datetime-local"
                value={form.resolvedAt}
                onChange={change('resolvedAt')}
              />
            )}
          </Field>
        </div>

        <Field
          label="Caused by deployment"
          error={fieldErrors.causedByDeployment}
          hint="Optional. Counts this release as a failed change."
        >
          {(props) => (
            <Select
              {...props}
              value={form.causedByDeployment}
              onChange={change('causedByDeployment')}
            >
              <option value="">Not attributed to a deployment</option>
              {(deploymentOptions.data?.data ?? []).map((deployment) => (
                <option key={deployment.id} value={deployment.id}>
                  {deployment.version} · {formatDateTime(deployment.deployedAt)}
                </option>
              ))}
            </Select>
          )}
        </Field>

        <Field label="Description" error={fieldErrors.description}>
          {(props) => (
            <TextArea
              {...props}
              rows={3}
              value={form.description}
              onChange={change('description')}
              placeholder="What happened, what the impact was, how it was fixed."
            />
          )}
        </Field>
      </form>
    </Modal>
  );
}

function DeleteIncidentModal({ incident, onClose }) {
  const remove = useDeleteIncident();

  const handleDelete = async () => {
    try {
      await remove.mutateAsync({ id: incident.id });
      onClose();
    } catch {
      /* rendered below */
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Delete this incident?"
      description={incident.title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} type="button">
            Cancel
          </Button>
          <Button variant="danger" onClick={handleDelete} disabled={remove.isPending}>
            {remove.isPending ? 'Deleting…' : 'Delete incident'}
          </Button>
        </>
      }
    >
      {remove.error ? (
        <ErrorState error={remove.error} />
      ) : (
        <p className="text-sm text-ink-2">
          Deleting it removes it from time-to-restore, and from the change failure rate if it was
          attributed to a deployment.
        </p>
      )}
    </Modal>
  );
}
