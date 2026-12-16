import type { PayrollSettingsDto, PayslipLine, TaxBracket } from '@hrms/shared';

/** Egypt-style starting point; every company edits its own. */
export const DEFAULT_PAYROLL_SETTINGS: PayrollSettingsDto = {
  currency: 'EGP',
  daysPerMonth: 30,
  employeeInsuranceRate: 11,
  employerInsuranceRate: 18.75,
  insurableMin: 2300,
  insurableMax: 14500,
  personalExemption: 20000,
  taxBrackets: [
    { upTo: 40000, rate: 0 },
    { upTo: 55000, rate: 10 },
    { upTo: 70000, rate: 15 },
    { upTo: 200000, rate: 20 },
    { upTo: 400000, rate: 22.5 },
    { upTo: 1200000, rate: 25 },
    { upTo: null, rate: 27.5 },
  ],
  deductAbsence: false,
  deductLateness: false,
  version: null,
};

export interface PayInput {
  settings: Pick<
    PayrollSettingsDto,
    | 'daysPerMonth'
    | 'employeeInsuranceRate'
    | 'employerInsuranceRate'
    | 'insurableMin'
    | 'insurableMax'
    | 'personalExemption'
    | 'taxBrackets'
    | 'deductAbsence'
    | 'deductLateness'
  >;
  basicSalary: number;
  /** Recurring components and one-off adjustments. One-offs are never prorated. */
  items: { name: string; kind: 'earning' | 'deduction'; amount: number; taxable: boolean; insurable: boolean; oneOff: boolean }[];
  /** Calendar days employed in the month, and the month's days. */
  paidDays: number;
  monthDays: number;
  absenceDays: number;
  unpaidLeaveDays: number;
  lateMinutes: number;
}

export interface PayResult {
  earnings: PayslipLine[];
  deductions: PayslipLine[];
  gross: number;
  employeeInsurance: number;
  employerInsurance: number;
  tax: number;
  totalDeductions: number;
  net: number;
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Annual tax on annual taxable income, bracket by bracket. */
export function annualTax(income: number, brackets: readonly TaxBracket[]): number {
  let tax = 0;
  let lower = 0;
  for (const { upTo, rate } of brackets) {
    if (income <= lower) break;
    const top = upTo === null ? income : Math.min(income, upTo);
    tax += ((top - lower) * rate) / 100;
    if (upTo === null) break;
    lower = upTo;
  }
  return tax;
}

/**
 * One employee's month. Joiners and leavers get the share of their recurring pay for the days employed.
 * Absence, unpaid leave and lateness are charged at the daily rate (basic ÷ days per month); social
 * insurance is on the clamped insurable salary; income tax is the annualised monthly taxable income
 * after insurance and the personal exemption, back to a month.
 */
export function calculatePay(input: PayInput): PayResult {
  const { settings } = input;
  const share = input.monthDays ? input.paidDays / input.monthDays : 0;
  const dailyRate = input.basicSalary / settings.daysPerMonth;

  const earnings: PayslipLine[] = [];
  const deductions: PayslipLine[] = [];
  let taxable = 0;
  let insurable = input.basicSalary;

  const basic = round2(input.basicSalary * share);
  earnings.push({ name: 'Basic salary', amount: basic });
  taxable += basic;

  const otherDeductions: PayslipLine[] = [];
  for (const item of input.items) {
    const amount = round2(item.oneOff ? item.amount : item.amount * share);
    if (amount <= 0) continue;
    if (item.kind === 'earning') {
      earnings.push({ name: item.name, amount });
      if (item.taxable) taxable += amount;
      if (item.insurable && !item.oneOff) insurable += item.amount;
    } else {
      otherDeductions.push({ name: item.name, amount });
    }
  }

  const charge = (name: string, amount: number) => {
    const value = round2(amount);
    if (value > 0) {
      deductions.push({ name, amount: value });
      taxable -= value;
    }
  };
  if (settings.deductAbsence) charge('Absence', input.absenceDays * dailyRate);
  charge('Unpaid leave', input.unpaidLeaveDays * dailyRate);
  if (settings.deductLateness) charge('Lateness', (input.lateMinutes * dailyRate) / (8 * 60));

  let employeeInsurance = 0;
  let employerInsurance = 0;
  if (input.paidDays > 0) {
    let base = insurable;
    if (settings.insurableMin != null) base = Math.max(base, settings.insurableMin);
    if (settings.insurableMax != null) base = Math.min(base, settings.insurableMax);
    employeeInsurance = round2((base * settings.employeeInsuranceRate) / 100);
    employerInsurance = round2((base * settings.employerInsuranceRate) / 100);
  }
  if (employeeInsurance > 0) deductions.push({ name: 'Social insurance', amount: employeeInsurance });
  taxable -= employeeInsurance;

  const annualTaxable = Math.max(0, taxable * 12 - settings.personalExemption);
  const tax = round2(annualTax(annualTaxable, settings.taxBrackets) / 12);
  if (tax > 0) deductions.push({ name: 'Income tax', amount: tax });

  deductions.push(...otherDeductions);
  const gross = round2(earnings.reduce((sum, line) => sum + line.amount, 0));
  const totalDeductions = round2(deductions.reduce((sum, line) => sum + line.amount, 0));
  return {
    earnings,
    deductions,
    gross,
    employeeInsurance,
    employerInsurance,
    tax,
    totalDeductions,
    net: round2(gross - totalDeductions),
  };
}
