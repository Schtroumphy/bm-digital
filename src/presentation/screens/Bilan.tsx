import { useEffect, useState, type ReactNode } from 'react';
import type { AnalysisService } from '../../application/ports';
import { generateAnalysis, loadAnalysis } from '../../application/yearAnalysis';
import { isoDate } from '../../domain/checkoff';
import { goalYears } from '../../domain/goals';
import { analysisPayload, analysisStatus, fingerprintOf, type YearAnalysis } from '../../domain/yearAnalysis';
import { MONTH_NAMES, MONTH_SHORT, money, percent } from '../../domain/format';
import { defaultReportYear, reportYears, yearReport, type ReportDrift, type YearReport } from '../../domain/yearReport';
import { Icon } from '../components/Icon';
import { BAD, GOOD } from '../components/tone';
import { useStore } from '../state/store';

const dash = '—';

/** « 08 déc. » from `YYYY-MM-DD`. */
const shortDay = (iso: string) => `${iso.slice(8, 10)} ${MONTH_SHORT[+iso.slice(5, 7) - 1]}`;
const dayMonth = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const monthWord = (month: string) => MONTH_NAMES[+month.slice(5, 7) - 1];

/** A positive gap (real above budget) is bad news; a negative one is good news. */
const gapColor = (gap: number | null) => (gap === null || gap === 0 ? undefined : gap > 0 ? BAD : GOOD);
const balanceColor = (n: number | null) => (n === null || n === 0 ? undefined : n > 0 ? GOOD : BAD);

/** Bilan annuel (spec 0058): read-only summary of a year. Everything shown comes from `yearReport`; the screen computes nothing. */
export function BilanScreen({ analysis, onUseSuggestion }: { analysis: AnalysisService; onUseSuggestion: (year: number, text: string) => void }) {
  const { data, ledger } = useStore();
  const today = isoDate();
  const years = reportYears(data);
  const [chosen, setChosen] = useState<number | null>(null);
  const year = chosen !== null && years.includes(chosen) ? chosen : defaultReportYear(years, today);

  if (year === null) {
    return (
      <div className="panel bilan-empty">
        <div className="bilan-empty-title">Aucune donnée pour {+today.slice(0, 4)}</div>
        <div className="muted">Le bilan apparaît dès qu’une écriture ou un budget existe.</div>
      </div>
    );
  }

  const report = yearReport(data, ledger, year, today);
  const idx = years.indexOf(year);
  return (
    <>
      <div className="bilan-bar">
        <div className="picker">
          <button className="picker-arrow" disabled={idx <= 0} onClick={() => setChosen(years[idx - 1])} aria-label="Année précédente">
            <Icon name="chevronLeft" />
          </button>
          <div className="picker-label is-year">{year}</div>
          <button className="picker-arrow" disabled={idx >= years.length - 1} onClick={() => setChosen(years[idx + 1])} aria-label="Année suivante">
            <Icon name="chevronRight" />
          </button>
        </div>
      </div>
      {report.provisional && (
        <div className="banner" role="status">
          <div className="banner-title">Année en cours, bilan provisoire</div>
        </div>
      )}
      {report.hasData ? <Report report={report} analysis={analysis} onUseSuggestion={onUseSuggestion} /> : <div className="panel bilan-empty"><div className="bilan-empty-title">Aucune donnée pour {year}</div></div>}
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="bilan-section">
      <h2 className="bilan-h">{title}</h2>
      {children}
    </section>
  );
}

function Report({ report, analysis, onUseSuggestion }: { report: YearReport; analysis: AnalysisService; onUseSuggestion: (year: number, text: string) => void }) {
  const { data } = useStore();
  // The goals screen only offers up to next year (spec 0032, RG9): beyond that there is nothing to prepare.
  const canPrepare = goalYears(data, isoDate().slice(0, 7)).includes(report.year + 1);
  return (
    <>
      <WealthSection report={report} />
      <MonthsSection report={report} />
      <div className="bilan-split">
        <CategoriesSection report={report} />
        <EnvelopesSection report={report} />
      </div>
      <GoalsSection report={report} />
      <HighlightsSection report={report} />
      <AnalysisSection key={report.year} report={report} service={analysis} onUse={canPrepare ? text => onUseSuggestion(report.year + 1, text) : null} />
    </>
  );
}

