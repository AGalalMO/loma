'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/icons';
import { Button } from '@/components/ui';
import { useI18n } from '@/lib/i18n/provider';

/**
 * Shows a new login's generated password to HR, this one time: the server keeps only its hash.
 * Closing needs the button (not Esc or a click outside), so it isn't dismissed by accident.
 */
export function LoginCreatedDialog({
  login,
  onClose,
}: {
  login: { email: string; password: string } | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (login && !dialog.open) dialog.showModal();
    if (!login && dialog.open) dialog.close();
  }, [login]);

  const copy = async () => {
    if (!login) return;
    await navigator.clipboard.writeText(`${login.email}\n${login.password}`);
    setCopied(true);
  };

  return (
    <dialog
      ref={ref}
      onCancel={(event) => event.preventDefault()}
      aria-labelledby="login-created-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl bg-surface p-0 text-ink shadow-2xl"
    >
      {login && (
        <div className="flex flex-col gap-5 p-6">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-success-soft text-success">
              <Icon name="key" size={20} />
            </span>
            <div>
              <h2 id="login-created-title" className="text-title font-semibold">
                {t('employees.loginCreatedTitle')}
              </h2>
              <p className="mt-1 text-sm text-ink-2">{t('employees.loginCreatedBody')}</p>
            </div>
          </div>
          <dl className="flex flex-col gap-3 rounded-xl border border-line bg-surface-low p-4">
            <div>
              <dt className="text-label font-medium text-ink-2">{t('employees.loginEmail')}</dt>
              <dd className="mt-0.5 font-mono text-[13px] break-all" dir="ltr">
                {login.email}
              </dd>
            </div>
            <div>
              <dt className="text-label font-medium text-ink-2">{t('employees.loginPassword')}</dt>
              <dd className="mt-0.5 font-mono text-lg tracking-wider select-all" dir="ltr">
                {login.password}
              </dd>
            </div>
          </dl>
          <p className="flex items-start gap-2 text-[13px] text-warning-on-soft">
            <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
            {t('employees.loginCreatedWarning')}
          </p>
          <div className="flex justify-end gap-3">
            <Button variant="secondary" icon={copied ? 'check' : 'download'} onClick={copy}>
              {copied ? t('employees.copied') : t('employees.copy')}
            </Button>
            <Button
              onClick={() => {
                setCopied(false);
                onClose();
              }}
            >
              {t('employees.savedIt')}
            </Button>
          </div>
        </div>
      )}
    </dialog>
  );
}
