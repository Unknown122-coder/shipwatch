import { useId } from 'react';

const controlClasses =
  'rounded-md border border-line bg-plane px-3 py-2 text-sm text-ink placeholder:text-muted ' +
  'focus:border-series-1 focus:outline-none disabled:opacity-60 aria-invalid:border-critical';

/**
 * Width is a prop, not a class the caller overrides.
 *
 * Tailwind resolves `w-full w-auto` by stylesheet order, not by the order the
 * classes appear in the attribute, so passing `className="w-auto"` to a
 * control that already carried `w-full` silently did nothing. Form controls
 * fill their field; filter controls size to their content.
 */
const widthClass = (fullWidth) => (fullWidth ? 'w-full' : 'w-auto');

/**
 * Labelled form control with inline validation message.
 *
 * The error is wired up with `aria-describedby` and `aria-invalid` so it is
 * announced rather than only shown in red - the same messages the API returns
 * in `error.details` are rendered here (see ApiError.fieldErrors).
 */
export function Field({ label, error, hint, children, required = false }) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink-2">
        {label}
        {required && <span className="ml-1 text-critical">*</span>}
      </label>
      {children({ id, describedBy, invalid: Boolean(error) })}
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-xs text-critical">
          {error}
        </p>
      )}
    </div>
  );
}

export function TextInput({
  id,
  describedBy,
  invalid,
  fullWidth = true,
  className = '',
  ...props
}) {
  return (
    <input
      id={id}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      className={`${controlClasses} ${widthClass(fullWidth)} ${className}`}
      {...props}
    />
  );
}

export function TextArea({ id, describedBy, invalid, fullWidth = true, className = '', ...props }) {
  return (
    <textarea
      id={id}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      className={`${controlClasses} ${widthClass(fullWidth)} resize-y ${className}`}
      {...props}
    />
  );
}

export function Select({
  id,
  describedBy,
  invalid,
  fullWidth = true,
  className = '',
  children,
  ...props
}) {
  return (
    <select
      id={id}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      className={`${controlClasses} ${widthClass(fullWidth)} ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}

/** Primary / secondary / danger button, so sizing stays consistent. */
export function Button({ variant = 'primary', className = '', children, ...props }) {
  const variants = {
    primary: 'bg-series-1 text-white hover:bg-series-1/85 border-transparent',
    secondary: 'bg-raised text-ink border-line hover:border-muted',
    danger: 'bg-critical/15 text-critical border-critical/50 hover:bg-critical/25',
    ghost: 'bg-transparent text-ink-2 border-transparent hover:text-ink hover:bg-raised',
  };

  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
