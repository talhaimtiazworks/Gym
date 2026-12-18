// TW Fitness Management — reusable UI component library
import React, { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X, CheckCircle2, AlertTriangle, Info, AlertCircle, ChevronUp, ChevronDown,
  ChevronLeft, ChevronRight, Inbox, Loader2,
} from 'lucide-react';
import { cn, getInitials, avatarColorFor, clamp } from '../lib/utils';
import { useStore } from '../store/store';

/* ---------- Button ---------- */
type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft';
export const Button: React.FC<{
  variant?: BtnVariant; size?: 'sm' | 'md' | 'lg'; icon?: React.ReactNode;
  loading?: boolean; block?: boolean; className?: string;
} & React.ButtonHTMLAttributes<HTMLButtonElement>> =
  ({ variant = 'primary', size = 'md', icon, loading, block, className, children, disabled, ...rest }) => (
    <button
      className={cn(
        'btn',
        variant !== 'primary' && `btn-${variant}`,
        size !== 'md' && `btn-${size}`,
        block && 'btn-block',
        loading && 'btn-loading',
        className
      )}
      disabled={disabled || loading}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );

/* ---------- Card ---------- */
export const Card: React.FC<{ className?: string; hover?: boolean; flush?: boolean; style?: React.CSSProperties; children: React.ReactNode }> =
  ({ className, hover, flush, style, children }) => (
    <div className={cn('card', hover && 'card-hover', className)} style={style}>{children}</div>
  );

export const CardHeader: React.FC<{ title: React.ReactNode; sub?: string; action?: React.ReactNode; className?: string }> =
  ({ title, sub, action, className }) => (
    <div className={cn('card-header', className)}>
      <div style={{ minWidth: 0 }}>
        <h3>{title}</h3>
        {sub && <div className="card-sub">{sub}</div>}
      </div>
      {action}
    </div>
  );

/* ---------- Badge ---------- */
export const Badge: React.FC<{ variant?: string; className?: string; dot?: boolean; children: React.ReactNode } & React.HTMLAttributes<HTMLSpanElement>> =
  ({ variant = '', className, dot, children, ...rest }) => (
    <span className={cn('badge', variant && `badge-${variant}`, className)} {...rest}>
      {dot && <span className="dot" />}
      {children}
    </span>
  );

export const statusVariant = (status: string): string => {
  switch (status) {
    case 'active': case 'paid': case 'completed': case 'attended': case 'scheduled': return 'green';
    case 'expired': case 'failed': case 'cancelled': case 'retired': case 'no-show': return 'danger';
    case 'frozen': case 'pending': case 'partial': case 'maintenance': case 'waitlist': return 'warn';
    case 'overdue': case 'expired-mem': return 'danger';
    case 'draft': case 'issued': return 'info';
    default: return '';
  }
};

/* ---------- Avatar ---------- */
export const Avatar: React.FC<{ name: string; color?: string; size?: 'sm' | 'md' | 'lg' | 'xl'; ring?: boolean; className?: string }> =
  ({ name, color, size = 'md', ring, className }) => (
    <div
      className={cn('avatar', size !== 'md' && `avatar-${size}`, ring && 'avatar-ring', className)}
      style={{ background: color || avatarColorFor(name) }}
      aria-hidden
    >
      {getInitials(name)}
    </div>
  );

/* ---------- form fields ---------- */
// FC5 / F-A3-002 — Field generates one stable unique id per instance and
// shares it with the control(s) it wraps via context; the visible <label>
// binds to it with htmlFor so input.labels is populated (WCAG 1.3.1/3.3.2).
// Controls keep their own explicit id when provided (explicit id wins).
const FieldControlIdContext = createContext<string | null>(null);

export const Field: React.FC<{ label?: string; required?: boolean; error?: string; hint?: string; className?: string; children: React.ReactNode }> =
  ({ label, required, error, hint, className, children }) => {
    const autoId = useId();
    // React's useId contains ':' which is legal in HTML5 ids but awkward for
    // CSS/queries — strip it. Prefix keeps ids recognizable in the DOM.
    const controlId = label ? `f${autoId.replace(/:/g, '')}` : null;
    return (
      <div className={cn('field', className)}>
        {label && (
          <label htmlFor={controlId ?? undefined}>
            {label} {required && <span className="req">*</span>}
          </label>
        )}
        <FieldControlIdContext.Provider value={controlId}>{children}</FieldControlIdContext.Provider>
        {hint && !error && <div className="field-hint">{hint}</div>}
        {error && <div className="field-error" role="alert">{error}</div>}
      </div>
    );
  };

