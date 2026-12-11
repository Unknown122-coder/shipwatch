import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../api/client.js';
import { useAuth } from '../auth/AuthProvider.jsx';
import { AuthShell } from '../components/AuthShell.jsx';
import { Button, Field, TextInput } from '../components/Field.jsx';
import { ErrorState } from '../components/States.jsx';

export function SignUp() {
  const { signUp } = useAuth();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const fieldErrors = error instanceof ApiError ? error.fieldErrors : {};

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await signUp(form);
    } catch (caught) {
      setError(caught);
      setSubmitting(false);
    }
  };

  const update = (key) => (event) => setForm({ ...form, [key]: event.target.value });

  return (
    <AuthShell
      title="Create an account"
      subtitle="Each account gets its own services, deployments and metrics."
      footer={
        <>
          Already have one?{' '}
          <Link to="/sign-in" className="text-series-1 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && Object.keys(fieldErrors).length === 0 && <ErrorState error={error} />}

        <Field label="Name" error={fieldErrors.name} required>
          {(props) => (
            <TextInput
              {...props}
              autoComplete="name"
              placeholder="Akmal Khan"
              value={form.name}
              onChange={update('name')}
              required
            />
          )}
        </Field>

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

        <Field label="Password" error={fieldErrors.password} hint="At least 8 characters." required>
          {(props) => (
            <TextInput
              {...props}
              type="password"
              autoComplete="new-password"
              placeholder="••••••••"
              value={form.password}
              onChange={update('password')}
              required
            />
          )}
        </Field>

        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
    </AuthShell>
  );
}
