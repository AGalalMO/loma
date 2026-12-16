import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { Icon } from '../icons';
import { cn } from './cn';

const control =
  'block w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-ink-3 ' +
  'focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand disabled:bg-surface-low disabled:text-ink-3 ' +
  'aria-invalid:border-danger aria-invalid:focus:ring-danger';

interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  className?: string;
  children: (props: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode;
}

/** A label, the control, then its hint or error, wired together for screen readers. */
export function Field({ label, hint, error, required, className, children }: FieldProps) {
  const id = useId();
  const noteId = `${id}-note`;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-label font-medium text-ink">
        {label}
        {required && <span className="text-danger ms-0.5">*</span>}
      </label>
      {children({
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': hint || error ? noteId : undefined,
      })}
      {(error || hint) && (
        <p id={noteId} className={cn('text-xs', error ? 'text-danger' : 'text-ink-3')}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

type Labelled = { label: ReactNode; hint?: ReactNode; error?: string; containerClassName?: string };

export function TextField({
  label,
  hint,
  error,
  required,
  containerClassName,
  className,
  ...props
}: Labelled & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Field label={label} hint={hint} error={error} required={required} className={containerClassName}>
      {(a11y) => (
        <input {...a11y} required={required} className={cn(control, 'h-10', className)} {...props} />
      )}
    </Field>
  );
}

export function TextAreaField({
  label,
  hint,
  error,
  required,
  containerClassName,
  className,
  ...props
}: Labelled & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Field label={label} hint={hint} error={error} required={required} className={containerClassName}>
      {(a11y) => (
        <textarea
          {...a11y}
          required={required}
          className={cn(control, 'min-h-20 py-2', className)}
          {...props}
        />
      )}
    </Field>
  );
}

/** A native select: keyboard, screen readers and mobile pickers work with no code. */
export function SelectField({
  label,
  hint,
  error,
  required,
  containerClassName,
  className,
  options,
  ...props
}: Labelled & SelectHTMLAttributes<HTMLSelectElement> & { options: { value: string; label: string }[] }) {
  return (
    <Field label={label} hint={hint} error={error} required={required} className={containerClassName}>
      {(a11y) => (
        <select {...a11y} required={required} className={cn(control, 'h-10 pe-8', className)} {...props}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function Checkbox({
  label,
  description,
  className,
  ...props
}: { label: ReactNode; description?: ReactNode } & Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-3 rounded-lg p-2 hover:bg-surface-low has-disabled:cursor-not-allowed has-disabled:opacity-60',
        className,
      )}
    >
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-brand" {...props} />
      <span className="flex flex-col">
        <span className="text-sm text-ink">{label}</span>
        {description && <span className="text-xs text-ink-3">{description}</span>}
      </span>
    </label>
  );
}

/** A label-less pill select for filter bars; `label` is read by screen readers. */
export function FilterSelect({
  label,
  options,
  className,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label: string; options: { value: string; label: string }[] }) {
  return (
    <select aria-label={label} title={label} className={cn(control, 'h-10 w-auto rounded-full pe-8', className)} {...props}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function SearchInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className={cn('relative w-full md:w-auto md:flex-1', className)}>
      <Icon name="search" size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-2" />
      <input type="search" className={cn(control, 'h-10 rounded-full ps-10')} {...props} />
    </div>
  );
}