/** id for a control: its own explicit id wins, otherwise the enclosing Field's id. */
function useFieldControlId(explicit?: string): string | undefined {
  const ctxId = useContext(FieldControlIdContext);
  return explicit ?? ctxId ?? undefined;
}

export const Input = React.forwardRef<HTMLInputElement, { invalid?: boolean; icon?: React.ReactNode; value?: any } & React.InputHTMLAttributes<HTMLInputElement>>(
  ({ invalid, icon, className, value, id, ...rest }, ref) => {
    const fieldId = useFieldControlId(id);
    const input = (
      <input ref={ref} id={fieldId} value={value ?? ''} className={cn('input', invalid && 'invalid', className)} {...rest} />
    );
    return icon ? (
      <div className="input-with-icon">
        {icon}
        {input}
      </div>
    ) : input;
  }
);
Input.displayName = 'Input';

export const Select: React.FC<{ invalid?: boolean; className?: string; value?: any } & React.SelectHTMLAttributes<HTMLSelectElement>> =
  ({ invalid, className, children, value, id, ...rest }) => {
    const fieldId = useFieldControlId(id);
    return (
      <select id={fieldId} value={value ?? ''} className={cn('select', invalid && 'invalid', className)} {...rest}>{children}</select>
    );
  };

export const Textarea: React.FC<{ invalid?: boolean; value?: any } & React.TextareaHTMLAttributes<HTMLTextAreaElement>> =
  ({ invalid, className, value, id, ...rest }) => {
    const fieldId = useFieldControlId(id);
    return (
      <textarea id={fieldId} value={value ?? ''} className={cn('textarea', invalid && 'invalid', className)} {...rest} />
    );
  };

export const Switch: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label?: string; id?: string }> =
  ({ checked, onChange, label, id }) => {
    const fieldId = useFieldControlId(id);
    return (
      <label className="check-row" style={{ cursor: 'pointer' }}>
        <span className="switch">
          <input id={fieldId} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
          <span className="track" />
        </span>
        {label && <span>{label}</span>}
      </label>
    );
  };

/* ---------- modal ---------- */
// FC5 / F-A3-001 — modal focus management.
// A module-level stack records every open dialog (bottom → top) so ONLY the
// topmost modal moves focus, traps Tab/Shift+Tab and handles Escape; nested
// confirmation dialogs keep their parent open. While any modal is open the
// app root is marked inert so background content is not keyboard-reachable.
const modalStack: HTMLElement[] = [];

function focusablesInDialog(dialog: HTMLElement): HTMLElement[] {
  const nodes = dialog.querySelectorAll<HTMLElement>(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  );
  return Array.from(nodes).filter((n) => n.getClientRects().length > 0);
}

