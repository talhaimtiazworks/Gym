// TW Fitness Management — application shell (sidebar, topbar, palette, alerts)
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Users, Package, ScanLine, UserCog, CalendarDays, ClipboardList,
  CalendarClock, Dumbbell, Wallet, Receipt, BarChart3, Smartphone, Settings as SettingsIcon,
  Menu, Search, Bell, Plus, ChevronDown, X, Check, RotateCcw, LogOut, PanelLeftClose,
  PanelLeft, Sparkles, AlertTriangle, Info, CircleDollarSign, Wrench, UserPlus, Zap,
  CalendarPlus, CreditCard, FileText, Command, LogIn, Trash2, Download, Shield,
} from 'lucide-react';
import { useStore } from '../store/store';
import { Avatar, Button, Kbd, Badge, Dropdown } from '../components/ui';
import { cn, relativeTime, formatMoney, getInitials, todayISO, businessDateAt, getBusinessTimeZone } from '../lib/utils';
import { globalSearch } from '../lib/business';
import { ROLE_LABELS, ROLE_DESCRIPTIONS, type Permission } from '../auth/permissions';
import type { Role } from '../data/types';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  badge?: { value: number | string; tone?: 'default' | 'warn' };
  perm?: Permission;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

function useNavGroups(): NavGroup[] {
  const { db, can } = useStore();
  // F-A2-005: badge date windows use the configured business zone, never raw UTC.
  const today = todayISO();

  const expiring = useMemo(() => {
    const limit = new Date();
    limit.setDate(limit.getDate() + db.settings.notifyExpiryDays);
    const lim = businessDateAt(limit, getBusinessTimeZone());
    return db.subscriptions.filter(
      (s) => s.id && db.members.some((m) => m.currentSubscriptionId === s.id) &&
        s.status !== 'cancelled' && s.endDate >= today && s.endDate <= lim
    ).length;
  }, [db]);

  const overdue = useMemo(
    () => db.invoices.filter((i) => i.status !== 'void' && i.amountPaid < i.total && i.dueAt < today).length,
    [db, today]
  );

  const maintDue = useMemo(
    () => db.equipment.filter((e) => e.status !== 'retired' && e.nextMaintenance && e.nextMaintenance <= today).length,
    [db, today]
  );

  const groups: NavGroup[] = [
    {
      label: 'Main',
      items: [
        { to: '/overview', label: 'Overview', icon: <LayoutDashboard size={17} /> },
        { to: '/members', label: 'Members', icon: <Users size={17} />, badge: expiring ? { value: expiring, tone: 'warn' } : undefined, perm: 'members:view' },
        // F-A2-002: nav permission must equal the route guard (Require perm="plans:write").
        { to: '/plans', label: 'Membership Plans', icon: <Package size={17} />, perm: 'plans:write' },
        { to: '/attendance', label: 'Attendance', icon: <ScanLine size={17} /> },
      ],
    },
    {
      label: 'Operations',
      items: [
        { to: '/trainers', label: 'Trainers & Staff', icon: <UserCog size={17} /> },
        { to: '/classes', label: 'Classes & Bookings', icon: <CalendarDays size={17} /> },
        { to: '/workouts', label: 'Workout Plans', icon: <ClipboardList size={17} /> },
        { to: '/pt', label: 'Personal Training', icon: <CalendarClock size={17} /> },
        { to: '/equipment', label: 'Equipment', icon: <Dumbbell size={17} />, badge: maintDue ? { value: maintDue, tone: 'warn' } : undefined },
      ],
    },
    {
      label: 'Finance',
      items: [
        { to: '/payments', label: 'Payments', icon: <Wallet size={17} />, badge: overdue ? { value: overdue, tone: 'warn' } : undefined, perm: 'finance:view' },
        { to: '/expenses', label: 'Expenses', icon: <Receipt size={17} />, perm: 'expenses:view' },
        { to: '/reports', label: 'Reports', icon: <BarChart3 size={17} />, perm: 'reports:view' },
      ],
    },
    {
      label: 'System',
      items: [
        { to: '/portal', label: 'Member Portal', icon: <Smartphone size={17} /> },
        { to: '/settings', label: 'Settings', icon: <SettingsIcon size={17} />, perm: 'settings:write' },
      ],
    },
  ];
  return groups.map((g) => ({ ...g, items: g.items.filter((i) => !i.perm || can(i.perm)) }));
}

