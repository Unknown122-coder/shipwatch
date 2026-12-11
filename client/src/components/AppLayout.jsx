import { NavLink, Outlet } from 'react-router-dom';
import { Activity, GaugeCircle, LogOut, Rocket, Server } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider.jsx';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: GaugeCircle, end: true },
  { to: '/services', label: 'Services', icon: Server },
  { to: '/deployments', label: 'Deployments', icon: Rocket },
  { to: '/incidents', label: 'Incidents', icon: Activity },
];

/** Shell around every authenticated page: branding, navigation, account. */
export function AppLayout() {
  const { user, signOut } = useAuth();

  return (
    <div className="min-h-screen bg-plane">
      <header className="sticky top-0 z-10 border-b border-line bg-plane/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-md bg-series-1/15 text-series-1">
              <Rocket className="size-4" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-semibold tracking-tight text-ink">ShipWatch</p>
              <p className="text-[11px] text-muted">Delivery metrics</p>
            </div>
          </div>

          <nav aria-label="Main" className="order-3 w-full sm:order-none sm:w-auto">
            <ul className="flex gap-1">
              {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    className={({ isActive }) =>
                      `flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors ${
                        isActive
                          ? 'bg-raised text-ink'
                          : 'text-ink-2 hover:bg-raised/60 hover:text-ink'
                      }`
                    }
                  >
                    <Icon className="size-4" aria-hidden />
                    {label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>

          <div className="ml-auto flex items-center gap-3">
            <div className="text-right">
              <p className="text-sm text-ink">{user?.name}</p>
              <p className="text-[11px] text-muted">{user?.email}</p>
            </div>
            <button
              type="button"
              onClick={signOut}
              className="flex items-center gap-2 rounded-md border border-line px-2.5 py-1.5 text-sm text-ink-2 hover:border-muted hover:text-ink"
            >
              <LogOut className="size-4" aria-hidden />
              <span className="sr-only sm:not-sr-only">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
