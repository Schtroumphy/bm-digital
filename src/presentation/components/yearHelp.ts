import type { YearMode } from '../../domain/yearView';

/*
 * Text of the « i » button of each indicator (spec 0060, RG62): how it is calculated in the active mode.
 * These sentences describe `domain/yearView` and `domain/yearIndicators`: change them together.
 * Format of `DetailsBubble`: a blank line separates two parts. No « : » (it would draw the line as a « label / value » row).
 */

export type YearHelpId = 'income' | 'expenses' | 'savings' | 'balance' | 'monthly' | 'usage' | 'rates';

export const YEAR_HELP_TITLES: Record<YearHelpId, string> = {
  income: 'Revenus',
  expenses: 'Dépenses',
  savings: 'Épargne et placements',
  balance: 'Solde fin de période',
  monthly: 'Mois par mois',
  usage: 'Emploi des revenus',
  rates: 'Taux d’épargne par mois',
};

export function yearHelp(id: YearHelpId, mode: YearMode): string {
  const real = mode === 'real';
  const heading = real ? 'Montants réels.' : 'Montants budgétés.';
  const months = real
    ? 'Mois comptés = mois initialisés, du premier mois du budget au mois en cours (compté à ce jour). Les mois futurs ne comptent pas.'
    : 'Mois comptés = mois initialisés à partir du premier mois du budget, mois futurs compris.';
  const outOfBudget = 'Exclus = lignes d’un compte hors budget et transferts entre comptes.';
  const income = real ? 'Revenus = réel des lignes de revenu (somme de leurs écritures).' : 'Revenus = montants budgétés des lignes de revenu.';
  const expenses = `Dépenses = dépenses fixes + dépenses variables + crédits et dettes, ${real ? 'au réel de chaque ligne (somme de ses écritures).' : 'aux montants budgétés.'}`;
  const expensesExcluded = real
    ? 'Exclus = dépenses des enveloppes, dépenses payées depuis un compte d’épargne, opérations hors budget ou affectées à un compte d’épargne, dépenses prévues du Prévisionnel.'
    : 'Exclus = dépenses prévues du Prévisionnel. Les enveloppes sont comptées avec l’épargne et les placements.';
  const savings = real
    ? [
        'Épargne et placements = investissements + épargne + enveloppes.',
        'Investissements et épargne = argent mis de côté, c’est-à-dire les versements vers chaque ligne (le « Viré » de l’écran Budget). Les retraits ne sont pas déduits.',
        'Ce qu’un compte d’épargne reverse à une autre ligne du tableau est retiré une seule fois du compte de départ. Un reversement vers une ligne absente du tableau (transfert entre comptes) n’est pas déduit. Le total peut alors différer des « Viré » de l’écran Budget.',
        'Les virements « simple passage » et les opérations affectées à un compte d’épargne ne comptent pas.',
        'Enveloppes = allocation du mois, et non leurs dépenses, enveloppes supprimées comprises.',
      ].join('\n')
    : 'Épargne et placements = montants budgétés des investissements et de l’épargne + allocations des enveloppes, enveloppes supprimées comprises.';
  const part = (...parts: string[]) => [heading, ...parts].join('\n\n');

  switch (id) {
    case 'income':
      return part(`${income}\nTotal = somme de l’année. Par mois = total divisé par le nombre de mois comptés, zéros compris.`, months, real ? `${outOfBudget}\nExclues aussi = opérations hors budget ou affectées à un compte d’épargne.` : outOfBudget);
    case 'expenses':
      return part(`${expenses}\nTotal = somme de l’année. Par mois = total divisé par le nombre de mois comptés, zéros compris.`, months, `${expensesExcluded}\n${outOfBudget}`);
    case 'savings':
      return part(savings, '% des revenus = ce total divisé par le total des revenus de l’année.', months, outOfBudget);
    case 'balance':
      return part(
        'Solde de fin d’un mois = solde de début + revenus − dépenses − épargne et placements.\nLe premier mois du budget part du solde d’ouverture du compte principal. Chaque mois repart du solde de fin du précédent, d’une année à l’autre.',
        'La carte montre le solde de fin du dernier mois compté de l’année. Début d’année = solde de début du premier mois compté.',
        `${months}\nUn mois non compté n’ajoute rien.${real ? ' Le solde du mois en cours est provisoire.' : ' La chaîne n’est jamais recalée sur le réel.'}`,
        'Ce n’est pas le solde bancaire. Les soldes ajustés à la clôture d’une année sont ignorés.',
      );
    case 'monthly':
      return part(`${income}\n${expenses}`, savings, `${months}\nUne valeur négative n’a pas de barre ; son montant reste lisible au survol du mois.`);
    case 'usage':
      return part(
        'Chaque part = total de l’année divisé par le total des revenus de l’année.',
        `${income}\n${expenses}`,
        savings,
        'Non affecté = revenus − dépenses − épargne et placements. Il peut être négatif.',
        months,
      );
    case 'rates':
      return part(
        'Taux d’un mois = épargne et placements du mois divisé par les revenus du mois.',
        savings,
        'Un mois non compté, ou sans revenu, n’a pas de point. La moyenne en pointillés est celle des taux mensuels affichés ; elle peut différer du pourcentage de la carte.',
        real ? `${months}\nCe taux diffère de celui du tableau de bord, qui part de l’épargne budgétée et en déduit les dépenses des enveloppes, les retraits d’épargne, les dépenses payées depuis un compte d’épargne et les opérations affectées à un compte d’épargne.` : months,
      );
  }
}
