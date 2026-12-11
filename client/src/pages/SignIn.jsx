import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../api/client.js';
import { useAuth } from '../auth/AuthProvider.jsx';
import { AuthShell } from '../components/AuthShell.jsx';
import { Button, Field, TextInput } from '../components/Field.jsx';
import { ErrorState } from '../components/States.jsx';

export function SignIn() {
  const { signIn } = useAuth();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const fieldErrors = error instanceof ApiError ? error.fieldErrors : {};

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await signIn(form);
      // On success the router redirects; no state update needed here.
    } catch (caught) {
      setError(caught);
      setSubmitting(false);
    }
  };

  const update = (key) => (event) => setForm({ ...form, [key]: event.target.value });

  return (
    <AuthShell
      title="Sign in"
      subtitle="Track deployments, incidents and your four DORA metrics."
      footer={
        <>
          No account yet?{' '}
          <Link to="/sign-up" className="text-series-1 hover:underline">
            Create one
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {/* Field-level problems are shown on the inputs; anything else (bad
            credentials, server down) is shown here. */}
        {error && Object.keys(fieldErrors).length === 0 && <ErrorState error={error} />}

        <Field label="Email" error={fieldErrors.email} required>
          {(props) => (
            <TextInput
              {...props}
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={form.email}
              onChange={update('email')}
              required
            />
          )}
        </Field>

        <Field label="Password" error={fieldErrors.password} required>
          {(props) => (
            <TextInput
              {...props}
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              value={form.password}
              onChange={update('password')}
              required
            />
          )}
        </Field>

        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      <p className="mt-4 rounded-md border border-line bg-plane px-3 py-2 text-xs text-muted">
        Seeded demo account: <span className="text-ink-2">demo@shipwatch.dev</span> /{' '}
        <span className="text-ink-2">demo-password</span>
      </p>
    </AuthShell>
  );
}
