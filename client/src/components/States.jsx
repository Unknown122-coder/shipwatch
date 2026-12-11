import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';
import { ApiError } from '../api/client.js';

/**
 * Shown when a query fails.
 *
 * The server's message is displayed as-is - it is written to be read by a
 * user ("from must be before to", "Service not found") - and field-level
 * details are listed underneath when the API supplied them.
 */
export function ErrorState({ error, onRetry, className = '' }) {
  const details = error instanceof ApiError ? error.details : [];

  return (
    <div
      className={`rounded-lg border border-critical/40 bg-critical/10 p-4 ${className}`}
      role="alert"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-critical" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-ink">{error?.message ?? 'Something went wrong'}</p>
          {details.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm text-ink-2">
              {details.map((detail) => (
                <li key={`${detail.field}-${detail.message}`}>
                  <span className="font-mono text-xs text-muted">{detail.field}</span>{' '}
                  {detail.message}
                </li>
              ))}
            </ul>
          )}
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 inline-flex items-center gap-2 rounded-md border border-line bg-raised px-3 py-1.5 text-sm text-ink hover:border-muted"
            >
              <RefreshCw className="size-4" aria-hidden />
              Try again
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Shown when a list is legitimately empty, with the action that fills it. */
export function EmptyState({ title, description, action, icon: Icon = Inbox }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-line px-6 py-12 text-center">
      <Icon className="size-8 text-muted" aria-hidden />
      <p className="mt-3 font-medium text-ink">{title}</p>
      {description && <p className="mt-1 max-w-md text-sm text-ink-2">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
