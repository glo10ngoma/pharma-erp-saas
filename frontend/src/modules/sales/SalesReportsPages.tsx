import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiErrorMessage } from '../../services/apiError';
import { sitesService } from '../../services/sites.service';
import { formatDate } from '../../utils/date';
import { formatMoney } from '../../utils/money';
import {
  buildEndOfDayReportParams,
  buildYesterdayReportParams,
  exportSalesSnapshot,
  loadSalesSnapshot,
  salesPeriodRange,
  type PeriodPreset,
  type SalesDaySnapshot,
} from './sales-module-utils';

export function YesterdaySalesReportPage() {
  const [searchParams] = useSearchParams();
  const siteId = searchParams.get('siteId') || '';
  const [currencyView, setCurrencyView] = useState<'USD' | 'CDF'>((searchParams.get('currency') as 'USD' | 'CDF') || 'USD');
  const sites = useQuery({ queryKey: ['sales-report-sites', 'yesterday'], queryFn: async () => (await sitesService.getAll()).data, staleTime: 5 * 60 * 1000 });
  const range = buildYesterdayReportParams(siteId || undefined);
  const selectedSite = sites.data?.find((site) => site.siteId === siteId);
  const report = useQuery({
    queryKey: ['sales-report-yesterday', range.from, range.to, siteId],
    queryFn: async () => loadSalesSnapshot({
      title: "Rapport ventes d'hier",
      subtitle: `Ventes validées du ${formatDate(range.from)}`,
      period: 'yesterday',
      from: range.from,
      to: range.to,
      siteId: siteId || undefined,
      siteLabel: selectedSite?.siteName ?? 'Tous les sites',
      includeCash: true,
      exportName: 'rapport-ventes-hier',
    }),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  return (
    <SalesReportView
      title="Rapport ventes d'hier"
      subtitle={`Date : ${formatDate(range.from)}`}
      snapshot={report.data}
      loading={report.isLoading}
      error={report.isError ? apiErrorMessage(report.error) : ''}
      currencyView={currencyView}
      onCurrencyViewChange={setCurrencyView}
      onRefresh={() => report.refetch()}
    />
  );
}

export function EndOfDaySalesReportPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [currencyView, setCurrencyView] = useState<'USD' | 'CDF'>((searchParams.get('currency') as 'USD' | 'CDF') || 'USD');
  const [period] = useState<PeriodPreset>('custom');
  const [from, setFrom] = useState(searchParams.get('from') || salesPeriodRange('today').from);
  const [to, setTo] = useState(searchParams.get('to') || salesPeriodRange('today').to);
  const [siteId, setSiteId] = useState(searchParams.get('siteId') || '');
  const sites = useQuery({ queryKey: ['sales-report-sites', 'end-of-day'], queryFn: async () => (await sitesService.getAll()).data, staleTime: 5 * 60 * 1000 });
  const selectedSite = sites.data?.find((site) => site.siteId === siteId);
  const reportParams = buildEndOfDayReportParams(from, to, siteId || undefined);
  const report = useQuery({
    queryKey: ['sales-report-end-of-day', reportParams.from, reportParams.to, reportParams.siteId],
    queryFn: async () => loadSalesSnapshot({
      title: 'Rapport fin de journée',
      subtitle: `Synthèse ${formatDate(from || new Date())}`,
      period,
      from: reportParams.from || salesPeriodRange('today').from,
      to: reportParams.to || salesPeriodRange('today').to,
      siteId: reportParams.siteId || undefined,
      siteLabel: selectedSite?.siteName ?? 'Tous les sites',
      includeCash: true,
      exportName: 'mini-rapport-fin-journee',
    }),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  function applyDate(date: string, key: 'from' | 'to') {
    const next = new URLSearchParams(searchParams);
    if (date) next.set(key, date);
    else next.delete(key);
    setSearchParams(next, { replace: true });
    if (key === 'from') setFrom(date);
    else setTo(date);
  }

  return (
    <SalesReportView
      title="Rapport fin de journée"
      subtitle={`Période : ${formatDate(from || salesPeriodRange('today').from)} - ${selectedSite?.siteName ?? 'Tous les sites'}`}
      snapshot={report.data}
      loading={report.isLoading}
      error={report.isError ? apiErrorMessage(report.error) : ''}
      currencyView={currencyView}
      onCurrencyViewChange={setCurrencyView}
      onRefresh={() => report.refetch()}
      toolbar={(
        <>
          <select className="input compact-input" value={siteId} onChange={(event) => setSiteId(event.target.value)}>
            <option value="">Tous les sites</option>
            {(sites.data ?? []).map((site) => <option key={site.siteId} value={site.siteId}>{site.siteName}</option>)}
          </select>
          <input className="input compact-input" type="date" value={from} onChange={(event) => applyDate(event.target.value, 'from')} />
          <input className="input compact-input" type="date" value={to} onChange={(event) => applyDate(event.target.value, 'to')} />
        </>
      )}
    />
  );
}

const axisTick = { fill: 'var(--muted)', fontSize: 12 };
const tooltipProps = {
  contentStyle: { background: 'var(--surface)', border: '1px solid var(--line-strong)', borderRadius: 8, color: 'var(--text)', fontSize: 13 },
  cursor: { fill: 'var(--surface-soft)' },
};

function saleHour(sale: { validatedAt?: string | null; createdAt?: string; saleDate: string }) {
  const date = new Date(sale.validatedAt ?? sale.createdAt ?? sale.saleDate);
  return Number.isNaN(date.getTime()) ? null : date.getHours();
}

function SalesReportView({
  title,
  subtitle,
  snapshot,
  loading,
  error,
  currencyView,
  onCurrencyViewChange,
  onRefresh,
  toolbar,
}: {
  title: string;
  subtitle: string;
  snapshot?: SalesDaySnapshot;
  loading: boolean;
  error: string;
  currencyView: 'USD' | 'CDF';
  onCurrencyViewChange: (value: 'USD' | 'CDF') => void;
  onRefresh: () => void;
  toolbar?: ReactNode;
}) {
  if (loading) {
    return <div className="rpt"><div className="card"><p className="loading-state">Chargement du rapport...</p></div></div>;
  }

  if (error) {
    return <div className="rpt"><div className="card"><p className="form-error">{error}</p><button className="ghost-button compact-button" type="button" onClick={onRefresh}>Réessayer</button></div></div>;
  }

  if (!snapshot) {
    return <div className="rpt"><div className="card"><p className="empty-state">Aucune donnée de rapport disponible.</p></div></div>;
  }

  const s = snapshot.summary;
  const sameDay = snapshot.from === snapshot.to;
  const hourly = sameDay
    ? Array.from({ length: 24 }, (_, hour) => ({ label: `${String(hour).padStart(2, '0')}h`, revenue: 0, count: 0, hour }))
    : [];
  if (sameDay) {
    for (const sale of snapshot.sales) {
      const hour = saleHour(sale);
      if (hour === null) continue;
      hourly[hour].count += 1;
      hourly[hour].revenue += Number(sale.totalAmount ?? 0);
    }
  }
  const activeHours = hourly.filter((row) => row.count > 0);
  const firstHour = activeHours.length ? Math.max(0, activeHours[0].hour - 1) : 7;
  const lastHour = activeHours.length ? Math.min(23, activeHours[activeHours.length - 1].hour + 1) : 20;
  const trend = sameDay ? hourly.slice(firstHour, lastHour + 1) : snapshot.trendData;
  const hasTrend = trend.some((row) => row.count > 0 || row.revenue > 0);
  const peak = hasTrend ? trend.reduce((best, row) => (row.revenue > best.revenue ? row : best), trend[0]) : null;

  const cashiers = Array.from(
    snapshot.sales.reduce((map, sale) => {
      const name = sale.createdByName || 'Non renseigné';
      map.set(name, (map.get(name) ?? 0) + 1);
      return map;
    }, new Map<string, number>()),
  ).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 6);

  const modeTotal = snapshot.modeData.reduce((sum, row) => sum + row.value, 0);
  const paymentTotal = snapshot.paymentData.filter((row) => row.name !== 'Rendus').reduce((sum, row) => sum + row.value, 0);
  const patientTotal = snapshot.saleBreakdown.reduce((sum, row) => sum + row.patientAmount, 0);
  const insuranceTotal = snapshot.saleBreakdown.reduce((sum, row) => sum + row.insuranceAmount, 0);
  const coverTotal = patientTotal + insuranceTotal;

  const attention: Array<{ label: string; value: string; tone: 'danger' | 'warning' | 'ok' }> = [
    { label: 'Écarts de règlement', value: s.settlementDifferenceUsd ? formatMoney(s.settlementDifferenceUsd, 'USD') : 'Aucun', tone: s.settlementDifferenceUsd ? 'danger' : 'ok' },
    { label: 'Ventes annulées', value: String(s.cancelledCount), tone: s.cancelledCount ? 'warning' : 'ok' },
    { label: 'Avances à livrer', value: String(s.advancePendingCount), tone: s.advancePendingCount ? 'warning' : 'ok' },
    { label: 'Monnaie rendue', value: `${formatMoney(s.changeUsd, 'USD')} · ${formatMoney(s.changeCdf, 'CDF', 'FC')}`, tone: 'ok' },
  ];

  return (
    <div className="rpt">
      <header className="rpt-head">
        <div>
          <p className="rpt-kicker">Rapport de ventes · {snapshot.siteLabel}</p>
          <h1>{title}</h1>
          <p className="rpt-sub">{subtitle}</p>
        </div>
        <div className="rpt-actions no-print">
          <div className="dash-segments" role="group" aria-label="Devise d'affichage">
            <button type="button" className={currencyView === 'USD' ? 'is-on' : ''} onClick={() => onCurrencyViewChange('USD')}>USD</button>
            <button type="button" className={currencyView === 'CDF' ? 'is-on' : ''} onClick={() => onCurrencyViewChange('CDF')}>FC</button>
          </div>
          <button className="secondary-button" type="button" onClick={onRefresh}>Actualiser</button>
          <button className="secondary-button" type="button" onClick={() => window.print()}>Imprimer</button>
          <button className="secondary-button" type="button" onClick={() => exportSalesSnapshot(snapshot, 'xlsx')}>Excel</button>
          <button className="secondary-button" type="button" onClick={() => exportSalesSnapshot(snapshot, 'csv')}>CSV</button>
        </div>
      </header>

      {toolbar && <div className="rpt-filters no-print">{toolbar}</div>}

      <section className="rpt-summary">
        <div className="card rpt-hero">
          <span>Chiffre d'affaires net</span>
          <strong>{formatMoney(s.revenueNet, 'USD')}</strong>
          <p>{s.saleCount} vente{s.saleCount > 1 ? 's' : ''} · panier moyen {formatMoney(s.averageBasket, 'USD')}</p>
          {peak && peak.revenue > 0 && <p className="rpt-peak">Pic : {peak.label} · {formatMoney(peak.revenue, 'USD')}</p>}
        </div>
        <div className="rpt-tiles">
          <div className="card rpt-tile"><span>Encaissé USD</span><strong>{formatMoney(s.receivedUsd, 'USD')}</strong></div>
          <div className="card rpt-tile"><span>Encaissé FC</span><strong>{formatMoney(s.receivedCdf, 'CDF', 'FC')}</strong></div>
          <div className="card rpt-tile"><span>Articles vendus</span><strong>{s.itemsSold}</strong></div>
          <div className="card rpt-tile"><span>Ventes immédiates</span><strong>{s.immediateSaleCount}</strong></div>
          <div className="card rpt-tile"><span>Ventes en avance</span><strong>{s.advanceSaleCount}</strong></div>
          <div className="card rpt-tile"><span>Ventes annulées</span><strong>{s.cancelledCount}</strong></div>
        </div>
      </section>

      <section className="rpt-grid">
        <ReportSection title={sameDay ? 'Chiffre d\'affaires par heure' : 'Chiffre d\'affaires par jour'} wide>
          {hasTrend ? (
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={trend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--line)" />
                <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={{ stroke: 'var(--line-strong)' }} />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} width={56} />
                <Tooltip {...tooltipProps} formatter={(value, name) => (name === 'revenue' ? [formatMoney(Number(value), 'USD'), 'CA'] : [value, 'Ventes'])} />
                <Bar dataKey="revenue" fill="var(--primary)" radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          ) : <p className="empty-state">Aucune vente sur la période.</p>}
        </ReportSection>

        <ReportSection title="Par mode de vente">
          {modeTotal > 0 ? <SplitBar rows={snapshot.modeData.map((row) => ({ label: row.name, value: row.value, text: `${row.value}` }))} /> : <p className="empty-state">Aucune vente.</p>}
        </ReportSection>

        <ReportSection title="Part patient et assurance">
          {coverTotal > 0 ? (
            <SplitBar rows={[
              { label: 'Part patient', value: patientTotal, text: formatMoney(patientTotal, 'USD') },
              { label: 'Part assurance', value: insuranceTotal, text: formatMoney(insuranceTotal, 'USD') },
            ]} />
          ) : <p className="empty-state">Aucune vente.</p>}
        </ReportSection>

        <ReportSection title={`Encaissements (${currencyView === 'USD' ? 'USD' : 'FC'})`}>
          {paymentTotal > 0 ? (
            <SplitBar rows={snapshot.paymentData.filter((row) => row.name !== 'Rendus' && row.value > 0).map((row) => ({ label: row.name, value: row.value, text: formatMoney(row.value, currencyView, currencyView === 'CDF' ? 'FC' : undefined) }))} />
          ) : <p className="empty-state">Aucun encaissement.</p>}
        </ReportSection>

        <ReportSection title="Top articles">
          {snapshot.topProducts.length === 0 ? <p className="empty-state">Aucune vente.</p> : (
            <ResponsiveContainer width="100%" height={Math.max(160, Math.min(5, snapshot.topProducts.length) * 44)}>
              <BarChart data={snapshot.topProducts.slice(0, 5)} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid horizontal={false} stroke="var(--line)" />
                <XAxis type="number" tick={axisTick} tickLine={false} axisLine={false} />
                <YAxis dataKey="name" type="category" width={150} tick={axisTick} tickLine={false} axisLine={false} />
                <Tooltip {...tooltipProps} formatter={(value) => [formatMoney(Number(value), 'USD'), 'CA']} />
                <Bar dataKey="revenue" radius={[0, 4, 4, 0]} maxBarSize={22}>
                  {snapshot.topProducts.slice(0, 5).map((row) => <Cell key={row.name} fill="var(--primary)" />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </ReportSection>

        <ReportSection title="Ventes par caissier">
          {cashiers.length === 0 ? <p className="empty-state">Aucune vente.</p> : (
            <ul className="rpt-rank">
              {cashiers.map((row) => (
                <li key={row.name}>
                  <span>{row.name}</span>
                  <span className="rpt-rank-bar"><i style={{ width: `${(row.count / cashiers[0].count) * 100}%` }} /></span>
                  <strong>{row.count}</strong>
                </li>
              ))}
            </ul>
          )}
        </ReportSection>

        <ReportSection title="Points d'attention">
          <ul className="rpt-attention">
            {attention.map((row) => (
              <li key={row.label} className={`is-${row.tone}`}>
                <span>{row.label}</span>
                <strong>{row.value}</strong>
              </li>
            ))}
          </ul>
        </ReportSection>

        <ReportSection title="Dernières ventes" wide>
          {snapshot.sales.length === 0 ? (
            <p className="empty-state">Aucune vente validée.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table sales-module-table">
                <thead>
                  <tr>
                    <th>N° vente</th>
                    <th>Heure</th>
                    <th>Client</th>
                    <th>Type</th>
                    <th>Mode</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.sales.slice(0, 10).map((sale) => {
                    const hour = new Date(sale.validatedAt ?? sale.createdAt ?? sale.saleDate);
                    return (
                      <tr key={sale.saleId}>
                        <td><strong>{sale.saleNumber}</strong></td>
                        <td>{Number.isNaN(hour.getTime()) ? '-' : hour.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</td>
                        <td>{sale.customerName || sale.organizationName || 'Comptoir'}</td>
                        <td><span className={`badge ${sale.saleType === 'INSURANCE' ? 'badge-info' : 'badge-success'}`}>{sale.saleType === 'INSURANCE' ? 'Assurance' : 'Comptant'}</span></td>
                        <td><span className={`badge ${sale.saleMode === 'ADVANCE' ? 'badge-warning' : 'badge-success'}`}>{sale.saleMode === 'ADVANCE' ? 'Avance' : 'Immédiate'}</span></td>
                        <td className="numeric-text">{formatMoney(sale.totalAmount, sale.currencyCode ?? 'USD', sale.currencySymbol)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </ReportSection>
      </section>
    </div>
  );
}

function SplitBar({ rows }: { rows: Array<{ label: string; value: number; text: string }> }) {
  const total = rows.reduce((sum, row) => sum + row.value, 0) || 1;
  const tones = ['var(--primary)', 'var(--accent)', 'var(--warning)', 'var(--muted)'];
  return (
    <div className="rpt-split">
      <div className="rpt-split-bar" role="img" aria-label={rows.map((row) => `${row.label} ${row.text}`).join(', ')}>
        {rows.map((row, index) => row.value > 0 && <i key={row.label} style={{ flexGrow: row.value, background: tones[index % tones.length] }} />)}
      </div>
      <ul>
        {rows.map((row, index) => (
          <li key={row.label}>
            <span className="rpt-dot" style={{ background: tones[index % tones.length] }} />
            <span>{row.label}</span>
            <strong>{row.text}</strong>
            <em>{Math.round((row.value / total) * 100)} %</em>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReportSection({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={`card rpt-section${wide ? ' is-wide' : ''}`}>
      <h3>{title}</h3>
      {children}
    </div>
  );
}
