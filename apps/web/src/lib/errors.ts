'use client';

import { useCallback } from 'react';
import { ApiError } from './api';
import { useI18n } from './i18n/provider';

/**
 * The message to show for a failed call. Cases the app knows get a translated sentence; for the
 * rest the API's own message is shown (it explains the rule that was broken, e.g. a duplicate email).
 */
export function useErrorText() {
  const { t } = useI18n();
  return useCallback(
    (error: unknown): string => {
      if (!(error instanceof ApiError)) return t('errors.generic');
      if (error.status === 0) return t('errors.network');
      if (error.isVersionConflict) return t('errors.versionConflict');
      if (error.status === 401) return t('errors.sessionEnded');
      if (error.status === 403) return t('errors.forbidden');
      if (error.status === 429) return t('errors.tooMany');
      if (error.status >= 500) return t('errors.generic');
      return error.message || t('errors.generic');
    },
    [t],
  );
}
