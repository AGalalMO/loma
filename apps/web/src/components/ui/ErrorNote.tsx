/** A form's error, announced to screen readers when it appears. */
export function ErrorNote({ error }: { error: string | null | undefined }) {
  return error ? (
    <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
      {error}
    </p>
  ) : null;
}