function WealthSection({ report }: { report: YearReport }) {
  const { year, wealth } = report;
  const w = wealth;
  const endLabel = w.endDate === null ? 'Fin de l’année' : `Au ${shortDay(w.endDate)}`;
  return (
    <Section title="Patrimoine">
      <div className="panel bilan-wealth">
        <div className="bilan-card">
          <div className="kpi-label">Au 1er janvier {year}</div>
          <div className="bilan-big">{w.start === null ? dash : money(w.start)}</div>
        </div>
        <div className="bilan-card">
          <div className="kpi-label">{endLabel}</div>
          <div className="bilan-big">{w.end === null ? dash : money(w.end)}</div>
        </div>
        <div className="bilan-card">
          <div className="kpi-label">Variation</div>
          {w.change === null ? (
            <div className="bilan-big is-unknown">non disponible</div>
          ) : (
            <div className="bilan-big" style={{ color: balanceColor(w.change.amount) }}>
              {money(w.change.amount, true)}
              {w.change.pct !== null && <span className="bilan-pct"> ({w.change.pct >= 0 ? '+' : '−'}{percent(Math.abs(w.change.pct))})</span>}
            </div>
          )}
        </div>
      </div>
    </Section>
  );
}

function MonthsSection({ report }: { report: YearReport }) {
  const cell = (n: number | null, f: (v: number) => string = v => money(v)) => (n === null ? dash : f(n));
  const rate = (n: number | null) => (n === null ? dash : percent(n));
  return (
    <Section title="Mois par mois">
      <div className="panel bilan-table-wrap">
        <table className="bilan-table">
          <thead>
            <tr>
              <th>Mois</th>
              <th className="num">Revenus</th>
              <th className="num">Dépenses</th>
              <th className="num">Solde</th>
              <th className="num">Taux d’épargne</th>
            </tr>
          </thead>
          <tbody>
            {report.months.map(m => (
              <tr key={m.month} className={m.known ? undefined : 'is-future'}>
                <td>{MONTH_NAMES[+m.month.slice(5, 7) - 1].replace(/^./, c => c.toUpperCase())}</td>
                <td className="num">{cell(m.income)}</td>
                <td className="num">{cell(m.expenses)}</td>
                <td className="num" style={{ color: balanceColor(m.balance) }}>{cell(m.balance, v => money(v, true))}</td>
                <td className="num">{rate(m.rate)}</td>
              </tr>
            ))}
          </tbody>
          {report.totals && report.averages && (
            <tfoot>
              <tr>
                <th>Total</th>
                <td className="num">{money(report.totals.income)}</td>
                <td className="num">{money(report.totals.expenses)}</td>
                <td className="num" style={{ color: balanceColor(report.totals.balance) }}>{money(report.totals.balance, true)}</td>
                <td className="num">{rate(report.totals.rate)}</td>
              </tr>
              <tr>
                <th>Moyenne par mois</th>
                <td className="num">{money(report.averages.income)}</td>
                <td className="num">{money(report.averages.expenses)}</td>
                <td className="num" style={{ color: balanceColor(report.averages.balance) }}>{money(report.averages.balance, true)}</td>
                <td className="num">{rate(report.averages.rate)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </Section>
  );
}

function CategoriesSection({ report }: { report: YearReport }) {
  return (
    <Section title="Top catégories">
      <div className="panel bilan-table-wrap">
        {report.topCategories.length === 0 ? (
          <div className="empty">Aucune dépense catégorisée.</div>
        ) : (
          <table className="bilan-table">
            <thead>
              <tr>
                <th>Catégorie</th>
                <th className="num">Budgété</th>
                <th className="num">Réel</th>
                <th className="num">Écart</th>
              </tr>
            </thead>
            <tbody>
              {report.topCategories.map(c => (
                <tr key={c.id}>
                  <td>{c.emoji ? `${c.emoji} ` : ''}{c.name}</td>
                  <td className="num">{c.budget === null ? dash : money(c.budget)}</td>
                  <td className="num">{money(c.actual)}</td>
                  <td className="num" style={{ color: gapColor(c.gap) }}>{c.gap === null ? dash : money(c.gap, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Section>
  );
}

function EnvelopesSection({ report }: { report: YearReport }) {
  return (
    <Section title="Enveloppes (écart annuel)">
      <div className="panel bilan-table-wrap">
        {report.envelopes.length === 0 ? (
          <div className="empty">Aucune enveloppe.</div>
        ) : (
          <table className="bilan-table">
            <thead>
              <tr>
                <th>Enveloppe</th>
                <th className="num">Budgété</th>
                <th className="num">Réel</th>
                <th className="num">Écart</th>
              </tr>
            </thead>
            <tbody>
              {report.envelopes.map(e => (
                <tr key={e.id}>
                  <td>{e.label}</td>
                  <td className="num">{money(e.budget)}</td>
                  <td className="num">{money(e.actual)}</td>
                  <td className="num" style={{ color: gapColor(e.gap) }}>{money(e.gap, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Section>
  );
}

function GoalsSection({ report }: { report: YearReport }) {
  return (
    <Section title="Objectifs">
      {report.goals.length === 0 ? (
        <div className="panel bilan-empty">
          <div className="muted">Aucun objectif pour {report.year}.</div>
        </div>
      ) : (
        <div className="bilan-goals">
          {report.goals.map(g => (
            <div key={g.id} className="panel bilan-goal">
              <span className="bilan-goal-name">{g.name}</span>
              <span className={`state-chip ${g.reached ? 'is-green' : 'is-warn'}`}>{g.reached ? 'Atteint' : 'Non atteint'}</span>
              <span className="muted">{Math.round(g.pct)} %</span>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

const driftText = (d: ReportDrift) => `${d.name} (${d.months} mois)`;

function HighlightsSection({ report }: { report: YearReport }) {
  const h = report.highlights;
  const facts: { label: string; value: ReactNode }[] = [];
  if (h.bestMonth) facts.push({ label: 'Meilleur mois', value: <>{monthWord(h.bestMonth.month)} <b style={{ color: balanceColor(h.bestMonth.balance) }}>({money(h.bestMonth.balance, true)})</b></> });
  if (h.worstMonth) facts.push({ label: 'Pire mois', value: <>{monthWord(h.worstMonth.month)} <b style={{ color: balanceColor(h.worstMonth.balance) }}>({money(h.worstMonth.balance, true)})</b></> });
  if (h.biggestExpense) facts.push({ label: 'Plus grosse dépense', value: `${money(h.biggestExpense.amount)} · ${h.biggestExpense.category ?? 'Sans catégorie'} · ${dayMonth(h.biggestExpense.date)}` });
  if (h.drifts.length) facts.push({ label: 'Dérives récurrentes', value: h.drifts.map(driftText).join(', ') });
  if (h.overruns.length) {
    facts.push({
      label: 'Mois en dépassement',
      value: h.overruns.map(o => `${monthWord(o.month)}${o.envelopes.length ? ` (détail : ${o.envelopes.join(', ')})` : ''}`).join(' ; '),
    });
  }
  return (
    <Section title="Faits marquants">
      <div className="panel bilan-facts">
        {facts.length === 0 ? (
          <div className="empty">Rien à signaler pour cette année.</div>
        ) : (
          <dl>
            {facts.map(f => (
              <div key={f.label} className="bilan-fact">
                <dt>{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </Section>
  );
}

/**
 * Analyse IA (spec 0058, phase 2). The stored analysis is read from the cache when the section opens (RG14); a generation only happens on a click (RG12).
 * An error never removes what is already shown (RG17).
 */
function AnalysisSection({ report, service, onUse }: { report: YearReport; service: AnalysisService; onUse: ((text: string) => void) | null }) {
  const [stored, setStored] = useState<YearAnalysis | null>(null);
  const [reading, setReading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadAnalysis(service, report.year).then(r => {
      if (cancelled) return;
      if (r.ok) setStored(r.analysis);
      else setError(r.message);
      setReading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [service, report.year]);

  const status = analysisStatus(stored, fingerprintOf(analysisPayload(report)));
  const generate = async () => {
    setGenerating(true);
    setError(null);
    const r = await generateAnalysis(service, report);
    if (r.ok) setStored(r.analysis);
    else setError(r.message);
    setGenerating(false);
  };

  return (
    <Section title="Analyse">
      <div className="panel bilan-analysis">
        <div className="bilan-analysis-bar">
          <button type="button" className="btn-dark" disabled={generating || reading} onClick={() => void generate()}>
            {generating ? 'Génération en cours…' : stored ? 'Régénérer' : 'Générer l’analyse'}
          </button>
          {status === 'obsolete' && <span className="state-chip is-warn">Analyse obsolète</span>}
          {status === 'obsolete' && <span className="muted">Les chiffres ont changé depuis la génération : régénérez pour la mettre à jour.</span>}
        </div>
        {error && (
          <div className="banner is-error" role="alert">
            <div className="banner-text">{error}</div>
          </div>
        )}
        {stored ? (
          <>
            <div className="bilan-analysis-text">{stored.text}</div>
            <h3 className="bilan-subh">Pistes pour {report.year + 1}</h3>
            <ol className="bilan-suggestions">
              {stored.suggestions.map((s, i) => (
                <li key={i}>
                  <span>{s}</span>
                  {onUse && (
                    <button type="button" className="btn-outline" onClick={() => onUse(s)}>
                      Utiliser dans la préparation de {report.year + 1}
                    </button>
                  )}
                </li>
              ))}
            </ol>
          </>
        ) : (
          !reading && !error && <div className="muted">Aucune analyse pour {report.year}. Le bilan agrégé (sans libellé bancaire ni nom de compte) est envoyé à l’IA.</div>
        )}
      </div>
    </Section>
  );
}
