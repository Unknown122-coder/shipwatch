import { useState } from 'react';
import { Pencil, Plus, Rocket, Trash2, Undo2 } from 'lucide-react';
import { ApiError } from '../api/client.js';
import {
  useCreateDeployment,
  useDeleteDeployment,
  useDeployments,
  useServices,
  useUpdateDeployment,
} from '../hooks/queries.js';
import { Button, Field, Select, TextArea, TextInput } from '../components/Field.jsx';
import { Modal } from '../components/Modal.jsx';
import { Pagination, Table, Td } from '../components/Table.jsx';
import { DeploymentStatusPill } from '../components/Pill.jsx';
import { EmptyState, ErrorState } from '../components/States.jsx';
import { Spinner } from '../components/Spinner.jsx';
import {
  formatDateTime,
  formatDuration,
  formatRelative,
  fromLocalInputValue,
  toLocalInputValue,
} from '../lib/format.js';

export function DeploymentsPage() {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ service: '', environment: '', status: '' });
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const servicesQuery = useServices({ limit: 100 });
  const query = useDeployments({ page, limit: 15, ...filters });
  const services = servicesQuery.data?.data ?? [];

  const setFilter = (key) => (event) => {
    setFilters({ ...filters, [key]: event.target.value });
    setPage(1);
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">Deployments</h1>
          <p className="mt-1 text-sm text-ink-2">
            Every release you shipped. Lead time is measured from the earliest commit in the
            release.
          </p>
        </div>
        <Button onClick={() => setEditing({})} disabled={services.length === 0}>
          <Plus className="size-4" aria-hidden />
          Record deployment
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
          value={filters.environment}
          onChange={setFilter('environment')}
          fullWidth={false}
          aria-label="Filter by environment"
        >
          <option value="">All environments</option>
          <option value="production">Production</option>
          <option value="staging">Staging</option>
          <option value="development">Development</option>
        </Select>
        <Select
          value={filters.status}
          onChange={setFilter('status')}
          fullWidth={false}
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          <option value="success">Success</option>
          <option value="failed">Failed</option>
          <option value="rolled_back">Rolled back</option>
        </Select>
      </div>

      {query.isError && <ErrorState error={query.error} onRetry={() => query.refetch()} />}
      {query.isPending && <Spinner label="Loading deployments" showLabel />}

      {query.data &&
        (query.data.data.length === 0 ? (
          <EmptyState
            icon={Rocket}
            title="No deployments recorded"
            description={
              services.length === 0
                ? 'Add a service first - a deployment always belongs to one.'
                : 'Record a deployment to start measuring frequency and lead time.'
            }
            action={
              services.length > 0 ? (
                <Button onClick={() => setEditing({})}>
                  <Plus className="size-4" aria-hidden />
                  Record deployment
                </Button>
              ) : null
            }
          />
        ) : (
          <>
            <Table
              caption="Deployments"
              headers={[
                { label: 'Version' },
                { label: 'Service' },
                { label: 'Environment' },
                { label: 'Status' },
                { label: 'Lead time', align: 'right' },
                { label: 'Deployed', align: 'right' },
                { label: '', key: 'actions', align: 'right' },
              ]}
            >
              {query.data.data.map((deployment) => (
                <tr key={deployment.id} className="hover:bg-raised/40">
                  <Td>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-ink">{deployment.version}</span>
                      {deployment.isRollback && (
                        <span
                          className="inline-flex items-center gap-1 text-xs text-serious"
                          title={
                            deployment.rollbackOf
                              ? `Reverts ${deployment.rollbackOf.version}`
                              : 'Rollback'
                          }
                        >
                          <Undo2 className="size-3" aria-hidden />
                          rollback
                        </span>
                      )}
                    </div>
                    {deployment.commitSha && (
                      <span className="font-mono text-xs text-muted">{deployment.commitSha}</span>
                    )}
                  </Td>
                  <Td className="text-ink-2">{deployment.service?.name ?? '—'}</Td>
                  <Td className="text-ink-2">{deployment.environment}</Td>
                  <Td>
                    <DeploymentStatusPill status={deployment.status} />
                  </Td>
                  <Td align="right" className="tabular text-ink-2">
                    {formatDuration(deployment.leadTimeMs)}
                  </Td>
                  <Td
                    align="right"
                    className="text-ink-2"
                    title={formatDateTime(deployment.deployedAt)}
                  >
                    {formatRelative(deployment.deployedAt)}
                  </Td>
                  <Td align="right">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        onClick={() => setEditing(deployment)}
                        aria-label={`Edit ${deployment.version}`}
                      >
                        <Pencil className="size-4" aria-hidden />
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => setDeleting(deployment)}
                        aria-label={`Delete ${deployment.version}`}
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
        <DeploymentFormModal
          deployment={editing}
          services={services}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <DeleteDeploymentModal deployment={deleting} onClose={() => setDeleting(null)} />
      )}
    </div>
  );
}

function DeploymentFormModal({ deployment, services, onClose }) {
  const isEdit = Boolean(deployment.id);
  const create = useCreateDeployment();
  const update = useUpdateDeployment();
  const mutation = isEdit ? update : create;

  const [form, setForm] = useState(() => ({
    service: deployment.service?.id ?? deployment.service ?? services[0]?.id ?? '',
    version: deployment.version ?? '',
    environment: deployment.environment ?? 'production',
    status: deployment.status ?? 'success',
    commitSha: deployment.commitSha ?? '',
    // Default to a two-hour-old commit so the form is valid as it opens and
    // the resulting lead time is plausible rather than zero.
    firstCommitAt: toLocalInputValue(
      deployment.firstCommitAt ?? new Date(Date.now() - 2 * 60 * 60 * 1000),
    ),
    deployedAt: toLocalInputValue(deployment.deployedAt ?? new Date()),
    rollbackOf: deployment.rollbackOf?.id ?? '',
    notes: deployment.notes ?? '',
  }));

  // Only deployments of the selected service can be rolled back, which is
  // what the API enforces too.
  const rollbackCandidates = useDeployments(
    { service: form.service, limit: 50 },
    { enabled: Boolean(form.service) },
  );

  const error = mutation.error;
  const fieldErrors = error instanceof ApiError ? error.fieldErrors : {};
  const change = (key) => (event) => setForm({ ...form, [key]: event.target.value });

  const handleSubmit = async (event) => {
    event.preventDefault();
    const payload = {
      version: form.version,
      environment: form.environment,
      status: form.status,
      commitSha: form.commitSha,
      firstCommitAt: fromLocalInputValue(form.firstCommitAt),
      deployedAt: fromLocalInputValue(form.deployedAt),
      rollbackOf: form.rollbackOf || null,
      notes: form.notes,
    };

    try {
      if (isEdit) await mutation.mutateAsync({ id: deployment.id, ...payload });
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
      title={isEdit ? `Edit ${deployment.version}` : 'Record a deployment'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} type="button">
            Cancel
          </Button>
          <Button type="submit" form="deployment-form" disabled={mutation.isPending}>
            {mutation.isPending ? 'Saving…' : isEdit ? 'Save changes' : 'Record deployment'}
          </Button>
        </>
      }
    >
      <form id="deployment-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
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

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Version" error={fieldErrors.version} required>
            {(props) => (
              <TextInput
                {...props}
                value={form.version}
                onChange={change('version')}
                placeholder="v2.4.0"
                required
              />
            )}
          </Field>

          <Field label="Commit SHA" error={fieldErrors.commitSha} hint="7-40 hex characters.">
            {(props) => (
              <TextInput
                {...props}
                value={form.commitSha}
                onChange={change('commitSha')}
                placeholder="a1b2c3d"
                className="font-mono"
              />
            )}
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Environment" error={fieldErrors.environment}>
            {(props) => (
              <Select {...props} value={form.environment} onChange={change('environment')}>
                <option value="production">Production</option>
                <option value="staging">Staging</option>
                <option value="development">Development</option>
              </Select>
            )}
          </Field>

          <Field label="Status" error={fieldErrors.status}>
            {(props) => (
              <Select {...props} value={form.status} onChange={change('status')}>
                <option value="success">Success</option>
                <option value="failed">Failed</option>
                <option value="rolled_back">Rolled back</option>
              </Select>
            )}
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Earliest commit"
            error={fieldErrors.firstCommitAt}
            hint="When the oldest commit in this release was written."
            required
          >
            {(props) => (
              <TextInput
                {...props}
                type="datetime-local"
                value={form.firstCommitAt}
                onChange={change('firstCommitAt')}
                required
              />
            )}
          </Field>

          <Field label="Deployed at" error={fieldErrors.deployedAt}>
            {(props) => (
              <TextInput
                {...props}
                type="datetime-local"
                value={form.deployedAt}
                onChange={change('deployedAt')}
              />
            )}
          </Field>
        </div>

        <Field
          label="Rolls back"
          error={fieldErrors.rollbackOf}
          hint="Optional. Only releases of the same service can be listed."
        >
          {(props) => (
            <Select {...props} value={form.rollbackOf} onChange={change('rollbackOf')}>
              <option value="">Not a rollback</option>
              {(rollbackCandidates.data?.data ?? [])
                .filter((candidate) => candidate.id !== deployment.id)
                .map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.version} · {formatDateTime(candidate.deployedAt)}
                  </option>
                ))}
            </Select>
          )}
        </Field>

        <Field label="Notes" error={fieldErrors.notes}>
          {(props) => (
            <TextArea
              {...props}
              rows={2}
              value={form.notes}
              onChange={change('notes')}
              placeholder="Anything worth remembering about this release."
            />
          )}
        </Field>
      </form>
    </Modal>
  );
}

function DeleteDeploymentModal({ deployment, onClose }) {
  const remove = useDeleteDeployment();

  const handleDelete = async () => {
    try {
      await remove.mutateAsync({ id: deployment.id });
      onClose();
    } catch {
      /* rendered below */
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Delete ${deployment.version}?`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} type="button">
            Cancel
          </Button>
          <Button variant="danger" onClick={handleDelete} disabled={remove.isPending}>
            {remove.isPending ? 'Deleting…' : 'Delete deployment'}
          </Button>
        </>
      }
    >
      {remove.error ? (
        <ErrorState error={remove.error} />
      ) : (
        <p className="text-sm text-ink-2">
          Incidents blamed on this deployment are kept - they just stop being attributed to it, so
          your change failure rate will change.
        </p>
      )}
    </Modal>
  );
}
