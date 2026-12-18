// TW Fitness Management — routing
import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate, NavLink, Outlet } from 'react-router-dom';
import { StoreProvider, useStore } from './store/store';
import { Sidebar, Topbar, DemoBanner, PermissionDenied, GlobalPalette } from './layout/AppShell';
import { ConfirmDialog, ToastStack } from './components/ui';
import { ROLE_LABELS, type Permission } from './auth/permissions';

import OverviewPage from './pages/Overview';
import MembersPage from './pages/Members';
import MemberProfilePage from './pages/MemberProfile';
import PlansPage from './pages/Plans';
import AttendancePage from './pages/Attendance';
import TrainersPage from './pages/Trainers';
import ClassesPage from './pages/Classes';
import WorkoutsPage from './pages/Workouts';
import PTPage from './pages/PT';
import PaymentsPage from './pages/Payments';
import ExpensesPage from './pages/Expenses';
import ReportsPage from './pages/Reports';
import SettingsPage from './pages/Settings';
import PortalPage from './pages/Portal';
import EquipmentPage from './pages/Equipment';

const ROUTE_META: Array<{ match: (p: string) => boolean; title: string; crumbs: (p: string) => Array<{ label: string; to?: string }> }> = [
  { match: (p) => p.startsWith('/overview'), title: 'Overview', crumbs: () => [{ label: 'Main' }, { label: 'Overview' }] },
  { match: (p) => p.startsWith('/members'), title: 'Members', crumbs: () => [{ label: 'Main' }, { label: 'Members', to: '/members' }] },
  { match: (p) => p.startsWith('/plans'), title: 'Membership Plans', crumbs: () => [{ label: 'Main' }, { label: 'Membership Plans' }] },
  { match: (p) => p.startsWith('/attendance'), title: 'Attendance & Check-in', crumbs: () => [{ label: 'Main' }, { label: 'Attendance' }] },
  { match: (p) => p.startsWith('/trainers'), title: 'Trainers & Staff', crumbs: () => [{ label: 'Operations' }, { label: 'Trainers & Staff' }] },
  { match: (p) => p.startsWith('/classes'), title: 'Classes & Bookings', crumbs: () => [{ label: 'Operations' }, { label: 'Classes & Bookings' }] },
  { match: (p) => p.startsWith('/workouts'), title: 'Workout Plans', crumbs: () => [{ label: 'Operations' }, { label: 'Workout Plans' }] },
  { match: (p) => p.startsWith('/pt'), title: 'Personal Training', crumbs: () => [{ label: 'Operations' }, { label: 'Personal Training' }] },
  { match: (p) => p.startsWith('/equipment'), title: 'Equipment', crumbs: () => [{ label: 'Operations' }, { label: 'Equipment' }] },
  { match: (p) => p.startsWith('/payments'), title: 'Payments', crumbs: () => [{ label: 'Finance' }, { label: 'Payments' }] },
  { match: (p) => p.startsWith('/expenses'), title: 'Expenses', crumbs: () => [{ label: 'Finance' }, { label: 'Expenses' }] },
  { match: (p) => p.startsWith('/reports'), title: 'Reports', crumbs: () => [{ label: 'Finance' }, { label: 'Reports' }] },
  { match: (p) => p.startsWith('/settings'), title: 'Settings', crumbs: () => [{ label: 'System' }, { label: 'Settings' }] },
  { match: (p) => p.startsWith('/portal'), title: 'Member Portal', crumbs: () => [{ label: 'System' }, { label: 'Member Portal' }] },
];

function getPageMeta(pathname: string) {
  return ROUTE_META.find((r) => r.match(pathname)) || ROUTE_META[0];
}

const Require: React.FC<{ perm?: Permission; children: React.ReactNode }> = ({ perm, children }) => {
  const { can, role } = useStore();
  if (perm && !can(perm)) return <PermissionDenied role={role} />;
  return <>{children}</>;
};

const AdminShell: React.FC = () => {
  const location = useLocation();
  const { role } = useStore();
  const meta = getPageMeta(location.pathname);

  if (role === 'member') return <Navigate to="/portal" replace />;

  return (
    <div className="app">
      <Sidebar />
      <div className={useStore().sidebarCollapsed ? 'main sidebar-collapsed' : 'main'}>
        <DemoBanner />
        <Topbar title={meta.title} crumbs={meta.crumbs(location.pathname)} />
        <main className="page" key={location.pathname}>
          <div className="route-fade">
            <Outlet />
          </div>
        </main>
        <MobileBottomNav />
      </div>
    </div>
  );
};

