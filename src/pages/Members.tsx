import { moneyAdd } from '../lib/money';
// MODULE 2 — Members directory
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search, Download, Eye, Pencil, Trash2, Users, Filter, ChevronDown } from 'lucide-react';
import { useStore } from '../store/store';
import {
  PageHeader, Card, Button, Badge, Avatar, Input, Select, EmptyState, Pagination,
  Th, RowActions, IconButton, Dropdown, statusVariant, Spinner,
} from '../components/ui';
import MemberForm from '../components/MemberForm';
import { memberAccessState, invoiceBalance, type MemberAccessState } from '../lib/business';
import { todayISO, formatDate, exportCSV, cn, daysBetween } from '../lib/utils';
import type { Member } from '../data/types';

type SortKey = 'name' | 'joined' | 'expiry' | 'plan' | 'status';

export default function MembersPage() {
  const { db, confirm, toast, can, mutate } = useStore();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const today = todayISO();

  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState(params.get('filter') === 'expiring' ? 'expiring' : 'all');
  const [planFilter, setPlanFilter] = useState('all');
  const [sort, setSort] = useState<SortKey>('joined');
  const [dir, setDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const perPage = 12;

  // deep links: ?action=new opens the create modal
  useEffect(() => {
    if (params.get('action') === 'new' && can('members:write')) {
      setEditing(null);
      setFormOpen(true);
      params.delete('action');
      setParams(params, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const rows = useMemo(() => {
    const query = q.trim().toLowerCase();
    let list = db.members.map((m) => {
      const st = memberAccessState(m, db.subscriptions, today, db.settings.notifyExpiryDays);
      const sub = st.sub;
      const plan = sub ? db.plans.find((p) => p.id === sub.planId) : null;
      const balance = db.invoices.filter((i) => i.memberId === m.id && i.status !== 'void').reduce((a, i) => moneyAdd(a, invoiceBalance(i)), 0);
      const trainer = db.trainers.find((t) => t.id === m.assignedTrainerId);
      return { m, st, sub, plan, balance, trainer, name: `${m.firstName} ${m.lastName}`.toLowerCase() };
    });

    if (query) {
      list = list.filter((r) =>
        r.name.includes(query) ||
        r.m.memberId.toLowerCase().includes(query) ||
        r.m.phone.replace(/\s/g, '').includes(query.replace(/\s/g, '')) ||
        r.m.email.toLowerCase().includes(query)
      );
    }
    if (statusFilter !== 'all') {
      list = list.filter((r) => {
        if (statusFilter === 'expiring') return r.st.state === 'expiring';
        if (statusFilter === 'active') return r.st.state === 'active' || r.st.state === 'expiring';
        return r.st.state === statusFilter;
      });
    }
    if (planFilter !== 'all') list = list.filter((r) => r.sub?.planId === planFilter);

    const cmp: Record<SortKey, (a: typeof list[0], b: typeof list[0]) => number> = {
      name: (a, b) => a.name.localeCompare(b.name),
      joined: (a, b) => a.m.joinedAt.localeCompare(b.m.joinedAt),
      expiry: (a, b) => (a.sub?.endDate || '').localeCompare(b.sub?.endDate || ''),
      plan: (a, b) => (a.plan?.name || '').localeCompare(b.plan?.name || ''),
      status: (a, b) => a.st.state.localeCompare(b.st.state),
    };
    list.sort((a, b) => (dir === 'asc' ? cmp[sort](a, b) : -cmp[sort](a, b)));
    return list;
  }, [db, q, statusFilter, planFilter, sort, dir, today]);

  useEffect(() => setPage(1), [q, statusFilter, planFilter, sort, dir]);

  const pageCount = Math.max(1, Math.ceil(rows.length / perPage));
  const pageRows = rows.slice((page - 1) * perPage, page * perPage);

  const toggleSort = (k: string) => {
    const key = k as SortKey;
    if (sort === key) setDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSort(key); setDir(key === 'name' ? 'asc' : 'desc'); }
  };

  const handleExport = () => {
    exportCSV(`members-${today}`, rows.map((r) => ({
      member_id: r.m.memberId,
      name: `${r.m.firstName} ${r.m.lastName}`,
      phone: r.m.phone,
      email: r.m.email,
      plan: r.plan?.name || '',
      status: r.st.state,
      joined: r.m.joinedAt,
      expiry: r.sub?.endDate || '',
      trainer: r.trainer?.name || '',
      outstanding_balance: r.balance,
    })));
    toast('success', 'Export ready', `${rows.length} member records exported to CSV.`);
  };

  const handleDelete = async (m: Member) => {
    const ok = await confirm({
      title: `Delete ${m.firstName} ${m.lastName}?`,
      message: 'The member, attendance history and bookings will be removed. Financial records (payments & invoices) are retained for audit. This cannot be undone.',
      confirmLabel: 'Delete member',
      tone: 'danger',
    });
    if (!ok) return;
    const okDel = mutate((d) => {
      d.members = d.members.filter((x) => x.id !== m.id);
      d.subscriptions = d.subscriptions.filter((s) => s.memberId !== m.id);
      d.attendance = d.attendance.filter((a) => a.memberId !== m.id);
      d.bookings = d.bookings.filter((b) => b.memberId !== m.id);
      d.ptAppointments = d.ptAppointments.filter((p) => p.memberId !== m.id);
      d.workoutSessions = d.workoutSessions.filter((w) => w.memberId !== m.id);
      d.bodyMetrics = d.bodyMetrics.filter((b) => b.memberId !== m.id);
      d.workoutPlans.forEach((w) => { w.assignedMemberIds = w.assignedMemberIds.filter((id) => id !== m.id); });
    }, { action: 'Deleted member', target: `${m.firstName} ${m.lastName} (financial history retained)` });
    // F-A2-006: a failed write must not claim the member was deleted.
    if (!okDel) return;
    toast('warning', 'Member deleted', 'Payment history was kept for audit purposes.');
  };

  const counts = useMemo(() => {
    const states = db.members.map((m) => memberAccessState(m, db.subscriptions, today, db.settings.notifyExpiryDays));
    return {
      all: db.members.length,
      active: states.filter((s) => s.state === 'active' || s.state === 'expiring').length,
      expiring: states.filter((s) => s.state === 'expiring').length,
      frozen: states.filter((s) => s.state === 'frozen').length,
      expired: states.filter((s) => s.state === 'expired' || s.state === 'none').length,
    };
  }, [db, today]);

  const stateBadge = (state: MemberAccessState, daysLeft: number) => {
    if (state === 'active') return <Badge variant="green" dot>Active</Badge>;
    if (state === 'expiring') return <Badge variant="warn" dot>Expiring · {daysLeft}d</Badge>;
    if (state === 'frozen') return <Badge variant="info" dot>Frozen</Badge>;
    if (state === 'none') return <Badge>No membership</Badge>;
    return <Badge variant="danger" dot>Expired</Badge>;
  };

  return (
    <>
      <PageHeader
        title="Members"
        desc="Everyone who trains at your facility — memberships, renewals and status at a glance."
        actions={
          <>
            <Button variant="secondary" icon={<Download size={15} />} onClick={handleExport}>Export CSV</Button>
            {can('members:write') && (
              <Button icon={<Plus size={15} />} onClick={() => { setEditing(null); setFormOpen(true); }}>Add Member</Button>
            )}
          </>
        }
      />

      {/* status chips */}
      <div className="toolbar mb-16">
        {([
          ['all', 'All'], ['active', 'Active'], ['expiring', 'Expiring soon'], ['frozen', 'Frozen'], ['expired', 'Expired'],
        ] as const).map(([k, label]) => (
          <button
            key={k}
            className={cn('chip', statusFilter === k && 'chip-active')}
            style={statusFilter === k ? { background: 'var(--green-500)', color: '#fff', borderColor: 'var(--green-500)' } : undefined}
            onClick={() => setStatusFilter(k)}
          >
            {label}
            <span style={{ opacity: 0.85, fontWeight: 700 }}>{counts[k]}</span>
          </button>
        ))}
      </div>

      <Card flush>
        <div style={{ padding: 14, display: 'flex', gap: 10, flexWrap: 'wrap', borderBottom: '1px solid var(--border)' }}>
          <div className="search grow" style={{ minWidth: 220, maxWidth: 340 }}>
            <Search />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, ID, phone or email…" aria-label="Search members by name, ID, phone or email" />
          </div>
          <Select value={planFilter} onChange={(e) => setPlanFilter(e.target.value)} aria-label="Filter by membership plan" style={{ width: 190 }}>
            <option value="all">All plans</option>
            {db.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <div className="grow" />
          <span className="text-sm text-muted" style={{ alignSelf: 'center' }}>
            {rows.length} of {db.members.length} members
          </span>
        </div>

        {pageRows.length === 0 ? (
          <EmptyState
            icon={<Users />}
            title={q || statusFilter !== 'all' || planFilter !== 'all' ? 'No members match these filters' : 'No members yet'}
            message={q || statusFilter !== 'all' || planFilter !== 'all'
              ? 'Try clearing the search or choosing a different status.'
              : 'Register your first member to get started.'}
            action={
              q || statusFilter !== 'all' || planFilter !== 'all' ? (
                <Button variant="secondary" onClick={() => { setQ(''); setStatusFilter('all'); setPlanFilter('all'); }}>Clear filters</Button>
              ) : can('members:write') ? (
                <Button icon={<Plus size={15} />} onClick={() => { setEditing(null); setFormOpen(true); }}>Add Member</Button>
              ) : undefined
            }
          />
        ) : (
          <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="table">
              <thead>
                <tr>
                  <Th sortKey="name" activeSort={sort} dir={dir} onSort={toggleSort} style={{ minWidth: 220 }}>Member</Th>
                  <th>Plan</th>
                  <Th sortKey="expiry" activeSort={sort} dir={dir} onSort={toggleSort}>Expiry</Th>
                  <th>Payment</th>
                  <th>Trainer</th>
                  <Th sortKey="status" activeSort={sort} dir={dir} onSort={toggleSort}>Status</Th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((r) => (
                  <tr key={r.m.id} className="clickable" onClick={() => navigate(`/members/${r.m.id}`)}>
                    <td>
                      <div className="flex gap-10">
                        <Avatar name={`${r.m.firstName} ${r.m.lastName}`} color={r.m.avatarColor} />
                        <div style={{ minWidth: 0 }}>
                          <div className="cell-main">{r.m.firstName} {r.m.lastName}</div>
                          <div className="cell-sub">{r.m.memberId} · {r.m.phone}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="cell-main" style={{ fontWeight: 550 }}>{r.plan?.name || '—'}</div>
                      <div className="cell-sub">{r.sub ? formatDate(r.sub.startDate) : 'no subscription'}</div>
                    </td>
                    <td className="nowrap">{r.sub ? formatDate(r.sub.endDate) : '—'}</td>
                    <td>
                      {r.balance > 0 ? (
                        <Badge variant="warn">Due {db.settings.currencySymbol}{r.balance.toLocaleString()}</Badge>
                      ) : (
                        <Badge variant="green">Settled</Badge>
                      )}
                    </td>
                    <td className="nowrap">{r.trainer ? r.trainer.name : <span className="text-muted">—</span>}</td>
                    <td>{stateBadge(r.st.state, r.st.daysLeft)}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <RowActions>
                        <IconButton title="View profile" onClick={() => navigate(`/members/${r.m.id}`)}><Eye size={14} /></IconButton>
                        {can('members:write') && (
                          <IconButton title="Edit member" onClick={() => { setEditing(r.m); setFormOpen(true); }}><Pencil size={14} /></IconButton>
                        )}
                        {can('members:delete') && (
                          <IconButton title="Delete member" tone="danger" onClick={() => handleDelete(r.m)}><Trash2 size={14} /></IconButton>
                        )}
                      </RowActions>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Pagination page={page} pageCount={pageCount} total={rows.length} onPage={setPage} label="members" />

      <MemberForm open={formOpen} onClose={() => setFormOpen(false)} member={editing} onSaved={(id) => { if (!editing) navigate(`/members/${id}`); }} />
    </>
  );
}
