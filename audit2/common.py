"""Shared helpers for Independent QA Audit 2 (audit-only; never modifies app source)."""
import json, os, re, datetime

BASE = 'http://localhost:5173'
RESULTS = os.path.join(os.path.dirname(__file__), 'results')


def rec(OUT, FAILS, name, ok, evidence=''):
    OUT[name] = {'status': 'PASS' if ok else 'FAIL', 'evidence': str(evidence)}
    print(f"[{'PASS' if ok else 'FAIL'}] {name}: {evidence}", flush=True)
    if not ok:
        FAILS.append(name)


def save(OUT, FAILS, file):
    os.makedirs(RESULTS, exist_ok=True)
    with open(os.path.join(RESULTS, file), 'w') as f:
        json.dump({'checks': OUT, 'failures': FAILS}, f, indent=2)
    total, failed = len(OUT), len(FAILS)
    print(f"\n==== {total - failed}/{total} checks passed ====", flush=True)
    if FAILS:
        print('FAILED: ' + ', '.join(FAILS), flush=True)
    return 1 if FAILS else 0


def getdb(page):
    return page.evaluate("() => JSON.parse(localStorage.getItem('twfm.db'))")


def money(n):
    return f"₨{int(n):,}"


def parse_money(txt):
    m = re.sub(r'[^\d-]', '', str(txt or ''))
    return int(m) if m not in ('', '-') else None


def parse_int(txt):
    m = re.search(r'-?\d+', str(txt or '').replace(',', ''))
    return int(m.group()) if m else None


def kpi_value(page, label):
    return page.locator(f".kpi:has(.kpi-label:text-is('{label}')) .kpi-value").first.inner_text()


def kpi_foot(page, label):
    el = page.locator(f".kpi:has(.kpi-label:text-is('{label}')) .kpi-foot")
    return el.first.inner_text() if el.count() else ''


def _business_tz():
    """FC4 F-A2-005: the app's configured Settings zone (seed default Asia/Karachi)."""
    import zoneinfo
    return zoneinfo.ZoneInfo('Asia/Karachi')


def today_iso():
    """Business-zone 'today' — matches the app's todayISO() under the default Settings."""
    return datetime.datetime.now(_business_tz()).date().isoformat()


def biz_date_of(iso):
    """Business-zone calendar date of a stored ISO timestamp — matches the app's
    businessDateOf() (F-A2-005: configured zone, never raw UTC)."""
    dt = datetime.datetime.fromisoformat(str(iso).replace('Z', '+00:00'))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=datetime.timezone.utc)
    return dt.astimezone(_business_tz()).date().isoformat()


def month_start(iso):
    d = datetime.date.fromisoformat(iso)
    return d.replace(day=1).isoformat()


def add_days(iso, n):
    return (datetime.date.fromisoformat(iso) + datetime.timedelta(days=n)).isoformat()


def add_months(iso, n):
    d = datetime.date.fromisoformat(iso)
    y, m = divmod(d.month - 1 + n, 12)
    y += d.year
    m += 1
    # clamp day
    day = d.day
    while True:
        try:
            return d.replace(year=y, month=m, day=day).isoformat()
        except ValueError:
            day -= 1


def end_of_month(iso):
    d = datetime.date.fromisoformat(iso)
    nxt = (d.replace(day=28) + datetime.timedelta(days=4)).replace(day=1)
    return (nxt - datetime.timedelta(days=1)).isoformat()


# ---- independent re-implementations (deliberately written from the spec, not imported) ----

def access_state(sub, today, expiry_days=7):
    """Independent memberAccessState: active | expiring | expired | frozen | none."""
    if not sub:
        return 'none'
    if sub['status'] == 'cancelled':
        return 'expired'
    fs, fe = sub.get('freezeStart'), sub.get('freezeEnd')
    if fs and fe and today >= fs and today <= fe:
        return 'frozen'
    if sub['status'] == 'frozen':
        # frozen status outside a window: app treats via window check only; mirror app
        pass
    days_left = (datetime.date.fromisoformat(sub['endDate']) - datetime.date.fromisoformat(today)).days
    if days_left < 0:
        return 'expired'
    if days_left <= expiry_days:
        return 'expiring'
    return 'active'


def received_for(db, invoice_id):
    return sum(p['amount'] for p in db['payments']
               if p.get('invoiceId') == invoice_id and p['status'] in ('paid', 'partial'))


def invoice_balance(inv):
    return max(0, inv['total'] - inv['amountPaid'])


def week_start_of(iso):
    d = datetime.date.fromisoformat(iso[:10])
    return (d - datetime.timedelta(days=d.weekday())).isoformat()


def week_end_of(iso):
    return (datetime.date.fromisoformat(week_start_of(iso)) + datetime.timedelta(days=6)).isoformat()
