import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { defaultBankAccounts } from '../../domain/bank';
import { emptyData } from '../../domain/empty';
import { Ledger } from '../../domain/ledger';
import { yearView } from '../../domain/yearView';
import { signedAmount, signedPercent, tableAmount } from './yearFormat';
import { YEAR_HELP_TITLES, yearHelp, type YearHelpId } from './yearHelp';
import { YearIndicatorsPanel } from './YearIndicatorsPanel';
import { rateAxis, rateSegments, YearRateChart } from './YearRateChart';

const IDS = Object.keys(YEAR_HELP_TITLES) as YearHelpId[];

describe('détail du calcul des indicateurs (RG62 à RG64)', () => {
  it('CA31 : les 7 indicateurs ont un bouton « i » nommé, fermé au départ', () => {
    const d = emptyData();
    d.firstMonth = '2027-01';
    d.accounts = defaultBankAccounts('2027-01');
    const html = renderToStaticMarkup(<YearIndicatorsPanel view={yearView(d, new Ledger(d, '2027-01'), 2027, 'real', '2027-01')} />);
    expect(IDS).toHaveLength(7);
    for (const id of IDS) expect(html).toContain(`aria-label="Détail du calcul · ${YEAR_HELP_TITLES[id]}"`);
    expect(html.match(/<button type="button" class="yv-info"[^>]*aria-expanded="false"/g)).toHaveLength(7);
    expect(html).toContain('Aucune donnée pour 2027');
  });

  it('CA32 : le texte suit la bascule', () => {
    for (const id of IDS) {
      expect(yearHelp(id, 'real').startsWith('Montants réels.')).toBe(true);
      expect(yearHelp(id, 'budget').startsWith('Montants budgétés.')).toBe(true);
    }
    for (const id of ['savings', 'monthly', 'usage', 'rates'] as const) {
      expect(yearHelp(id, 'real')).toContain('les versements vers chaque ligne');
      expect(yearHelp(id, 'budget')).not.toContain('versements');
    }
    expect(yearHelp('balance', 'real')).toContain('provisoire');
    expect(yearHelp('balance', 'budget')).toContain('jamais recalée sur le réel');
  });

  it('aucune ligne n’est découpée en « libellé / valeur » par la bulle', () => {
    for (const id of IDS) for (const mode of ['budget', 'real'] as const) expect(yearHelp(id, mode)).not.toContain(' : ');
  });
});

describe('survol d’un mois', () => {
  it('donne les trois montants, même sans barre', () => {
    const d = emptyData();
    d.firstMonth = '2027-01';
    d.accounts = defaultBankAccounts('2027-01');
    d.months['2027-01'] = { initialized: true, lines: [{ key: 'v', block: 'var', section: 'G', name: 'v', budget: -20, actual: null }], alloc: {}, transfersDone: {} };
    const html = renderToStaticMarkup(<YearIndicatorsPanel view={yearView(d, new Ledger(d, '2027-01'), 2027, 'budget', '2027-01')} />);
    expect(html.replace(/\u00a0/g, ' ')).toContain('title="janv.\nRevenus : 0 €\nDépenses : −20 €\nÉpargne et placements : 0 €"');
  });
});

describe('courbe du taux d’épargne (RG37 à RG41)', () => {
  const rates = [20, null, 40, 30, ...Array(8).fill(null)];

  it('CA29 : la courbe s’interrompt au mois sans données, sans point à zéro', () => {
    expect(rateSegments(rates)).toEqual([[0], [2, 3]]);
    const html = renderToStaticMarkup(<YearRateChart rates={rates} mean={30} year={2027} />);
    expect(html.match(/class="yv-point"/g)).toHaveLength(3);
    expect(html.match(/class="yv-curve"/g)).toHaveLength(1);
    expect(html).toContain('moyenne 30 %');
    expect(html).toContain('<title>janv. : 20 %</title>');
    expect(html).toContain('aria-label="Évolution du taux d’épargne par mois en 2027, moyenne 30 %"');
    // The 12 values stay readable in text, « — » for a month without data.
    expect(html.match(/class="yv-rate"/g)).toHaveLength(12);
    expect(html).toContain('<b>—</b>');
  });

  it('sans aucun mois : message', () => {
    expect(renderToStaticMarkup(<YearRateChart rates={Array(12).fill(null)} mean={null} year={2027} />)).toContain('Aucune donnée pour 2027');
  });

  it('l’axe s’adapte aux valeurs négatives ou au-delà de 100 %', () => {
    expect(rateAxis([20, 40])).toMatchObject({ min: 0, max: 40 });
    expect(rateAxis([-30, 150])).toMatchObject({ min: -50, max: 150 });
    expect(rateAxis([0])).toMatchObject({ min: 0, max: 5 });
  });
});

describe('format du tableau (RG22, RG23)', () => {
  const plain = (s: string) => s.replace(/\s/g, ' ');
  it('à l’euro, sans symbole, zéro en « — » seulement pour les lignes et totaux', () => {
    expect(plain(tableAmount(1234.56, true))).toBe('1 235');
    expect(tableAmount(0, true)).toBe('—');
    expect(tableAmount(0, false)).toBe('0');
    expect(tableAmount(null, false)).toBe('—');
    expect(tableAmount(-20, false)).toBe('−20');
    expect(tableAmount(-0.2, false)).toBe('0');
  });

  it('l’écart porte toujours son signe', () => {
    expect(signedAmount(20)).toBe('+20');
    expect(signedAmount(-20)).toBe('−20');
    expect(signedAmount(0)).toBe('0');
    expect(signedPercent(20)).toBe('+20 %');
    expect(signedPercent(null)).toBe('—');
  });
});
