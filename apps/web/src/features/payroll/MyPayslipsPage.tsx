'use client';

import type { PayslipDto } from '@hrms/shared';
import { useState } from 'react';
import { Drawer, DrawerBody, PageHeader, Table, type Column } from '@/components/ui';
import { useI18n } from '@/lib/i18n/provider';
import { fmtMoney, fmtMonth, useMyPayslips } from './api';
import { PayslipView } from './PayslipView';

export function MyPayslipsPage() {
  const { t, locale } = useI18n();
  const slips = useMyPayslips();
  const [open, setOpen] = useState<PayslipDto | null>(null);

  const columns: Column<PayslipDto>[] = [
    { key: 'month', header: t('payroll.month'), cell: (s) => <span className="font-medium">{fmtMonth(s.month, locale)}</span> },
    { key: 'gross', header: t('payroll.gross'), cell: (s) => <span className="tabular-nums">{fmtMoney(s.gross, s.currency, locale)}</span> },
    {
      key: 'deductions',
      header: t('payroll.deductions'),
      cell: (s) => <span className="tabular-nums">{fmtMoney(s.totalDeductions, s.currency, locale)}</span>,
    },
    { key: 'net', header: t('payroll.net'), cell: (s) => <span className="font-medium tabular-nums">{fmtMoney(s.net, s.currency, locale)}</span> },
  ];

  return (
    <>
      <PageHeader title={t('payroll.myPayslips')} description={t('payroll.myPayslipsHint')} />
      <Table
        columns={columns}
        rows={slips.data}
        rowKey={(s) => s.id}
        onRowClick={setOpen}
        loading={slips.isPending}
        error={slips.isError}
        onRetry={() => slips.refetch()}
      />
      <Drawer open={!!open} onClose={() => setOpen(null)} title={t('payroll.payslip')} size="lg">
        {open && (
          <DrawerBody>
            <PayslipView slip={open} />
          </DrawerBody>
        )}
      </Drawer>
    </>
  );
}
