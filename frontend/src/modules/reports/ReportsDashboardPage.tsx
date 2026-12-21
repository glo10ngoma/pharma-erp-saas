import { useMemo, useState } from 'react';
import { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../../auth/AuthContext';
import { apiErrorMessage } from '../../services/apiError';
import { articlesService } from '../../services/articles.service';
import { lotsService } from '../../services/lots.service';
import { reportsService, ReportFilters } from '../../services/reports.service';
import { settingsService } from '../../services/settings.service';
import { sitesService } from '../../services/sites.service';
import { stocksService } from '../../services/stocks.service';
import { formatDate } from '../../utils/date';
import { fetchAllPages } from '../../utils/fetchAllPages';
import { formatMoney } from '../../utils/money';
import { buildFefoKpis, buildFefoRiskRows, buildRotationKpis, buildRotationRows } from '../fefo/fefo-utils';
import { canReadNotifications, readNotificationState, useGeneratedNotifications } from '../notifications/notifications-data';

const axisTick = { fill: 'var(--muted)', fontSize: 12 };
const tooltipProps = {
  contentStyle: { background: 'var(--surface-raised)', border: '1px solid var(--line-strong)', borderRadius: 8, color: 'var(--text)' },
  cursor: { fill: 'var(--surface-soft)' },
  labelStyle: { color: 'var(--muted)' },
};
const compact = (value: number) => new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
const moneyKeys = new Set(['totalAmount', 'patientAmount', 'insuranceAmount', 'purchaseValue', 'saleValue', 'revenue', 'estimatedCost', 'grossMargin', 'amountDue', 'amountPaid', 'balance', 'amount', 'stockValue']);

type PeriodPreset = 'today' | '7d' | '30d' | 'month' | 'custom';

export function ReportsDashboardPage() {
  const { currentUser, permissions } = useAuth();
  const today = new Date();
  const [period, setPeriod] = useState<PeriodPreset>('30d');
  const [filters, setFilters] = useState<ReportFilters>(() => periodFilters('30d', today));
  const queryKey = ['reports', filters];
  const canSeeReports = permissions.includes('reports.dashboard');
  const canSeeNotifications = canReadNotifications(permissions, currentUser?.role);
  const { notifications } = useGeneratedNotifications(readNotificationState(), canSeeReports && canSeeNotifications);

  const dashboard = useQuery({ queryKey: [...queryKey, 'dashboard'], queryFn: async () => (await reportsService.dashboard(filters)).data, enabled: canSeeReports });
  const sales = useQuery({ queryKey: [...queryKey, 'sales'], queryFn: async () => (await reportsService.sales(filters)).data, enabled: canSeeReports });
  const stock = useQuery({ queryKey: [...queryKey, 'stock'], queryFn: async () => (await reportsService.stock(filters)).data, enabled: canSeeReports });
  const margins = useQuery({ queryKey: [...queryKey, 'margins'], queryFn: async () => (await reportsService.margins(filters)).data, enabled: canSeeReports });
  const cash = useQuery({ queryKey: [...queryKey, 'cash'], queryFn: async () => (await reportsService.cash(filters)).data, enabled: canSeeReports });
  const receivables = useQuery({ queryKey: [...queryKey, 'receivables'], queryFn: async () => (await reportsService.receivables(filters)).data, enabled: canSeeReports });
  const expiry = useQuery({ queryKey: [...queryKey, 'expiry'], queryFn: async () => (await reportsService.expiry(filters)).data, enabled: canSeeReports });
  const topProducts = useQuery({ queryKey: [...queryKey, 'top-products'], queryFn: async () => (await reportsService.topProducts(filters)).data, enabled: canSeeReports });
  const sites = useQuery({ queryKey: ['sites'], queryFn: async () => (await sitesService.getAll()).data, enabled: canSeeReports });
  const exchangeRate = useQuery({ queryKey: ['settings', 'exchange-rate'], queryFn: async () => (await settingsService.getExchangeRate()).data, enabled: canSeeReports });
  const lots = useQuery({ queryKey: ['lots', 'reports-fefo'], queryFn: async () => (await lotsService.getAll()).data, enabled: canSeeReports });
  const stocks = useQuery({ queryKey: ['stocks', 'reports-fefo'], queryFn: async () => (await stocksService.getAll()).data, enabled: canSeeReports });
  const articles = useQuery({
    queryKey: ['articles', 'reports-fefo'],
    queryFn: async () =>
      fetchAllPages(
        async ({ page, limit }) => (await articlesService.getAll({ page, limit })).data,
        { getKey: (article) => article.articleId },
      ),
    enabled: canSeeReports,
  });

  const selectedSite = (sites.data ?? []).find((site) => site.siteId === filters.siteId);
  const kpis = dashboard.data;
  const reportErrors = [dashboard, sales, stock, margins, cash, receivables, expiry, topProducts].filter((query) => query.isError);
  const isLoadingCore = dashboard.isLoading || sales.isLoading || stock.isLoading;

  const fefo = useMemo(() => {
    const riskRows = buildFefoRiskRows(lots.data ?? [], stocks.data ?? [], articles.data ?? [])
      .filter((row) => !filters.siteId || row.siteId === filters.siteId);
    const completedActionKeys = new Set<string>();
    const rotation = buildRotationKpis(riskRows, completedActionKeys);
    const totalLots = riskRows.length;
    const healthyLots = rotation.green + rotation.actionsCompleted;
    const health = totalLots === 0 ? 100 : Math.max(0, Math.round((healthyLots / totalLots) * 100));
    return { rows: riskRows, kpis: buildFefoKpis(riskRows), health };
  }, [articles.data, filters.siteId, lots.data, stocks.data]);

  const salesByDay = useMemo(() => buildSalesByDay(sales.data ?? [], filters.from, filters.to), [filters.from, filters.to, sales.data]);
  const salesTypeData = useMemo(() => buildSalesTypeData(sales.data ?? [], kpis), [kpis, sales.data]);
  const topProductData = useMemo(() => buildTopProducts(topProducts.data ?? []), [topProducts.data]);
  const expiryData = useMemo(() => [
    { name: 'Expires', value: kpis?.expiredLotsCount ?? fefo.kpis.expired },
    { name: '<30 jours', value: kpis?.expiring30DaysCount ?? fefo.kpis.expiring30 },
    { name: '<90 jours', value: kpis?.expiring90DaysCount ?? fefo.kpis.expiring90 },
  ], [fefo.kpis.expired, fefo.kpis.expiring30, fefo.kpis.expiring90, kpis]);
  const receivableData = useMemo(() => buildReceivableStatus(receivables.data ?? [], kpis?.openReceivables ?? 0), [kpis?.openReceivables, receivables.data]);
  const stockCategoryData = useMemo(() => buildStockCategoryData(stock.data ?? []), [stock.data]);
  const alerts = useMemo(() => buildAlerts(kpis, fefo.rows, receivables.data ?? [], cash.data ?? []), [cash.data, fefo.rows, kpis, receivables.data]);
  const notificationSummary = useMemo(() => ({
    critical: notifications.filter((notification) => notification.priority === 'CRITICAL').length,
    warnings: notifications.filter((notification) => notification.priority === 'WARNING').length,
  }), [notifications]);

  function applyPeriod(next: PeriodPreset) {
    setPeriod(next);
    if (next !== 'custom') setFilters((current) => ({ ...periodFilters(next, today), siteId: current.siteId }));
  }

  if (!canSeeReports) {
    return <div className="card"><h1>Dashboard BI</h1><p className="form-error">Acces refuse : permission reports.dashboard requise.</p></div>;
  }

  const urgent = alerts.filter((alert) => alert.tone !== 'success');
  const cashTotal = salesTypeData.reduce((sum, entry) => sum + entry.value, 0);
  const periodLabels: Array<[PeriodPreset, string]> = [['today', "Aujourd'hui"], ['7d', '7 jours'], ['30d', '30 jours'], ['month', 'Ce mois'], ['custom', 'Libre']];

  return (
    <div className="dash">
      <header className="dash-head">
        <div>
          <h1>Tableau de bord</h1>
          <p className="muted">
            Bonjour {currentUser?.fullName ?? currentUser?.role ?? 'Admin'}. {selectedSite?.siteName ?? 'Tous les sites'}, devise {kpis?.baseCurrency ?? 'USD'}
            {exchangeRate.data ? `, 1 USD = ${formatMoney(exchangeRate.data.rate, 'CDF')}` : ''}.
          </p>
        </div>
        <div className="dash-filters">
          <select aria-label="Site" className="input compact-input" value={filters.siteId ?? ''} onChange={(event) => setFilters({ ...filters, siteId: event.target.value || undefined })}>
            <option value="">Tous les sites</option>
            {(sites.data ?? []).map((site) => <option key={site.siteId} value={site.siteId}>{site.siteName}</option>)}
          </select>
          <div aria-label="Periode" className="dash-segments" role="group">
            {periodLabels.map(([value, text]) => (
              <button aria-pressed={period === value} className={period === value ? 'is-on' : ''} key={value} onClick={() => applyPeriod(value)} type="button">{text}</button>
            ))}
          </div>
          {period === 'custom' && (
            <>
              <input aria-label="Du" className="input compact-input" type="date" value={filters.from ?? ''} onChange={(event) => setFilters({ ...filters, from: event.target.value })} />
              <input aria-label="Au" className="input compact-input" type="date" value={filters.to ?? ''} onChange={(event) => setFilters({ ...filters, to: event.target.value })} />
            </>
          )}
        </div>
      </header>

      {reportErrors.length > 0 && <p className="form-error">{reportErrors.length} rapport(s) indisponible(s). {apiErrorMessage(reportErrors[0].error)}</p>}

      <section aria-label="A traiter" className="dash-todo">
        <h2>A traiter</h2>
        {urgent.length === 0 ? (
          <p className="dash-todo-ok">Rien d'urgent : stock, FEFO, creances et caisse sont en ordre.</p>
        ) : (
          <ul>
            {urgent.map((alert) => (
              <li className={`dash-todo-item is-${alert.tone}`} key={alert.title}>
                <Link to={alert.to}>
                  <strong>{alert.value}</strong>
                  <span>
                    <b>{alert.title}</b>
                    <small>{alert.message}</small>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {canSeeNotifications && (
          <Link className="dash-notif" to="/notifications">
            {notificationSummary.critical} critique(s), {notificationSummary.warnings} avertissement(s) dans les notifications
          </Link>
        )}
      </section>

      {isLoadingCore ? <div className="card"><p className="loading-state">Chargement des indicateurs...</p></div> : (
        <section className="dash-groups">
          <div className="dash-group">
            <h2>Ventes</h2>
            <p className="dash-hero">{formatMoney(kpis?.revenueToday ?? 0, 'USD')}</p>
            <p className="dash-hero-label">chiffre d'affaires du jour</p>
            <dl>
              <div><dt>CA du mois</dt><dd>{formatMoney(kpis?.revenueMonth ?? 0, 'USD')}</dd></div>
              <div><dt>Marge estimee</dt><dd>{formatMoney(kpis?.estimatedGrossMargin ?? 0, 'USD')}</dd></div>
            </dl>
          </div>
          <div className="dash-group">
            <h2>Stock</h2>
            <p className="dash-hero">{formatMoney(kpis?.stockValueSale ?? 0, 'USD')}</p>
            <p className="dash-hero-label">valeur de stock au prix de vente</p>
            <dl>
              <div><dt>Lots a moins de 30 jours</dt><dd className={(kpis?.expiring30DaysCount ?? 0) > 0 ? 'is-warning' : ''}>{kpis?.expiring30DaysCount ?? fefo.kpis.expiring30}</dd></div>
              <div><dt>Sante FEFO</dt><dd className={fefo.health < 80 ? 'is-danger' : fefo.health < 95 ? 'is-warning' : ''}>{fefo.health} %</dd></div>
            </dl>
          </div>
          <div className="dash-group">
            <h2>Tresorerie</h2>
            <p className="dash-hero">{formatMoney(kpis?.totalCashPayments ?? 0, 'USD')}</p>
            <p className="dash-hero-label">encaisse en caisse sur la periode</p>
            <dl>
              <div><dt>Creances ouvertes</dt><dd className={(kpis?.openReceivables ?? 0) > 0 ? 'is-warning' : ''}>{formatMoney(kpis?.openReceivables ?? 0, 'USD')}</dd></div>
            </dl>
          </div>
        </section>
      )}

      <section className="dash-charts dash-charts-main">
        <ChartCard title="Chiffre d'affaires par jour">
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={salesByDay} margin={{ left: 0, right: 8, top: 8 }}>
              <CartesianGrid stroke="var(--line)" vertical={false} />
              <XAxis dataKey="date" tick={axisTick} tickLine={false} axisLine={{ stroke: 'var(--line)' }} />
              <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={compact} width={48} />
              <Tooltip {...tooltipProps} formatter={(value) => [formatMoney(Number(value), 'USD'), 'CA']} />
              <Area type="monotone" dataKey="revenue" stroke="var(--primary)" strokeWidth={2} fill="var(--primary)" fillOpacity={0.12} dot={false} activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2 }} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Produits les plus vendus">
          {topProductData.length === 0 ? <p className="empty-state">Aucune vente sur la periode.</p> : (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={topProductData} layout="vertical" margin={{ left: 4, right: 12 }}>
                <CartesianGrid stroke="var(--line)" horizontal={false} />
                <XAxis type="number" tick={axisTick} tickLine={false} axisLine={false} />
                <YAxis dataKey="name" type="category" tick={axisTick} tickLine={false} axisLine={false} width={120} />
                <Tooltip {...tooltipProps} />
                <Bar dataKey="value" fill="var(--primary)" radius={[0, 4, 4, 0]} barSize={14} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </section>

      <section className="dash-charts dash-charts-row">
        <ChartCard title="Lots par echeance">
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={expiryData} margin={{ left: 0, right: 8, top: 8 }}>
              <CartesianGrid stroke="var(--line)" vertical={false} />
              <XAxis dataKey="name" tick={axisTick} tickLine={false} axisLine={{ stroke: 'var(--line)' }} />
              <YAxis allowDecimals={false} tick={axisTick} tickLine={false} axisLine={false} width={32} />
              <Tooltip {...tooltipProps} formatter={(value) => [value, 'Lots']} />
              <Bar dataKey="value" radius={[4, 4, 0, 0]} barSize={36}>
                {expiryData.map((entry, index) => <Cell fill={['var(--danger)', 'var(--warning)', 'var(--accent)'][index]} key={entry.name} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Cash et assurance">
          {cashTotal === 0 ? <p className="empty-state">Aucune vente sur la periode.</p> : (
            <div className="dash-split">
              <div aria-hidden="true" className="dash-split-bar">
                {salesTypeData.map((entry, index) => (
                  <span className={`dash-split-seg seg-${index}`} key={entry.name} style={{ width: `${(entry.value / cashTotal) * 100}%` }} />
                ))}
              </div>
              <ul>
                {salesTypeData.map((entry, index) => (
                  <li key={entry.name}>
                    <i className={`dash-dot seg-${index}`} />
                    <span>{entry.name === 'CASH' ? 'Cash' : 'Assurance'}</span>
                    <strong>{formatMoney(entry.value, 'USD')}</strong>
                    <small>{Math.round((entry.value / cashTotal) * 100)} %</small>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </ChartCard>
        <ChartCard title="Creances par statut">
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={receivableData} margin={{ left: 0, right: 8, top: 8 }}>
              <CartesianGrid stroke="var(--line)" vertical={false} />
              <XAxis dataKey="name" tick={axisTick} tickLine={false} axisLine={{ stroke: 'var(--line)' }} />
              <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={compact} width={44} />
              <Tooltip {...tooltipProps} formatter={(value) => [formatMoney(Number(value), 'USD'), 'Montant']} />
              <Bar dataKey="value" fill="var(--primary)" radius={[4, 4, 0, 0]} barSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </section>

      <section className="dash-charts">
        <ChartCard title="Valeur du stock par categorie">
          {stockCategoryData.length === 0 ? <p className="empty-state">Aucun stock valorise.</p> : (
            <ResponsiveContainer width="100%" height={Math.max(180, stockCategoryData.length * 34)}>
              <BarChart data={stockCategoryData} layout="vertical" margin={{ left: 4, right: 12 }}>
                <CartesianGrid stroke="var(--line)" horizontal={false} />
                <XAxis type="number" tick={axisTick} tickLine={false} axisLine={false} tickFormatter={compact} />
                <YAxis dataKey="name" type="category" tick={axisTick} tickLine={false} axisLine={false} width={150} />
                <Tooltip {...tooltipProps} formatter={(value) => [formatMoney(Number(value), 'USD'), 'Valeur']} />
                <Bar dataKey="value" fill="var(--primary)" radius={[0, 4, 4, 0]} barSize={14} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </section>

      <ReportTable title="Detail des produits les plus vendus" rows={topProducts.data ?? []} />
    </div>
  );
}

function ChartCard({ title, children }: { title: string; children: ReactNode }) {
  return <div className="card dash-chart"><h2>{title}</h2><div>{children}</div></div>;
}

function ReportTable({ title, rows }: { title: string; rows: Array<Record<string, unknown>> }) {
  const columns = Object.keys(rows[0] ?? {}).slice(0, 8);
  return <div className="card"><h2>{title}</h2>{rows.length === 0 ? <p className="empty-state">Aucune donnee pour la periode.</p> : <div className="table-wrap"><table className="data-table"><thead><tr>{columns.map((column) => <th key={column}>{label(column)}</th>)}</tr></thead><tbody>{rows.slice(0, 10).map((row, index) => <tr key={index}>{columns.map((column) => <td key={column}>{formatCell(column, row[column], row)}</td>)}</tr>)}</tbody></table></div>}</div>;
}

function periodFilters(period: PeriodPreset, today = new Date()): ReportFilters {
  const end = dateIso(today);
  const start = new Date(today);
  if (period === 'today') return { from: end, to: end };
  if (period === '7d') start.setDate(start.getDate() - 6);
  if (period === '30d') start.setDate(start.getDate() - 29);
  if (period === 'month') start.setDate(1);
  return { from: dateIso(start), to: end };
}

function dateIso(date: Date) {
  return date.toISOString().slice(0, 10);
}

function buildSalesByDay(rows: Array<Record<string, unknown>>, from?: string, to?: string) {
  const map = new Map<string, number>();
  const start = from ? new Date(from) : new Date();
  const end = to ? new Date(to) : new Date();
  for (const day = new Date(start); day <= end; day.setDate(day.getDate() + 1)) map.set(dateIso(day), 0);
  for (const row of rows) {
    const date = String(row.saleDate ?? row.date ?? row.createdAt ?? '').slice(0, 10);
    const amount = numberFrom(row.totalAmount, row.revenue, row.amount);
    if (date) map.set(date, (map.get(date) ?? 0) + amount);
  }
  return Array.from(map.entries()).map(([date, revenue]) => ({ date: formatDate(date).slice(0, 5), revenue }));
}

function buildSalesTypeData(rows: Array<Record<string, unknown>>, kpis?: { totalCashSales?: number; totalInsuranceSales?: number }) {
  const cash = rows.reduce((sum, row) => String(row.saleType ?? row.type ?? '').toUpperCase().includes('CASH') ? sum + numberFrom(row.totalAmount, row.revenue, row.amount) : sum, 0);
  const insurance = rows.reduce((sum, row) => String(row.saleType ?? row.type ?? '').toUpperCase().includes('INSURANCE') ? sum + numberFrom(row.totalAmount, row.revenue, row.amount) : sum, 0);
  return [
    { name: 'CASH', value: cash || kpis?.totalCashSales || 0 },
    { name: 'ASSURANCE', value: insurance || kpis?.totalInsuranceSales || 0 },
  ];
}

function buildTopProducts(rows: Array<Record<string, unknown>>) {
  return rows.slice(0, 8).map((row, index) => ({
    name: String(row.commercialName ?? row.articleName ?? row.productName ?? row.articleCode ?? `Produit ${index + 1}`).slice(0, 28),
    value: numberFrom(row.quantitySold, row.quantity, row.totalQuantity, row.totalAmount, row.revenue),
  }));
}

function buildReceivableStatus(rows: Array<Record<string, unknown>>, openAmount: number) {
  if (rows.length === 0) return [{ name: 'Ouvertes', value: openAmount }];
  const map = new Map<string, number>();
  for (const row of rows) {
    const status = String(row.status ?? 'Ouvertes');
    map.set(status, (map.get(status) ?? 0) + numberFrom(row.balance, row.amountDue, row.amount));
  }
  return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
}

function buildStockCategoryData(rows: Array<Record<string, unknown>>) {
  const map = new Map<string, number>();
  for (const row of rows) {
    const category = String(row.categoryName ?? row.category ?? 'Non classe');
    map.set(category, (map.get(category) ?? 0) + numberFrom(row.saleValue, row.stockValue, row.purchaseValue));
  }
  return Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, value]) => ({ name: name.slice(0, 24), value }));
}

function buildAlerts(kpis: any, fefoRows: any[], receivables: Array<Record<string, unknown>>, cash: Array<Record<string, unknown>>) {
  const criticalFefo = fefoRows.filter((row) => row.priority === 'EXPIRED' || row.priority === 'RED').slice(0, 3);
  const openReceivables = numberFrom(kpis?.openReceivables);
  return [
    { to: '/stocks', title: 'Produits en rupture', value: kpis?.lowStockProductsCount ?? 0, tone: (kpis?.lowStockProductsCount ?? 0) > 0 ? 'warning' : 'success', message: 'Verifier les seuils de stock et les commandes fournisseur.' },
    { to: '/fefo/rotation', title: 'FEFO a traiter', value: criticalFefo.length, tone: criticalFefo.length ? 'danger' : 'success', message: criticalFefo[0]?.articleName ? `Priorite : ${criticalFefo[0].articleName}` : 'Aucune urgence FEFO critique.' },
    { to: '/fefo/rotation', title: 'Lots expires', value: kpis?.expiredLotsCount ?? 0, tone: (kpis?.expiredLotsCount ?? 0) > 0 ? 'danger' : 'success', message: 'Retirer les lots expires du flux de vente.' },
    { to: '/insurance/receivables', title: 'Creances ouvertes', value: formatMoney(openReceivables, 'USD'), tone: openReceivables > 0 ? 'warning' : 'success', message: receivables.length ? 'Suivre les paiements assurances ouverts.' : 'Aucune creance ouverte significative.' },
    { to: '/cash', title: 'Caisse du jour', value: cash.length ? 'Active' : 'A surveiller', tone: cash.length ? 'success' : 'warning', message: cash.length ? 'Des mouvements caisse existent sur la periode.' : 'Verifier l ouverture caisse si vente comptoir.' },
  ];
}

function numberFrom(...values: unknown[]) {
  for (const value of values) {
    const number = Number(value ?? 0);
    if (Number.isFinite(number) && number !== 0) return number;
  }
  return 0;
}

const COLUMN_LABELS: Record<string, string> = {
  commercialName: 'Produit',
  articleName: 'Produit',
  productName: 'Produit',
  articleCode: 'Code',
  quantitySold: 'Quantite vendue',
  quantity: 'Quantite',
  totalQuantity: 'Quantite',
  totalAmount: 'Montant',
  revenue: "Chiffre d'affaires",
  grossMargin: 'Marge',
  categoryName: 'Categorie',
};

function label(value: string) {
  if (COLUMN_LABELS[value]) return COLUMN_LABELS[value];
  return value.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
}

function formatCell(key: string, value: unknown, row: Record<string, unknown>) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return moneyKeys.has(key) ? formatMoney(value, String(row.currencyCode ?? row.baseCurrency ?? 'USD'), String(row.currencySymbol ?? '$')) : value.toString();
  return String(value);
}
