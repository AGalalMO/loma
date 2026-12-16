'use client';

import { useEffect, useRef, type FormEventHandler, type ReactNode } from 'react';
import { useI18n } from '@/lib/i18n/provider';
import { IconButton } from './Button';

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  /** Wider for forms with two columns or long lists. */
  size?: 'md' | 'lg';
  /** A `DrawerForm` (or `DrawerBody`), rendered only while open, so each opening starts fresh. */
  children: ReactNode;
}

/**
 * Every create and edit form opens here: a panel the full height of the screen, on the side
 * text ends (right in English, left in Arabic). A native <dialog>, so Esc closes it, focus stays
 * inside it, and what's behind can't be clicked.
 */
export function Drawer({ open, onClose, title, description, size = 'md', children }: DrawerProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useI18n();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      // Esc: let the parent decide, so its state stays the source of truth.
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // A click on the backdrop (the dialog element itself, outside the panel) closes it.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      aria-labelledby="drawer-title"
      className={`drawer m-0 ms-auto h-dvh max-h-none w-full border-s border-line bg-surface p-0 text-ink shadow-xl ${size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-[480px]'}`}
    >
      {open && (
        <div className="flex h-full flex-col">
          <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
            <div className="min-w-0">
              <h2 id="drawer-title" className="text-title font-semibold">
                {title}
              </h2>
              {description && <p className="mt-0.5 truncate text-[13px] text-ink-2">{description}</p>}
            </div>
            <IconButton icon="x" label={t('common.close')} onClick={onClose} />
          </header>
          {children}
        </div>
      )}
    </dialog>
  );
}

/** The drawer's content as a form: fields scroll, the buttons stay in view at the bottom. */
export function DrawerForm({
  onSubmit,
  footer,
  children,
}: {
  onSubmit: FormEventHandler<HTMLFormElement>;
  footer: ReactNode;
  children: ReactNode;
}) {
  return (
    <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto p-6">{children}</div>
      <footer className="flex justify-end gap-3 border-t border-line bg-surface-low px-6 py-4">{footer}</footer>
    </form>
  );
}

/** The drawer's content when it isn't a form. */
export function DrawerBody({ footer, children }: { footer?: ReactNode; children: ReactNode }) {
  if (!footer) return <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
      <footer className="flex justify-end gap-3 border-t border-line bg-surface-low px-6 py-4">{footer}</footer>
    </div>
  );
}
