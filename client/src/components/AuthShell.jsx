import { Link } from 'react-router-dom';
import { Rocket } from 'lucide-react';

/** Centred card used by both the sign-in and sign-up screens. */
export function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <Link to="/" className="mb-6 flex items-center justify-center gap-2">
          <span className="grid size-9 place-items-center rounded-md bg-series-1/15 text-series-1">
            <Rocket className="size-5" aria-hidden />
          </span>
          <span className="text-lg font-semibold tracking-tight text-ink">ShipWatch</span>
        </Link>

        <div className="rounded-xl border border-line bg-surface p-6">
          <h1 className="text-lg font-semibold text-ink">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-ink-2">{subtitle}</p>}
          <div className="mt-5">{children}</div>
        </div>

        {footer && <div className="mt-4 text-center text-sm text-ink-2">{footer}</div>}
      </div>
    </div>
  );
}