/* ================= Sidebar ================= */
export const Sidebar: React.FC = () => {
  const { sidebarCollapsed, setSidebarCollapsed, mobileNavOpen, setMobileNavOpen, role } = useStore();
  const groups = useNavGroups();
  const location = useLocation();

  useEffect(() => { setMobileNavOpen(false); }, [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      {mobileNavOpen && <div className="sidebar-overlay" onClick={() => setMobileNavOpen(false)} />}
      <aside className={cn('sidebar', sidebarCollapsed && 'collapsed', mobileNavOpen && 'mobile-open')}>
        <div className="brand">
          <div className="brand-logo">
            <svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20" aria-hidden>
              <rect x="1.5" y="8" width="3.4" height="8" rx="1.2" />
              <rect x="19.1" y="8" width="3.4" height="8" rx="1.2" />
              <rect x="5.6" y="5.4" width="3" height="13.2" rx="1.2" />
              <rect x="15.4" y="5.4" width="3" height="13.2" rx="1.2" />
              <rect x="8.6" y="9.7" width="6.8" height="4.6" rx="1.4" />
            </svg>
          </div>
          <div className="brand-text">
            <div className="brand-title">TW Fitness</div>
            <div className="brand-sub">Management</div>
          </div>
        </div>

        <nav className="nav-scroll" aria-label="Main navigation">
          {groups.map((g) => (
            <div className="nav-group" key={g.label}>
              <div className="nav-group-label">{g.label}</div>
              {g.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) => cn('nav-item', isActive && 'active')}
                  title={sidebarCollapsed ? item.label : undefined}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge && <span className={cn('nav-badge', item.badge.tone === 'warn' && 'warn')}>{item.badge.value}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="avatar avatar-sm" style={{ background: '#22A447', flex: 'none' }}>
            {role === 'member' ? 'M' : role[0].toUpperCase()}
          </div>
          <div className="sidebar-foot-text grow">
            <div className="sidebar-foot-name">{ROLE_LABELS[role]} view</div>
            <div className="sidebar-foot-role">Demo role · TalhaImtiazWorks</div>
          </div>
          {!sidebarCollapsed && (
            <button
              className="icon-btn"
              style={{ background: 'transparent', borderColor: 'rgba(255,255,255,0.12)', color: '#9DBBAA', width: 30, height: 30 }}
              onClick={() => setSidebarCollapsed(true)}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose size={15} />
            </button>
          )}
        </div>
      </aside>

      {sidebarCollapsed && (
        <button
          className="icon-btn"
          style={{ position: 'fixed', left: 'calc(var(--sidebar-w-collapsed) + 12px)', top: 14, zIndex: 60 }}
          onClick={() => setSidebarCollapsed(false)}
          title="Expand sidebar"
          aria-label="Expand sidebar"
        >
          <PanelLeft size={15} />
        </button>
      )}
    </>
  );
};

/* ================= Quick actions ================= */
const QUICK_ACTIONS = [
  { label: 'Add Member', to: '/members?action=new', icon: <UserPlus size={15} /> },
  { label: 'Record Payment', to: '/payments?action=new', icon: <CreditCard size={15} /> },
  { label: 'Member Check-in', to: '/attendance', icon: <LogIn size={15} /> },
  { label: 'Create Plan', to: '/plans?action=new', icon: <Package size={15} /> },
  { label: 'Schedule Class', to: '/classes?action=new', icon: <CalendarPlus size={15} /> },
  { label: 'Add Expense', to: '/expenses?action=new', icon: <Receipt size={15} /> },
];

/* ================= Notifications ================= */
const notifIcon = (type: string) => {
  switch (type) {
    case 'expiry': case 'expired': return <AlertTriangle size={15} />;
    case 'overdue': return <CircleDollarSign size={15} />;
    case 'payment': return <Check size={15} />;
    case 'new-member': return <UserPlus size={15} />;
    case 'maintenance': return <Wrench size={15} />;
    case 'pt-upcoming': return <CalendarClock size={15} />;
    case 'class-full': return <CalendarDays size={15} />;
    default: return <Info size={15} />;
  }
};

const NotificationsPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { notifications, markNotificationRead, markAllNotificationsRead, dismissNotification } = useStore();
  const navigate = useNavigate();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [onClose]);

  const unread = notifications.filter((n) => !n.read).length;

  return (
    <div className="notif-panel" ref={ref} role="dialog" aria-label="Notifications">
      <div className="notif-head">
        <div>
          <strong style={{ fontSize: 14 }}>Notifications</strong>
          <div className="text-xs text-muted">{unread ? `${unread} unread` : 'All caught up'}</div>
        </div>
        <div className="flex gap-6">
          {unread > 0 && (
            <button className="btn btn-ghost btn-sm" onClick={markAllNotificationsRead}>Mark all read</button>
          )}
          <button className="modal-close" onClick={onClose} aria-label="Close notifications"><X /></button>
        </div>
      </div>
      <div className="notif-list">
        {notifications.length === 0 && (
          <div style={{ padding: 28, textAlign: 'center' }} className="text-sm text-muted">
            No notifications yet.
          </div>
        )}
        {notifications.slice(0, 25).map((n: any, i: number) => (
          <div
            key={n.id}
            className={cn('notif-item', !n.read && 'unread')}
            style={{ animationDelay: `${i * 25}ms` }}
            onClick={() => {
              markNotificationRead(n.id);
              if (n.route) { navigate(n.route); onClose(); }
            }}
          >
            <div className={`notif-ico ${n.type}`}>{notifIcon(n.type)}</div>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="notif-title">{n.title}</div>
              <div className="notif-msg">{n.message}</div>
              <div className="notif-time">{relativeTime(n.createdAt)}</div>
            </div>
            <button
              className="t-close"
              title="Dismiss"
              onClick={(e) => { e.stopPropagation(); dismissNotification(n.id); }}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted-2)', padding: 2 }}
            >
              <X size={13} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ================= Global search palette ================= */
export const GlobalPalette: React.FC = () => {
  const { db, paletteOpen, setPaletteOpen } = useStore();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const hits = useMemo(() => globalSearch(db, q), [db, q]);

  useEffect(() => {
    if (paletteOpen) {
      setQ(''); setIdx(0);
      window.setTimeout(() => inputRef.current?.focus(), 40);
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [paletteOpen]);

  if (!paletteOpen) return null;

  const go = (route: string) => { setPaletteOpen(false); navigate(route); };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') setPaletteOpen(false);
    if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, hits.length - 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
    if (e.key === 'Enter' && hits[idx]) go(hits[idx].route);
  };

  return (
    <div className="palette-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setPaletteOpen(false); }}>
      <div className="palette" role="dialog" aria-label="Global search">
        <div className="palette-input-row">
          <Search />
          <input
            ref={inputRef}
            className="palette-input"
            placeholder="Search members, trainers, classes, payments, equipment…"
            aria-label="Global search"
            value={q}
            onChange={(e) => { setQ(e.target.value); setIdx(0); }}
            onKeyDown={onKey}
          />
          <Kbd>ESC</Kbd>
        </div>
        <div className="palette-results">
          {q.trim().length < 2 && (
            <div style={{ padding: '18px 14px' }} className="text-sm text-muted">
              Start typing to search across the whole system — try a member name, phone number or asset code.
            </div>
          )}
          {q.trim().length >= 2 && hits.length === 0 && (
            <div style={{ padding: '18px 14px' }} className="text-sm text-muted">
              No results for “{q}”.
            </div>
          )}
          {hits.map((h, i) => (
            <div key={`${h.type}-${h.id}`} className={cn('palette-item', i === idx && 'active')} onMouseEnter={() => setIdx(i)} onClick={() => go(h.route)}>
              <span className="type-tag">{h.type}</span>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="p-title truncate">{h.title}</div>
                <div className="p-sub truncate">{h.subtitle}</div>
              </div>
            </div>
          ))}
        </div>
        <div className="palette-foot">
          <span><Kbd>↑↓</Kbd> navigate</span>
          <span><Kbd>↵</Kbd> open</span>
          <span><Kbd>Esc</Kbd> close</span>
        </div>
      </div>
    </div>
  );
};

/* ================= Role switcher (demo only) ================= */
const RoleSwitcher: React.FC = () => {
  const { role, setRole, db, toast } = useStore();
  const navigate = useNavigate();
  const roles: Role[] = ['owner', 'manager', 'receptionist', 'trainer', 'member'];

  return (
    <Dropdown
      trigger={({ open, toggle }) => (
        <button className="role-pill" onClick={toggle} title="Demo role switcher (not authentication)">
          <Shield size={14} />
          <span className="role-name">{ROLE_LABELS[role]}</span>
          <span className="demo-tag">DEMO</span>
          <ChevronDown size={13} />
        </button>
      )}
    >
      {(close) => (
            <div className="dropdown-menu" style={{ minWidth: 300 }}>
              <div className="dropdown-label">Switch demo role</div>
              {roles.map((r) => (
                <button
                  key={r}
                  className={cn('dropdown-item', role === r && 'active')}
                  onClick={() => {
                    close();
                    setRole(r);
                    toast('info', `Viewing as ${ROLE_LABELS[r]}`, ROLE_DESCRIPTIONS[r]);
                    if (r === 'member') {
                      const member = db.members.find((m) => m.portalAccess) || db.members[0];
                      navigate(`/portal${member ? `?as=${member.id}` : ''}`);
                    } else if (window.location.pathname.startsWith('/portal')) {
                      navigate('/overview');
                    }
                    (document.activeElement as HTMLElement)?.blur();
                  }}
                >
                  {role === r ? <Check size={15} /> : <span style={{ width: 15 }} />}
                  <div>
                    <div style={{ fontWeight: 650 }}>{ROLE_LABELS[r]}</div>
                    <div className="text-xs text-muted" style={{ fontWeight: 400 }}>{ROLE_DESCRIPTIONS[r]}</div>
                  </div>
                </button>
              ))}
              <div className="dropdown-sep" />
              <div className="dropdown-label" style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 500, lineHeight: 1.5 }}>
                Demo role switching previews permissions — it is <strong>not</strong> production authentication.
              </div>
            </div>
      )}
    </Dropdown>
  );
};

/* ================= Topbar ================= */
export const Topbar: React.FC<{ title: string; crumbs: Array<{ label: string; to?: string }> }> = ({ title, crumbs }) => {
  const { setMobileNavOpen, setPaletteOpen, notifOpen, setNotifOpen, notifications, confirm, resetDemo, exportBackup, role, setRole, db, toast, can } = useStore();
  const navigate = useNavigate();
  const unread = notifications.filter((n) => !n.read).length;
  const [quickOpen, setQuickOpen] = useState(false);

  const handleReset = async () => {
    const ok = await confirm({
      title: 'Reset all demo data?',
      message: 'Every record you created or edited will be replaced with the original fictional demo dataset. This cannot be undone.',
      confirmLabel: 'Reset demo data',
      tone: 'danger',
    });
    if (ok && resetDemo()) navigate('/overview');
  };

  return (
    <header className="topbar no-print">
      <button className="icon-btn mobile-only" onClick={() => setMobileNavOpen(true)} aria-label="Open menu"><Menu /></button>

      <div className="topbar-title">
        <div className="breadcrumb">
          {crumbs.map((c, i) => (
            <React.Fragment key={i}>
              {i > 0 && <span className="sep">/</span>}
              {c.to ? <NavLink to={c.to}>{c.label}</NavLink> : <span>{c.label}</span>}
            </React.Fragment>
          ))}
        </div>
        <h1 className="truncate">{title}</h1>
      </div>

      <div className="topbar-actions">
        <button className="global-search-btn" onClick={() => setPaletteOpen(true)} aria-label="Global search">
          <Search />
          <span>Search anything…</span>
          <span className="kbd"><Command size={9} style={{ verticalAlign: -1 }} /> K</span>
        </button>

        <div className="relative hide-sm">
          <button className="icon-btn" title="Quick actions" aria-label="Quick actions" onClick={() => setQuickOpen((v) => !v)}>
            <Zap />
          </button>
          {quickOpen && (
            <>
              <div style={{ position: 'fixed', inset: 0, zIndex: 55 }} onClick={() => setQuickOpen(false)} />
              <div className="dropdown-menu" style={{ zIndex: 56 }}>
                <div className="dropdown-label">Quick actions</div>
                {QUICK_ACTIONS.map((a) => (
                  <button key={a.label} className="dropdown-item" onClick={() => { setQuickOpen(false); navigate(a.to); }}>
                    {a.icon} {a.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="relative">
          <button className="icon-btn" title="Notifications" aria-label="Notifications" onClick={() => setNotifOpen(!notifOpen)}>
            <Bell />
            {unread > 0 && <span className="count-dot">{unread > 99 ? '99+' : unread}</span>}
          </button>
          {notifOpen && <NotificationsPanel onClose={() => setNotifOpen(false)} />}
        </div>

        <RoleSwitcher />

        <Dropdown
          trigger={({ toggle }) => (
            <button className="user-menu-trigger" onClick={toggle} aria-label="Account menu">
              <Avatar name={role === 'owner' ? 'Talha Imtiaz' : ROLE_LABELS[role]} size="sm" color="#137A35" />
              <ChevronDown size={14} className="text-muted" />
            </button>
          )}
        >
          {(close) => (
                <div className="dropdown-menu">
                  <div className="dropdown-label">TalhaImtiazWorks · Demo</div>
                  <div style={{ padding: '4px 10px 8px' }}>
                    <div style={{ fontWeight: 650, fontSize: 13.5 }}>{role === 'owner' ? 'Talha Imtiaz' : `${ROLE_LABELS[role]} (demo)`}</div>
                    <div className="text-xs text-muted">{db.settings.gymName}</div>
                  </div>
                  <div className="dropdown-sep" />
                  <button className="dropdown-item" onClick={() => { close(); navigate('/portal'); }}>
                    <Smartphone size={15} /> Open Member Portal
                  </button>
                  <button className="dropdown-item" onClick={() => { close(); exportBackup(); }}>
                    <Download size={15} /> Export data backup
                  </button>
                  {can('settings:write') && (
                    <button className="dropdown-item" onClick={() => { close(); navigate('/settings'); }}>
                      <SettingsIcon size={15} /> Settings
                    </button>
                  )}
                  <div className="dropdown-sep" />
                  {can('settings:danger') && <button className="dropdown-item danger" onClick={() => { close(); handleReset(); }}>
                    <RotateCcw size={15} /> Reset demo data
                  </button>}
                  <button className="dropdown-item danger" onClick={() => { close(); setRole('owner'); toast('info', 'Signed out of demo role', 'Returned to Owner view.'); }}>
                    <LogOut size={15} /> Leave demo role
                  </button>
                </div>
          )}
        </Dropdown>
      </div>
    </header>
  );
};

/* ================= Demo banner ================= */
export const DemoBanner: React.FC = () => {
  const { confirm, resetDemo, can } = useStore();
  const navigate = useNavigate();
  return (
    <div className="demo-banner no-print">
      <Sparkles size={14} />
      <strong>DEMO MODE</strong>
      <span className="sep">·</span>
      <span className="banner-copy"><span className="banner-copy-desktop">Fictional sample data — every record is generated for demonstration only.</span><span className="banner-copy-mobile">All data is fictional</span></span>
      <span className="grow" />
      {can('settings:danger') && <button
        className="btn btn-sm"
        style={{ background: 'rgba(34,164,71,0.25)', color: '#B9F5CE', border: '1px solid rgba(134,231,166,0.35)' }}
        onClick={async () => {
          const ok = await confirm({
            title: 'Reset all demo data?',
            message: 'All changes will be replaced with the original fictional demo dataset.',
            confirmLabel: 'Reset demo data',
            tone: 'danger',
          });
          if (ok && resetDemo()) navigate('/overview');
        }}
      >
        <RotateCcw size={13} /> Reset demo
      </button>}
    </div>
  );
};

/* ================= Permission denied ================= */
export const PermissionDenied: React.FC<{ role: Role }> = ({ role }) => {
  const navigate = useNavigate();
  return (
    <div className="page">
      <div className="card card-pad" style={{ maxWidth: 560, margin: '8vh auto' }}>
        <div className="empty" style={{ padding: '20px 10px' }}>
          <div className="empty-ico" style={{ background: 'var(--warn-bg)', color: 'var(--warn)' }}><Shield /></div>
          <h4>Access restricted for the {ROLE_LABELS[role]} role</h4>
          <p>
            In the production system this restriction is enforced server-side. This demo mirrors the same
            permission rules so you can preview exactly what each staff role can see.
          </p>
          <Button onClick={() => navigate('/overview')}>Back to Overview</Button>
        </div>
      </div>
    </div>
  );
};

export { QUICK_ACTIONS, getInitials, formatMoney, Badge, Button };
