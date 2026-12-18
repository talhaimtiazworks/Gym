"""Independent helpers for Independent QA Audit 3.

Audit-only module: never imports app code, never modifies source. All date
oracles are re-implemented here from the business spec using Python zoneinfo
(deliberately independent of the app's Intl-based implementation).
"""
import json
import os
import re
import datetime
from zoneinfo import ZoneInfo

BASE = 'http://localhost:5173'
RESULTS = os.path.join(os.path.dirname(__file__), 'results')
SHOTS = os.path.join(os.path.dirname(os.path.dirname(__file__)), '.screenshots', 'audit3')

DEFAULT_ZONE = 'Asia/Karachi'  # seed Settings.timeZone default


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


def shot(page, name):
    """Screenshot into .screenshots/audit3/ (audit evidence)."""
    os.makedirs(SHOTS, exist_ok=True)
    path = os.path.join(SHOTS, f'{name}.png')
    page.screenshot(path=path, full_page=False)
    return path


def getdb(page):
    return page.evaluate("() => JSON.parse(localStorage.getItem('twfm.db'))")


def setdb(page, db):
    page.evaluate("(d) => localStorage.setItem('twfm.db', JSON.stringify(d))", db)


def parse_money(txt):
    m = re.sub(r'[^\d-]', '', str(txt or ''))
    return int(m) if m not in ('', '-') else None


def parse_int(txt):
    m = re.search(r'-?\d+', str(txt or '').replace(',', ''))
    return int(m.group()) if m else None


def kpi_value(page, label):
    return page.locator(f".kpi:has(.kpi-label:text-is('{label}')) .kpi-value").first.inner_text()


# ---------------------------------------------------------------------------
# Independent business-date oracle (zoneinfo — NOT the app's code)
# ---------------------------------------------------------------------------

def zone(name=None):
    return ZoneInfo(name or DEFAULT_ZONE)


def biz_today(zone_name=None):
    """Business-zone date for 'now' — independent oracle for todayISO()."""
    return datetime.datetime.now(datetime.timezone.utc).astimezone(zone(zone_name)).date().isoformat()


def biz_date_of(iso, zone_name=None):
    """Business-zone calendar date of a stored ISO timestamp — independent
    oracle for businessDateOf()."""
    dt = datetime.datetime.fromisoformat(str(iso).replace('Z', '+00:00'))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=datetime.timezone.utc)
    return dt.astimezone(zone(zone_name)).date().isoformat()


def add_days(iso, n):
    return (datetime.date.fromisoformat(iso) + datetime.timedelta(days=n)).isoformat()


def month_start(iso):
    return iso[:8] + '01'


def end_of_month(iso):
    d = datetime.date.fromisoformat(iso)
    nxt = (d.replace(day=28) + datetime.timedelta(days=4)).replace(day=1)
    return (nxt - datetime.timedelta(days=1)).isoformat()


# ---------------------------------------------------------------------------
# Independent spec re-implementations (written from the business rules)
# ---------------------------------------------------------------------------

def access_state(sub, today, expiry_days=7):
    """Independent memberAccessState: active | expiring | expired | frozen | none."""
    if not sub:
        return 'none'
    if sub['status'] == 'cancelled':
        return 'expired'
    fs, fe = sub.get('freezeStart'), sub.get('freezeEnd')
    if fs and fe and today >= fs and today <= fe:
        return 'frozen'
    days_left = (datetime.date.fromisoformat(sub['endDate'])
                 - datetime.date.fromisoformat(today)).days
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


def active_bookings(db, class_id):
    """FIX2 semantics: only booked+waitlist imply the class operates."""
    return [b for b in db['bookings']
            if b.get('classId') == class_id and b.get('status') in ('booked', 'waitlist')]


def count_by_status(db, class_id, status):
    return len([b for b in db['bookings']
                if b.get('classId') == class_id and b.get('status') == status])


def console_guard(page, errors):
    """Attach a page console listener collecting error-level messages."""
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
