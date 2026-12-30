import { round2 } from './format';
import { ALL_MONTHS, filledMonths, totalAndMean } from './yearColumns';
import type { YearBlockId, YearValues, YearViewData } from './yearView';

/*
 * « Indicateurs » of the Vue annuelle (spec 0060, RG32 to RG39): computed from the table (`yearView`) and always over the whole year,
 * whatever the filters of the table (RG36).
 */

export type UsageId = 'fix' | 'var' | 'cre' | 'sav' | 'left';

export interface Usage {
  id: UsageId;
  label: string;
  amount: number;
  /** Share of the year's income, in %; null without income. */
  pct: number | null;
}

export interface YearIndicators {
  income: { total: number | null; mean: number | null };
  expenses: { total: number | null; mean: number | null };
  savings: { total: number | null; pctOfIncome: number | null };
  /** Closing balance of the last filled month, and opening balance of the first one. */
  balance: { closing: number | null; opening: number | null };
  /** « Mois par mois »: the three bars of each month. */
  monthly: { income: YearValues; expenses: YearValues; savings: YearValues };
  /** « Emploi des revenus »; empty without data. */
  usage: Usage[];
  /** « Taux d'épargne par mois », in %; null for a month without data or without income (RG38). */
  rates: YearValues;
  /** Mean of the rates of the months that have one (RG39); null when none has. */
  meanRate: number | null;
}

export function yearIndicators(view: YearViewData): YearIndicators {
  const block = (id: YearBlockId) => view.blocks.find(b => b.id === id)!.values;
  const over = (values: YearValues) => totalAndMean(values, ALL_MONTHS);
  const income = over(block('rev'));
  const expenses = over(view.expenses);
  const savings = over(view.savings);
  const share = (amount: number) => (income.total !== null && income.total > 0 ? (amount / income.total) * 100 : null);

  const months = filledMonths(view.months);
  const rates = view.savings.map((saved, i) => {
    const rev = block('rev')[i];
    return saved === null || rev === null || rev <= 0 ? null : (saved / rev) * 100;
  });
  const known = rates.filter((r): r is number => r !== null);

  const usage = (id: UsageId, label: string, amount: number): Usage => ({ id, label, amount, pct: share(amount) });
  const total = (id: YearBlockId) => over(block(id)).total ?? 0;

  return {
    income,
    expenses,
    savings: { total: savings.total, pctOfIncome: savings.total === null ? null : share(savings.total) },
    balance: {
      opening: months.length ? view.opening[months[0]] : null,
      closing: months.length ? view.closing[months[months.length - 1]] : null,
    },
    monthly: { income: block('rev'), expenses: view.expenses, savings: view.savings },
    usage: view.hasData
      ? [
          usage('fix', 'Dépenses fixes', total('fix')),
          usage('var', 'Dépenses variables', total('var')),
          usage('cre', 'Crédits et dettes', total('cre')),
          usage('sav', 'Épargne et placements', savings.total!),
          usage('left', 'Non affecté', round2(income.total! - expenses.total! - savings.total!)),
        ]
      : [],
    rates,
    meanRate: known.length ? known.reduce((a, b) => a + b, 0) / known.length : null,
  };
}