const MobileBottomNav: React.FC = () => {
  const location = useLocation();
  const items = [
    { to: '/overview', label: 'Overview', icon: 'M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z' },
    { to: '/members', label: 'Members', icon: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75' },
    { to: '/attendance', label: 'Check-in', icon: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3' },
    { to: '/payments', label: 'Payments', icon: 'M3 6h18v12H3zM3 10h18M7 15h4' },
    { to: '/portal', label: 'Portal', icon: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM12 18h.01' },
  ];
  return (
    <nav className="bottom-nav" aria-label="Mobile navigation">
      {items.map((it) => {
        const active = location.pathname.startsWith(it.to);
        return (
          <NavLink key={it.to} to={it.to} className={active ? 'active' : ''}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d={it.icon} />
            </svg>
            {it.label}
          </NavLink>
        );
      })}
    </nav>
  );
};

/** Global keyboard shortcut: Ctrl/Cmd+K opens the search palette. */
function useGlobalHotkeys() {
  const { setPaletteOpen } = useStore();
  const navigate = useNavigate();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen(true);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        navigate('/attendance');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setPaletteOpen, navigate]);
}

const ShellRouter: React.FC = () => {
  useGlobalHotkeys();
  const { ready } = useStore();
  if (!ready) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}>
        <div className="center">
          <div className="brand-logo" style={{ margin: '0 auto 12px', width: 46, height: 46 }}>
            <svg viewBox="0 0 24 24" fill="currentColor" width="24" height="24"><rect x="1.5" y="8" width="3.4" height="8" rx="1.2" /><rect x="19.1" y="8" width="3.4" height="8" rx="1.2" /><rect x="5.6" y="5.4" width="3" height="13.2" rx="1.2" /><rect x="15.4" y="5.4" width="3" height="13.2" rx="1.2" /><rect x="8.6" y="9.7" width="6.8" height="4.6" rx="1.4" /></svg>
          </div>
          <div className="text-sm text-muted">Loading TW Fitness Management…</div>
        </div>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/" element={<Navigate to="/overview" replace />} />
      <Route element={<AdminShell />}>
        <Route path="/overview" element={<OverviewPage />} />
        <Route path="/members" element={<Require perm="members:view"><MembersPage /></Require>} />
        <Route path="/members/:id" element={<Require perm="members:view"><MemberProfilePage /></Require>} />
          {/* F-A2-002: route guard mirrors the navigation permission exactly —
              plans:write (Owner + Manager), same as the sidebar item. */}
          <Route path="/plans" element={<Require perm="plans:write"><PlansPage /></Require>} />
        <Route path="/attendance" element={<AttendancePage />} />
        <Route path="/trainers" element={<TrainersPage />} />
        <Route path="/classes" element={<ClassesPage />} />
        <Route path="/workouts" element={<WorkoutsPage />} />
        <Route path="/pt" element={<PTPage />} />
        <Route path="/equipment" element={<EquipmentPage />} />
        <Route path="/payments" element={<Require perm="finance:view"><PaymentsPage /></Require>} />
        <Route path="/expenses" element={<Require perm="expenses:view"><ExpensesPage /></Require>} />
        <Route path="/reports" element={<Require perm="reports:view"><ReportsPage /></Require>} />
        <Route path="/settings" element={<Require perm="settings:write"><SettingsPage /></Require>} />
      </Route>
      <Route path="/portal" element={<PortalPage />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

const EquipmentRoute: React.FC = () => null;

// Page modules are imported eagerly — the demo bundle stays small and routes are instant.

function NotFound() {
  const navigate = useNavigate();
  return (
    <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', background: 'var(--bg)' }}>
      <div className="center anim-fade-up">
        <div className="text-xl semibold" style={{ fontSize: 56, letterSpacing: '-0.04em' }}>404</div>
        <p className="text-muted mb-16">This page doesn’t exist in the gym management system.</p>
        <button className="btn" onClick={() => navigate('/overview')}>Return to Overview</button>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <BrowserRouter>
        <ShellRouter />
        <GlobalPalette />
        <ToastStack />
        <ConfirmDialog />
      </BrowserRouter>
    </StoreProvider>
  );
}

export { ROLE_LABELS, NavLink };