export const Modal: React.FC<{
  open: boolean; onClose: () => void; title: React.ReactNode; sub?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl'; footer?: React.ReactNode; children: React.ReactNode;
}> = ({ open, onClose, title, sub, size = 'md', footer, children }) => {
  const [closing, setClosing] = useState(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) { setClosing(false); return; }
    const dialog = dialogRef.current;
    if (!dialog) return;
    modalStack.push(dialog);
    prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (modalStack.length === 1) document.getElementById('root')?.setAttribute('inert', '');
    // Initial focus: into the dialog (unless a child already grabbed it, e.g. autoFocus).
    if (!dialog.contains(document.activeElement)) dialog.focus();

    const onKey = (e: KeyboardEvent) => {
      // Only the topmost modal reacts to keys.
      if (modalStack[modalStack.length - 1] !== dialog) return;
      if (e.key === 'Escape') { requestClose(); return; }
      if (e.key === 'Tab') {
        const list = focusablesInDialog(dialog);
        if (list.length === 0) { e.preventDefault(); dialog.focus(); return; }
        const active = document.activeElement as HTMLElement | null;
        const idx = active ? list.indexOf(active) : -1;
        // Manage focus explicitly so Tab can never leave the dialog — including
        // when focus somehow sits outside it or on the dialog container itself.
        e.preventDefault();
        if (e.shiftKey) {
          if (idx <= 0) list[list.length - 1].focus();
          else list[idx - 1].focus();
        } else if (idx === -1 || idx === list.length - 1) {
          list[0].focus();
        } else {
          list[idx + 1].focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      const i = modalStack.lastIndexOf(dialog);
      if (i >= 0) modalStack.splice(i, 1);
      if (modalStack.length === 0) {
        document.body.style.overflow = '';
        document.getElementById('root')?.removeAttribute('inert');
      }
      // Restore focus to the element that opened this modal (if it still exists).
      const prev = prevFocusRef.current;
      if (prev && document.contains(prev)) prev.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const requestClose = () => {
    setClosing(true);
    window.setTimeout(() => closeRef.current(), 130);
  };

  if (!open) return null;
  const sizeCls = size === 'sm' ? 'modal-sm' : size === 'lg' ? 'modal-lg' : size === 'xl' ? 'modal-xl' : '';

  return createPortal(
    <div className={cn('modal-overlay', closing && 'closing')} onMouseDown={(e) => { if (e.target === e.currentTarget) requestClose(); }}>
      <div ref={dialogRef} tabIndex={-1} className={cn('modal', sizeCls)} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div>
            <h2>{title}</h2>
            {sub && <div className="sub">{sub}</div>}
          </div>
          <button className="modal-close" onClick={requestClose} aria-label="Close"><X /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>,
    document.body
  );
};

/* ---------- confirm dialog ---------- */
export const ConfirmDialog: React.FC = () => {
  const { confirmState, resolveConfirm } = useStore();
  if (!confirmState) return null;
  const tone = confirmState.tone || 'danger';
  const Icon = tone === 'danger' ? AlertTriangle : tone === 'warn' ? AlertTriangle : Info;
  const close = (v: boolean) => {
    // FC5: target THIS dialog's overlay (the topmost/last one) — with a parent
    // modal open, querySelector would hit the parent's overlay instead.
    const overlays = document.querySelectorAll('.modal-overlay');
    const el = overlays[overlays.length - 1];
    if (el) el.classList.add('closing');
    window.setTimeout(() => resolveConfirm(v), 130);
  };
  return (
    <Modal
      open
      onClose={() => close(false)}
      title={confirmState.title}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={() => close(false)}>{confirmState.cancelLabel || 'Cancel'}</Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={() => close(true)}>
            {confirmState.confirmLabel || 'Confirm'}
          </Button>
        </>
      }
    >
      <div className="flex gap-16" style={{ alignItems: 'flex-start' }}>
        <div className={`confirm-icon ${tone}`}><Icon /></div>
        <p style={{ color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.6 }}>{confirmState.message}</p>
      </div>
    </Modal>
  );
};

/* ---------- toasts ---------- */
export const ToastStack: React.FC = () => {
  const { toasts, dismissToast } = useStore();
  const icons = { success: CheckCircle2, error: AlertCircle, warning: AlertTriangle, info: Info };
  return createPortal(
    <div className="toast-stack" aria-live="polite">
      {toasts.map((t) => {
        const Icon = icons[t.type];
        return (
          <div key={t.id} className={cn('toast', t.type)}>
            <span className="t-ico"><Icon size={17} /></span>
            <div className="grow">
              <div className="t-title">{t.title}</div>
              {t.message && <div className="t-msg">{t.message}</div>}
            </div>
            <button className="t-close" onClick={() => dismissToast(t.id)} aria-label="Dismiss"><X /></button>
          </div>
        );
      })}
    </div>,
    document.body
  );
};

/* ---------- empty state ---------- */
export const EmptyState: React.FC<{ icon?: React.ReactNode; title: string; message?: string; action?: React.ReactNode }> =
  ({ icon, title, message, action }) => (
    <div className="empty">
      <div className="empty-ico">{icon || <Inbox />}</div>
      <h4>{title}</h4>
      {message && <p>{message}</p>}
      {action}
    </div>
  );

/* ---------- skeleton ---------- */
export const Skeleton: React.FC<{ className?: string; style?: React.CSSProperties }> = ({ className, style }) =>
  <div className={cn('skeleton', className)} style={style} />;

export const SkeletonCard: React.FC = () => (
  <div className="card card-pad">
    <div className="skeleton-line">
      <div className="skeleton skeleton-text" style={{ width: '40%' }} />
      <div className="skeleton skeleton-text" style={{ width: '65%', height: 26 }} />
      <div className="skeleton skeleton-text" style={{ width: '55%' }} />
    </div>
  </div>
);

/* ---------- tabs ---------- */
export const Tabs: React.FC<{ tabs: Array<{ id: string; label: React.ReactNode; count?: number }>; active: string; onChange: (id: string) => void; className?: string }> =
  ({ tabs, active, onChange, className }) => (
    <div className={cn('tabs', className)}>
      {tabs.map((t) => (
        <button key={t.id} className={cn('tab', active === t.id && 'active')} onClick={() => onChange(t.id)}>
          {t.label}
          {t.count !== undefined && <span className="count">{t.count}</span>}
        </button>
      ))}
    </div>
  );

export const UnderlineTabs: React.FC<{ tabs: Array<{ id: string; label: React.ReactNode; count?: number }>; active: string; onChange: (id: string) => void }> =
  ({ tabs, active, onChange }) => (
    <div className="underline-tabs">
      {tabs.map((t) => (
        <button key={t.id} className={cn('underline-tab', active === t.id && 'active')} onClick={() => onChange(t.id)}>
          {t.label}
          {t.count !== undefined && <span style={{ opacity: 0.75 }}> ({t.count})</span>}
        </button>
      ))}
    </div>
  );

/* ---------- dropdown ---------- */
export const Dropdown: React.FC<{
  trigger: (props: { open: boolean; toggle: () => void }) => React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  align?: 'left' | 'right'; up?: boolean; className?: string;
}> = ({ trigger, children, align = 'right', up, className }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);
  return (
    <div className={cn('dropdown', className)} ref={ref}>
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open && (
        <div className={cn('dropdown-menu', align === 'left' && 'left', up && 'up')}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
};

/* ---------- pagination ---------- */
export const Pagination: React.FC<{ page: number; pageCount: number; total: number; onPage: (p: number) => void; label?: string }> =
  ({ page, pageCount, total, onPage, label = 'records' }) => {
    if (pageCount <= 1) {
      return <div className="pagination"><span>{total} {label}</span></div>;
    }
    const pages: number[] = [];
    const push = (p: number) => { if (p >= 1 && p <= pageCount && !pages.includes(p)) pages.push(p); };
    push(1); push(page - 1); push(page); push(page + 1); push(pageCount);
    pages.sort((a, b) => a - b);
    return (
      <div className="pagination">
        <span>
          {total} {label} · page {page} of {pageCount}
        </span>
        <div className="pages">
          <button className="page-btn" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft size={13} /></button>
          {pages.map((p, i) => (
            <React.Fragment key={p}>
              {i > 0 && pages[i - 1] !== p - 1 && <span style={{ padding: '6px 2px', color: 'var(--muted-2)' }}>…</span>}
              <button className={cn('page-btn', p === page && 'active')} onClick={() => onPage(p)}>{p}</button>
            </React.Fragment>
          ))}
          <button className="page-btn" disabled={page >= pageCount} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight size={13} /></button>
        </div>
      </div>
    );
  };

/* ---------- animated number ---------- */
export function useCountUp(value: number, duration = 700): number {
  const [display, setDisplay] = useState(value);
  const fromRef = useRef(value);
  const rafRef = useRef<number>();

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { setDisplay(value); fromRef.current = value; return; }
    const from = fromRef.current;
    const start = performance.now();
    const step = (now: number) => {
      const t = clamp((now - start) / duration, 0, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(from + (value - from) * eased);
      if (t < 1) rafRef.current = requestAnimationFrame(step);
      else fromRef.current = value;
    };
    rafRef.current = requestAnimationFrame(step);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [value, duration]);

  return display;
}

export const AnimatedNumber: React.FC<{ value: number; format?: (n: number) => string; className?: string }> =
  ({ value, format, className }) => {
    const v = useCountUp(value);
    return <span className={className}>{format ? format(v) : Math.round(v).toLocaleString()}</span>;
  };

/* ---------- progress ---------- */
export const ProgressBar: React.FC<{ value: number; max?: number; variant?: string; showLabel?: boolean; className?: string }> =
  ({ value, max = 100, variant, showLabel, className }) => {
    const pct = max > 0 ? clamp((value / max) * 100, 0, 100) : 0;
    return (
      <div className={cn('flex gap-8', className)} style={{ alignItems: 'center' }}>
        <div className="progress grow">
          <div className={cn('progress-bar', variant)} style={{ width: `${pct}%` }} />
        </div>
        {showLabel && <span className="progress-label">{Math.round(pct)}%</span>}
      </div>
    );
  };

/* ---------- trend pill ---------- */
export const Trend: React.FC<{ value: number | null; suffix?: string; invert?: boolean; label?: string }> =
  ({ value, suffix = '%', invert, label }) => {
    if (value === null || !Number.isFinite(value)) {
      return <span className="trend flat">—{label ? ` ${label}` : ''}</span>;
    }
    const good = invert ? value <= 0 : value >= 0;
    const cls = Math.abs(value) < 0.05 ? 'flat' : good ? 'up' : 'down';
    const Icon = value >= 0 ? ChevronUp : ChevronDown;
    return (
      <span className={`trend ${cls}`}>
        <Icon /> {Math.abs(value).toFixed(1)}{suffix}{label ? ` ${label}` : ''}
      </span>
    );
  };

/* ---------- page header ---------- */
export const PageHeader: React.FC<{ title: React.ReactNode; desc?: string; actions?: React.ReactNode }> =
  ({ title, desc, actions }) => (
    <div className="page-header anim-fade-up">
      <div>
        <h2>{title}</h2>
        {desc && <p className="desc">{desc}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );

/* ---------- section card with loading ---------- */
export const Section: React.FC<{ title?: React.ReactNode; sub?: string; action?: React.ReactNode; children: React.ReactNode; className?: string; flush?: boolean }> =
  ({ title, sub, action, children, className, flush }) => (
    <Card className={className}>
      {title && <CardHeader title={title} sub={sub} action={action} />}
      <div className={cn('card-body', flush && 'card-body-flush')}>{children}</div>
    </Card>
  );

/* ---------- data table helpers ---------- */
export const Th: React.FC<{ sortKey?: string; activeSort?: string; dir?: 'asc' | 'desc'; onSort?: (k: string) => void; children: React.ReactNode; className?: string; style?: React.CSSProperties }> =
  ({ sortKey, activeSort, dir, onSort, children, className, style }) => {
    const isSorted = sortKey && activeSort === sortKey;
    return (
      <th
        className={cn(sortKey && 'sortable', isSorted && 'sorted', className)}
        style={style}
        onClick={sortKey && onSort ? () => onSort(sortKey) : undefined}
      >
        {children}
        {sortKey && (
          <span className="sort-ico">
            {isSorted ? (dir === 'asc' ? <ChevronUp size={12} /> : <ChevronDown size={12} />) : <ChevronDown size={12} />}
          </span>
        )}
      </th>
    );
  };

export const RowActions: React.FC<{ children: React.ReactNode }> = ({ children }) =>
  <div className="row-actions">{children}</div>;

export const IconButton: React.FC<{ onClick?: () => void; title: string; children: React.ReactNode; tone?: 'default' | 'danger' }> =
  ({ onClick, title, children, tone = 'default' }) => (
    <button
      className="icon-btn"
      style={{ width: 30, height: 30 }}
      title={title}
      aria-label={title}
      onClick={(e) => { e.stopPropagation(); onClick?.(); }}
      onMouseEnter={(e) => { if (tone === 'danger') { e.currentTarget.style.color = 'var(--danger)'; e.currentTarget.style.borderColor = 'var(--danger)'; } }}
      onMouseLeave={(e) => { e.currentTarget.style.color = ''; e.currentTarget.style.borderColor = ''; }}
    >
      {children}
    </button>
  );

/* ---------- loading spinner ---------- */
export const Spinner: React.FC<{ size?: number; className?: string }> = ({ size = 16, className }) =>
  <Loader2 size={size} className={cn('spin', className)} />;

/* ---------- misc ---------- */
export const Dot: React.FC<{ color?: string }> = ({ color = 'green' }) =>
  <span className={`stat-dot ${color}`} />;

export const Kbd: React.FC<{ children: React.ReactNode }> = ({ children }) => <span className="kbd">{children}</span>;
