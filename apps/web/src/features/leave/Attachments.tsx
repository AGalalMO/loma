'use client';

import type { LeaveRequestDto } from '@hrms/shared';
import { useRef } from 'react';
import { Icon, Spinner } from '@/components/icons';
import { IconButton, useToast } from '@/components/ui';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import {
  ACCEPTED_FILES,
  MAX_FILE_BYTES,
  attachmentUrl,
  useRemoveAttachment,
  useUploadAttachment,
} from './api';

/** A request's documents as links; its employee can add and remove them while it's pending. */
export function Attachments({ request, editable }: { request: LeaveRequestDto; editable: boolean }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadAttachment();
  const remove = useRemoveAttachment();
  const canEdit = editable && request.status === 'pending';

  const onPick = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      toast(t('leave.fileTooBig'));
      return;
    }
    try {
      await upload.mutateAsync({ requestId: request.id, file });
      toast(t('leave.fileAdded'));
    } catch (caught) {
      toast(errorText(caught));
    }
    if (input.current) input.current.value = '';
  };

  return (
    <div className="flex flex-col gap-1">
      {request.attachments.map((file) => (
        <span key={file.id} className="inline-flex items-center gap-1 text-sm">
          <a
            href={attachmentUrl(request.id, file.id)}
            target="_blank"
            rel="noopener"
            className="inline-flex max-w-48 items-center gap-1 truncate text-brand hover:underline"
          >
            <Icon name="paperclip" size={14} />
            <span className="truncate">{file.fileName}</span>
          </a>
          {canEdit && (
            <IconButton
              icon="x"
              label={t('common.delete')}
              className="size-6"
              onClick={() => remove.mutate({ requestId: request.id, attachmentId: file.id })}
            />
          )}
        </span>
      ))}
      {request.leaveType.requiresDocument && request.attachments.length === 0 && (
        <span className="text-xs text-warning">{t('leave.documentMissing')}</span>
      )}
      {canEdit && request.attachments.length < 5 && (
        <>
          <input
            ref={input}
            type="file"
            accept={ACCEPTED_FILES}
            className="hidden"
            onChange={(event) => onPick(event.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="inline-flex items-center gap-1 text-xs text-ink-2 hover:text-ink"
          >
            {upload.isPending ? <Spinner size={12} /> : <Icon name="plus" size={12} />}
            {t('leave.attach')}
          </button>
        </>
      )}
    </div>
  );
}
