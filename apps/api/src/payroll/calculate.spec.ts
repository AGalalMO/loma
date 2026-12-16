import { describe, expect, it } from 'vitest';
import { annualTax, calculatePay, DEFAULT_PAYROLL_SETTINGS } from './calculate.js';

const base = {
  settings: DEFAULT_PAYROLL_SETTINGS,
  basicSalary: 10000,
  items: [],
  paidDays: 30,
  monthDays: 30,
  absenceDays: 0,
  unpaidLeaveDays: 0,
  lateMinutes: 0,
};

describe('annualTax', () => {
  it('taxes each bracket at its rate', () => {
    expect(annualTax(40000, DEFAULT_PAYROLL_SETTINGS.taxBrackets)).toBe(0);
    expect(annualTax(55000, DEFAULT_PAYROLL_SETTINGS.taxBrackets)).toBe(1500);
    expect(annualTax(60000, DEFAULT_PAYROLL_SETTINGS.taxBrackets)).toBe(2250);
  });
});

describe('calculatePay', () => {
  it('charges insurance and tax on a full month', () => {
    const pay = calculatePay(base);
    expect(pay.gross).toBe(10000);
    expect(pay.employeeInsurance).toBe(1100);
    // (10000 − 1100) × 12 − 20000 = 86800 → 0 + 1500 + 2250 + 3360 = 7110 / 12
    expect(pay.tax).toBe(592.5);
    expect(pay.net).toBe(10000 - 1100 - 592.5);
  });

  it('prorates a joiner and never prorates one-offs', () => {
    const pay = calculatePay({
      ...base,
      paidDays: 15,
      items: [{ name: 'Bonus', kind: 'earning', amount: 500, taxable: true, insurable: false, oneOff: true }],
    });
    expect(pay.earnings).toEqual([
      { name: 'Basic salary', amount: 5000 },
      { name: 'Bonus', amount: 500 },
    ]);
  });

  it('charges unpaid leave at the daily rate', () => {
    const pay = calculatePay({ ...base, unpaidLeaveDays: 3 });
    expect(pay.deductions.find((d) => d.name === 'Unpaid leave')?.amount).toBe(1000);
  });
});
