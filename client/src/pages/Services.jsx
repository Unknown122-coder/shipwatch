import { useState } from 'react';
import { ExternalLink, Pencil, Plus, Server, Trash2 } from 'lucide-react';
import { ApiError } from '../api/client.js';
import {
  useCreateService,
  useDeleteService,
  useServices,
  useUpdateService,
} from '../hooks/queries.js';
import { Button, Field, Select, TextArea, TextInput } from '../components/Field.jsx';
import { Modal } from '../components/Modal.jsx';
import { Pagination, Table, Td } from '../components/Table.jsx';
import { TierPill } from '../components/Pill.jsx';
import { EmptyState, ErrorState } from '../components/States.jsx';
import { Spinner } from '../components/Spinner.jsx';
import { formatRelative } from '../lib/format.js';

const EMPTY_FORM = {
  name: '',
  key: '',
  team: '',
  tier: 'standard',
  description: '',
  repoUrl: '',
};

export function ServicesPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [tier, setTier] = useState('');
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const query = useServices({ page, limit: 10, search, tier });

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">Services</h1>
          <p className="mt-1 text-sm text-ink-2">
            The things you deploy. Deployments and incidents are recorded against them.
          </p>
        </div>
        <Button onClick={() => setEditing({ ...EMPTY_FORM })}>
          <Plus className="size-4" aria-hidden />
          Add service
        </Button>
      </header>

      <div className="flex flex-wrap gap-2">
        <TextInput
          placeholder="Search name, key or team"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          className="max-w-xs"
          aria-label="Search services"
        />
        <Select
          value={tier}
          onChange={(event) => {
            setTier(event.target.value);
            setPage(1);
          }}
          fullWidth={false}
          aria-label="Filter by tier"
        >
          <option value="">All tiers</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="standard">Standard</option>
        </Select>
      </div>

      {query.isError && <ErrorState error={query.error} onRetry={() => query.refetch()} />}
      {query.isPending && <Spinner label="Loading services" showLabel />}

      {query.data &&
        (query.data.data.length === 0 ? (
          <EmptyState
            icon={Server}
            title={search || tier ? 'No services match those filters' : 'No services yet'}
            description={
              search || tier
                ? 'Clear the filters to see everything.'
                : 'Add the first service you deploy to start measuring.'
            }
            action={
              !search && !tier ? (
                <Button onClick={() => setEditing({ ...EMPTY_FORM })}>
                  <Plus className="size-4" aria-hidden />
                  Add service
                </Button>
              ) : null
            }
          />
        ) : (
          <>
            <Table
              caption="Services"
              headers={[
                { label: 'Name' },
                { label: 'Team' },
                { label: 'Tier' },
                { label: 'Repository' },
                { label: 'Added', align: 'right' },
                { label: '', key: 'actions', align: 'right' },
              ]}
            >
              {query.data.data.map((service) => (
                <tr key={service.id} className="hover:bg-raised/40">
                  <Td>
                    <p className="font-medium text-ink">{service.name}</p>
                    <p className="font-mono text-xs text-muted">{service.key}</p>
                    {service.description && (
                      <p className="mt-0.5 max-w-sm text-xs text-ink-2">{service.description}</p>
                    )}
                  </Td>
                  <Td className="text-ink-2">{service.team || '—'}</Td>
                  <Td>
                    <TierPill tier={service.tier} />
                  </Td>
                  <Td>
                    {service.repoUrl ? (
                      <a
                        href={service.repoUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex items-center gap-1 text-series-1 hover:underline"
                      >
                        Repo
                        <ExternalLink className="size-3" aria-hidden />
                      </a>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </Td>
                  <Td align="right" className="text-ink-2">
                    {formatRelative(service.createdAt)}
                  </Td>
                  <Td align="right">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        onClick={() => setEditing(service)}
                        aria-label={`Edit ${service.name}`}
                      >
                        <Pencil className="size-4" aria-hidden />
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => setDeleting(service)}
                        aria-label={`Delete ${service.name}`}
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

      {editing && <ServiceFormModal service={editing} onClose={() => setEditing(null)} />}
      {deleting && <DeleteServiceModal service={deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
}

/** Create and edit share a form: the only difference is which mutation runs. */
function ServiceFormModal({ service, onClose }) {
  const isEdit = Boolean(service.id);
  const create = useCreateService();
  const update = useUpdateService();
  const mutation = isEdit ? update : create;

  const [form, setForm] = useState({
    name: service.name ?? '',
    key: service.key ?? '',
    team: service.team ?? '',
    tier: service.tier ?? 'standard',
    description: service.description ?? '',
    repoUrl: service.repoUrl ?? '',
  });

  const error = mutation.error;
  const fieldErrors = error instanceof ApiError ? error.fieldErrors : {};
  const update_ = (key) => (event) => setForm({ ...form, [key]: event.target.value });

  const handleSubmit = async (event) => {
    event.preventDefault();
    const payload = {
      name: form.name,
      team: form.team,
      tier: form.tier,
      description: form.description,
      repoUrl: form.repoUrl,
      // An empty key means "derive it from the name" on create, but on edit
      // it would be rejected, so it is only sent when the user typed one.
      ...(form.key ? { key: form.key } : {}),
    };

    try {
      await (isEdit
        ? mutation.mutateAsync({ id: service.id, ...payload })
        : mutation.mutateAsync(payload));
      onClose();
    } catch {
      // Error state is rendered from the mutation below.
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={isEdit ? `Edit ${service.name}` : 'Add a service'}
      description={isEdit ? undefined : 'Only the name is required.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} type="button">
            Cancel
          </Button>
          <Button type="submit" form="service-form" disabled={mutation.isPending}>
            {mutation.isPending ? 'Saving…' : isEdit ? 'Save changes' : 'Add service'}
          </Button>
        </>
      }
    >
      <form id="service-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && Object.keys(fieldErrors).length === 0 && <ErrorState error={error} />}

        <Field label="Name" error={fieldErrors.name} required>
          {(props) => (
            <TextInput
              {...props}
              value={form.name}
              onChange={update_('name')}
              placeholder="Payments API"
              required
            />
          )}
        </Field>

        <Field
          label="Key"
          error={fieldErrors.key}
          hint="Lowercase letters, numbers and hyphens. Left blank, it is derived from the name."
        >
          {(props) => (
            <TextInput
              {...props}
              value={form.key}
              onChange={update_('key')}
              placeholder="payments-api"
            />
          )}
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Team" error={fieldErrors.team}>
            {(props) => (
              <TextInput
                {...props}
                value={form.team}
                onChange={update_('team')}
                placeholder="Core Platform"
              />
            )}
          </Field>

          <Field label="Tier" error={fieldErrors.tier}>
            {(props) => (
              <Select {...props} value={form.tier} onChange={update_('tier')}>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="standard">Standard</option>
              </Select>
            )}
          </Field>
        </div>

        <Field label="Repository URL" error={fieldErrors.repoUrl}>
          {(props) => (
            <TextInput
              {...props}
              value={form.repoUrl}
              onChange={update_('repoUrl')}
              placeholder="https://github.com/org/repo"
            />
          )}
        </Field>

        <Field label="Description" error={fieldErrors.description}>
          {(props) => (
            <TextArea
              {...props}
              rows={3}
              value={form.description}
              onChange={update_('description')}
              placeholder="What this service does."
            />
          )}
        </Field>
      </form>
    </Modal>
  );
}

/**
 * Delete confirmation.
 *
 * The API refuses to delete a service that still has deployments or incidents
 * and says how many. Rather than hiding that, the dialog surfaces the refusal
 * and offers the explicit cascade as a second, clearly-labelled step.
 */
function DeleteServiceModal({ service, onClose }) {
  const remove = useDeleteService();
  const conflict = remove.error instanceof ApiError && remove.error.status === 409;

  const handleDelete = async (force) => {
    try {
      await remove.mutateAsync({ id: service.id, force });
      onClose();
    } catch {
      /* rendered below */
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Delete ${service.name}?`}
      description="This cannot be undone."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} type="button">
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => handleDelete(conflict)}
            disabled={remove.isPending}
          >
            {remove.isPending
              ? 'Deleting…'
              : conflict
                ? 'Delete service and its history'
                : 'Delete service'}
          </Button>
        </>
      }
    >
      {remove.error ? (
        <ErrorState error={remove.error} />
      ) : (
        <p className="text-sm text-ink-2">
          Deployments and incidents recorded against{' '}
          <span className="text-ink">{service.name}</span> will block the delete unless you confirm
          removing them too.
        </p>
      )}
    </Modal>
  );
}
