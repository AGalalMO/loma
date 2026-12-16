'use client';

import type { ScorecardDto } from '@hrms/shared';
import { Badge } from '@/components/ui';
import { useI18n } from '@/lib/i18n/provider';

const REC_TONE = { strong_yes: 'success', yes: 'success', no: 'danger', strong_no: 'danger' } as const;

/** Each panelist's scorecard, or that it's pending / hidden until one's own is in. */
export function Scorecards({ panel }: { panel: ScorecardDto[] }) {
  const { t } = useI18n();
  return (
    <ul className="mt-3 flex flex-col gap-2 border-t border-line pt-3">
      {panel.map((p) => (
        <li key={p.interviewerId} className="text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{p.interviewerName}</span>
            {!p.submittedAt ? (
              <Badge>{t('recruitment.scorePending')}</Badge>
            ) : p.recommendation ? (
              <>
                <span className="text-warning" aria-label={t('recruitment.rating')}>
                  {'★'.repeat(p.rating ?? 0)}
                  <span className="text-ink-3">{'★'.repeat(5 - (p.rating ?? 0))}</span>
                </span>
                <Badge tone={REC_TONE[p.recommendation]}>{t(`recruitment.recommendations.${p.recommendation}`)}</Badge>
              </>
            ) : (
              <Badge>{t('recruitment.scoreHidden')}</Badge>
            )}
          </div>
          {p.strengths && <p className="mt-1 whitespace-pre-line text-ink-2">+ {p.strengths}</p>}
          {p.concerns && <p className="mt-1 whitespace-pre-line text-ink-2">− {p.concerns}</p>}
        </li>
      ))}
    </ul>
  );
}
