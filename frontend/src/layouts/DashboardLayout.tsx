import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { CommandPalette } from '../ui/CommandPalette';
import { Icon, IconName } from '../ui/icons';
import { landingPathForUser } from '../auth/landing';
import { canReadNotifications, readNotificationState, useGeneratedNotifications } from '../modules/notifications/notifications-data';

type NavLinkItem = [to: string, label: string, permission?: string];
type NavGroup = { title: string; icon: string; links: NavLinkItem[] };

const GROUP_ICONS: Record<string, IconName> = {
  Pilotage: 'gauge',
  Ventes: 'cart',
  'Admin Offline': 'wifiOff',
  Stock: 'boxes',
  Administration: 'settings',
  Referentiel: 'book',
  'Assurances & Creances': 'shield',
  Finance: 'landmark',
  BI: 'bars',
  Rapports: 'file',
  Analyses: 'trend',
};

export function DashboardLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    accessToken,
    currentUser,
    permissions,
    availableOrganizations,
    availableSites,
    loading,
    offlineAuthenticated,
    switchOrganization,
    switchSite,
    logout: clearAuth,
  } = useAuth();
  const [theme, setTheme] = useState(localStorage.getItem('theme') || 'light');
  const [collapsed, setCollapsed] = useState(localStorage.getItem('rail-collapsed') === '1');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [notificationState, setNotificationState] = useState(() => readNotificationState());
  const canSeeNotifications = canReadNotifications(permissions, currentUser?.role);
  const { notifications } = useGeneratedNotifications(notificationState, canSeeNotifications);
  const unreadCount = notifications.filter((notification) => notification.status === 'UNREAD').length;
  const isOfflineWorkspace = location.pathname === '/pos' || location.pathname.startsWith('/offline/') || location.pathname.startsWith('/offline-admin/');
  const groups = useMemo<NavGroup[]>(() => [
    {
      title: 'Pilotage',
      icon: 'TB',
      links: [
        [permissions.includes('reports.dashboard') ? '/reports/dashboard' : '/dashboard', permissions.includes('reports.dashboard') ? 'Dashboard BI' : 'Dashboard', undefined],
        ['/notifications', 'Notifications', undefined],
        ['/activity', 'Activite recente', 'audit.read'],
        ['/chat', 'Messagerie', 'chat.read'],
        ['/profile', 'Mon profil', undefined],
      ],
    },
    {
      title: 'Ventes',
      icon: 'VN',
      links: [
        ['/pos', 'POS', 'sales.create'],
        ['/sales/price-checks', 'Verification de prix', 'price_checks.create'],
        ['/sales/dashboard', 'Dashboard ventes', 'sales.read'],
        ['/sales/list', 'Liste des ventes', 'sales.read'],
        ['/sales/advance', 'Paiements en avance', 'sales.read'],
        ['/customer-returns', 'Retours clients', 'customer_returns.read'],
        ['/cash', 'Caisse', 'cash_registers.read'],
      ],
    },
    {
      title: 'Admin Offline',
      icon: 'OA',
      links: [
        ['/offline-admin/dashboard', 'Dashboard offline', 'pos_offline.admin.read'],
        ['/offline-admin/workstations', 'Postes offline', 'pos_offline.workstations.read'],
        ['/offline-admin/allocations', 'Allocations offline', 'offline_allocations.read'],
        ['/offline-admin/cash-sessions', 'Caisses offline', 'pos_sync.read'],
        ['/offline-admin/conflicts', 'Conflits offline', 'pos_sync.conflicts.read'],
        ['/offline-admin/logs', 'Journal offline', 'pos_sync.logs.read'],
        ['/offline/synchronisation', 'Synchronisation', 'pos_sync.read'],
        ['/offline/poste', 'Parametres du poste', 'pos_sync.read'],
      ],
    },
    {
      title: 'Stock',
      icon: 'ST',
      links: [
        ['/purchases', 'Achats', 'purchases.read'],
        ['/stocks', 'Stocks', 'stocks.read'],
        ['/inventories', 'Inventaires', 'inventories.read'],
        ['/transfers', 'Transferts', 'transfers.read'],
        ['/lots', 'Lots', 'lots.read'],
        ['/fefo/highlight', 'Produits a mettre en avant', 'lots.read'],
        ['/fefo/rotation', 'Rotation des rayons', 'lots.read'],
      ],
    },
    {
      title: 'Administration',
      icon: 'AD',
      links: [
        ['/users', 'Utilisateurs', 'users.read'],
        ['/roles', 'Roles', 'roles.read'],
        ['/permissions', 'Permissions', 'permissions.read'],
        ['/sites', 'Sites', 'sites.read'],
        ['/administration/cash-registers', 'Caisses', 'cash_registers.read'],
        ['/administration/workstations', 'Postes de travail', 'cash_registers.read'],
        ['/administration/general-settings', 'Parametres generaux', 'settings.exchange_rate.read'],
        ['/settings/exchange-rate', 'Taux de change', 'settings.exchange_rate.read'],
        ['/administration/numbering', 'Numerotation', 'articles.read'],
        ['/administration/audit-logs', 'Journaux audit', 'audit.read'],
        ['/administration/company', 'Entreprise', 'sites.read'],
        ['/administration/backups', 'Sauvegardes', 'permissions.read'],
      ],
    },
    {
      title: 'Référentiel',
      icon: 'RF',
      links: [
        ['/articles', 'Articles', 'articles.read'],
        ['/product-units', 'Unités de mesure', 'product_units.read'],
        ['/categories', 'Categories', 'categories.read'],
        ['/sub-categories', 'Sous-categories', 'sub_categories.read'],
        ['/galenic-forms', 'Formes', 'galenic_forms.read'],
        ['/administration-routes', 'Voies', 'administration_routes.read'],
        ['/product-types', 'Types produits', 'product_types.read'],
        ['/suppliers', 'Fournisseurs', 'suppliers.read'],
        ['/customers', 'Clients', 'customers.read'],
      ],
    },
    {
      title: 'Assurances & Créances',
      icon: 'AS',
      links: [
        ['/insurance/dashboard', 'Tableau de bord', 'receivables.read'],
        ['/insurance/receivables', 'Creances', 'receivables.read'],
        ['/insurance/batches', 'Bordereaux', 'receivables.read'],
        ['/insurance/payments', 'Paiements', 'receivables.pay'],
        ['/insurance/disputes', 'Litiges', 'receivables.read'],
        ['/insurance/reminders', 'Relances', 'receivables.read'],
        ['/insurance/history', 'Historique', 'receivables.read'],
        ['/organizations', 'Organisations', 'organizations.read'],
        ['/insurance-plans', 'Plans assurance', 'insurance_plans.read'],
        ['/memberships', 'Memberships', 'memberships.read'],
      ],
    },
    {
      title: 'Finance',
      icon: 'FI',
      links: [
        ['/accounting/accounts', 'Comptes', 'accounting.read'],
        ['/accounting/journals', 'Journaux', 'accounting.read'],
        ['/accounting/entries', 'Ecritures', 'accounting.read'],
        ['/accounting/general-ledger', 'Grand livre', 'accounting.general_ledger'],
        ['/accounting/trial-balance', 'Balance', 'accounting.trial_balance'],
      ],
    },
    {
      title: 'BI',
      icon: 'BI',
      links: [
        ['/reports/dashboard', 'Dashboard BI', 'reports.dashboard'],
      ],
    },
    {
      title: 'Rapports',
      icon: 'RP',
      links: [
        ['/reports', 'Centre de rapports', 'reports.dashboard'],
        ['/reports/sales-report', 'Ventes', 'reports.sales'],
        ['/reports/purchases-report', 'Achats', 'purchases.read'],
        ['/reports/stocks-report', 'Stocks', 'reports.stock'],
        ['/reports/inventories-report', 'Inventaires', 'inventories.read'],
        ['/reports/fefo-report', 'FEFO', 'reports.expiry'],
        ['/reports/cash-report', 'Caisse', 'reports.cash'],
        ['/reports/insurance-report', 'Assurances', 'reports.receivables'],
        ['/reports/margins-report', 'Marges', 'reports.margins'],
      ],
    },
    {
      title: 'Analyses',
      icon: 'AN',
      links: [
        ['/analytics', 'Vue ensemble', 'reports.dashboard'],
        ['/analytics/abc', 'ABC / Pareto', 'reports.sales'],
        ['/analytics/stock-rotation', 'Rotation stocks', 'reports.stock'],
        ['/analytics/dormant-products', 'Produits dormants', 'reports.stock'],
        ['/analytics/margins', 'Marges', 'reports.margins'],
        ['/analytics/suppliers', 'Fournisseurs', 'purchases.read'],
        ['/analytics/sellers', 'Vendeurs', 'reports.sales'],
      ],
    },
  ], [permissions]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('rail-collapsed', collapsed ? '1' : '0');
  }, [collapsed]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((current) => !current);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    function refreshNotificationState() {
      setNotificationState(readNotificationState());
    }
    window.addEventListener('storage', refreshNotificationState);
    window.addEventListener('notifications-updated', refreshNotificationState);
    return () => {
      window.removeEventListener('storage', refreshNotificationState);
      window.removeEventListener('notifications-updated', refreshNotificationState);
    };
  }, []);

  if (loading) return <main className="content"><p className="loading-state">Chargement du profil...</p></main>;
  if (!accessToken && !offlineAuthenticated) return <Navigate to="/login" replace />;
  if (!currentUser) return <Navigate to="/login" replace />;
  if (!accessToken && offlineAuthenticated && location.pathname !== '/pos' && !location.pathname.startsWith('/offline/')) {
    return <Navigate to="/pos" replace />;
  }

  function logout() {
    clearAuth();
    navigate('/login');
  }

  async function handleOrganizationChange(tenantId: string) {
    const user = await switchOrganization(tenantId);
    if (!user.siteId) {
      navigate('/site-select');
      return;
    }
    navigate(landingPathForUser(user));
  }

  async function handleSiteChange(siteId: string) {
    const user = await switchSite(siteId);
    navigate(landingPathForUser(user));
  }

  if (isOfflineWorkspace) {
    return (
      <main className="content offline-host-content">
        {offlineAuthenticated ? (
          <section className="card compact-card">
            <p className="muted">
              Session hors ligne restauree.
            </p>
          </section>
        ) : null}
        <Outlet />
      </main>
    );
  }

  const visibleGroups = groups
    .map((group) => ({
      ...group,
      links: group.links.filter(([to, , permission]) => {
        if (to === '/notifications') return canSeeNotifications;
        if (to === '/product-units' && currentUser?.role === 'SUPER_ADMIN') return true;
        return !permission || permissions.includes(permission);
      }),
    }))
    .filter((group) => group.links.length > 0);
  const paletteEntries = visibleGroups.flatMap((group) =>
    group.links.map(([to, label]) => ({ to, label, group: group.title })),
  );
  const currentSiteName = availableSites.find((site) => site.id === currentUser.siteId)?.name ?? 'Pharmacie';
  const displayName = currentUser.fullName || currentUser.email || 'Utilisateur';
  const initial = displayName.trim().charAt(0).toUpperCase();

  function toggleGroup(title: string, isOpen: boolean) {
    if (collapsed) {
      setCollapsed(false);
      setOpenGroups((current) => ({ ...current, [title]: true }));
      return;
    }
    setOpenGroups((current) => ({ ...current, [title]: !isOpen }));
  }

  return (
    <div className={`layout erp-layout shell${collapsed ? ' shell-collapsed' : ''}`}>
      <aside aria-label="Navigation principale" className="rail">
        <div className="rail-brand">
          <span aria-hidden="true" className="rail-mark"><Icon name="cross" size={20} strokeWidth={2.4} /></span>
          <div className="rail-brand-text">
            <strong>PharmaERP</strong>
            <span>{currentSiteName}</span>
          </div>
        </div>
        <button aria-label="Aller à une page" className="rail-search" onClick={() => setPaletteOpen(true)} type="button">
          <Icon name="search" size={16} />
          <span>Aller à…</span>
          <kbd>Ctrl K</kbd>
        </button>
        <nav className="rail-nav">
          {visibleGroups.map((group) => {
            const containsActive = group.links.some(([to]) => isActiveNavLink(location.pathname, to));
            const isOpen = !collapsed && (openGroups[group.title] ?? containsActive);
            return (
              <section className={`rail-group${containsActive ? ' is-active' : ''}`} key={group.title}>
                <button
                  aria-expanded={isOpen}
                  className="rail-group-head"
                  onClick={() => toggleGroup(group.title, isOpen)}
                  title={group.title}
                  type="button"
                >
                  <Icon name={GROUP_ICONS[group.title] ?? 'file'} />
                  <span>{group.title}</span>
                  <Icon className="rail-chevron" name="chevron" size={14} />
                </button>
                {isOpen && (
                  <div className="rail-links">
                    {group.links.map(([to, label]) => (
                      <Link
                        aria-current={isActiveNavLink(location.pathname, to) ? 'page' : undefined}
                        className={`rail-link${isActiveNavLink(location.pathname, to) ? ' active' : ''}`}
                        key={to}
                        to={to}
                      >
                        {label}
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </nav>
        <div className="rail-foot">
          <Link className="rail-user" title="Mon profil" to="/profile">
            <span className="rail-avatar">{initial}</span>
            <span className="rail-user-text">
              <strong>{displayName}</strong>
              <span>{currentUser.role}</span>
            </span>
          </Link>
          <button
            aria-label={collapsed ? 'Déplier le menu' : 'Replier le menu'}
            className="icon-button"
            onClick={() => setCollapsed((current) => !current)}
            title={collapsed ? 'Déplier le menu' : 'Replier le menu'}
            type="button"
          >
            <Icon name="panel" />
          </button>
        </div>
      </aside>
      <main className="content erp-content">
        <div className="app-topbar">
          <div className="topbar-context context-switcher" aria-label="Contexte actif">
            <select
              aria-label="Organisation"
              className="input compact-select"
              disabled={availableOrganizations.length <= 1}
              value={currentUser.tenantId}
              onChange={(event) => handleOrganizationChange(event.target.value)}
            >
              {availableOrganizations.map((organization) => (
                <option key={organization.id} value={organization.id}>
                  {organization.code ?? organization.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Site"
              className="input compact-select"
              disabled={availableSites.length <= 1}
              value={currentUser.siteId ?? ''}
              onChange={(event) => handleSiteChange(event.target.value)}
            >
              <option value="" disabled>Site</option>
              {availableSites.map((site) => (
                <option key={site.id} value={site.id}>
                  {site.name}
                </option>
              ))}
            </select>
          </div>
          <div className="topbar-actions">
            <button
              aria-label={theme === 'dark' ? 'Passer au thème clair' : 'Passer au thème sombre'}
              className="topbar-btn"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              title={theme === 'dark' ? 'Thème clair' : 'Thème sombre'}
              type="button"
            >
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
            </button>
            <Link className="notification-bell" to="/notifications" aria-label="Notifications">
              <Icon name="bell" />
              {unreadCount > 0 && <strong>{unreadCount}</strong>}
            </Link>
            <button aria-label="Se déconnecter" className="topbar-btn" onClick={logout} title="Se déconnecter" type="button">
              <Icon name="logout" />
            </button>
          </div>
        </div>
        {offlineAuthenticated ? (
          <section className="card compact-card">
            <p className="muted">
              Session hors ligne restauree.
            </p>
          </section>
        ) : null}
        <Outlet />
      </main>
      {paletteOpen && <CommandPalette entries={paletteEntries} onClose={() => setPaletteOpen(false)} />}
    </div>
  );
}

function isActiveNavLink(pathname: string, to: string) {
  const target = to.split('?')[0];
  if (target === '/') return pathname === '/';
  return pathname === target || pathname.startsWith(`${target}/`);
}
