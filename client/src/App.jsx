import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthProvider.jsx';
import { AppLayout } from './components/AppLayout.jsx';
import { Spinner } from './components/Spinner.jsx';
import { Dashboard } from './pages/Dashboard.jsx';
import { ServicesPage } from './pages/Services.jsx';
import { DeploymentsPage } from './pages/Deployments.jsx';
import { IncidentsPage } from './pages/Incidents.jsx';
import { SignIn } from './pages/SignIn.jsx';
import { SignUp } from './pages/SignUp.jsx';

/**
 * Gate for the authenticated part of the app.
 *
 * While a stored token is being verified it renders a spinner rather than
 * redirecting, otherwise every page reload would bounce the user to the login
 * screen before the check finished.
 */
function RequireAuth({ children }) {
  const { status } = useAuth();

  if (status === 'restoring') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner label="Restoring your session" />
      </div>
    );
  }

  return status === 'authenticated' ? children : <Navigate to="/sign-in" replace />;
}

/** Keeps a signed-in user away from the login and registration screens. */
function RequireAnonymous({ children }) {
  const { status } = useAuth();
  if (status === 'authenticated') return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route
        path="/sign-in"
        element={
          <RequireAnonymous>
            <SignIn />
          </RequireAnonymous>
        }
      />
      <Route
        path="/sign-up"
        element={
          <RequireAnonymous>
            <SignUp />
          </RequireAnonymous>
        }
      />

      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="services" element={<ServicesPage />} />
        <Route path="deployments" element={<DeploymentsPage />} />
        <Route path="incidents" element={<IncidentsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
