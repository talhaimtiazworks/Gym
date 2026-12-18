#!/usr/bin/env python3
"""FC4 F-A2-005 helper: replace UTC/browser-local timestamp slicing with the
business-time-zone helpers (businessDateOf / businessHourOf / todayISO) and make
sure each touched file imports them from lib/utils."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "src"
FILES = [
    "lib/business.ts",
    "pages/Attendance.tsx",
    "pages/Overview.tsx",
    "pages/MemberProfile.tsx",
    "pages/Portal.tsx",
    "pages/Reports.tsx",
    "pages/Trainers.tsx",
    "components/PaymentForm.tsx",
]

def ensure_import(text: str, names: list[str]) -> str:
    # extend an existing utils import if present (any relative path to utils)
    m = re.search(r"import \{([^}]*)\} from '([^']*utils)';", text)
    if m:
        have = {n.strip() for n in m.group(1).split(',') if n.strip()}
        missing = [n for n in names if n not in have]
        if missing:
            all_names = sorted(have | set(missing))
            new = "import { " + ", ".join(all_names) + " } from '" + m.group(2) + "';"
            text = text[: m.start()] + new + text[m.end() :]
        return text
    # no utils import yet — insert after the last top import line
    lines = text.split("\n")
    last_imp = max(i for i, l in enumerate(lines) if l.startswith("import "))
    lines.insert(last_imp + 1, "import { " + ", ".join(names) + " } from '../lib/utils';")
    return "\n".join(lines)

total = 0
for rel in FILES:
    path = ROOT / rel
    text = path.read_text(encoding="utf-8")
    orig = text
    needed = set()

    def sub(pat, repl_fn):
        global text
        def r(m):
            needed.update(repl_fn(m)[1])
            return repl_fn(m)[0]
        text2 = re.sub(pat, r, text)
        text = text2

    # checkInAt day slices → business date
    text = re.sub(
        r"(\w[\w.]*)\.checkInAt\.slice\(0, *10\)",
        lambda m: f"businessDateOf({m.group(1)}.checkInAt)",
        text,
    )
    text = re.sub(
        r"(\w[\w.]*)\.checkInAt\.slice\(0, *7\)",
        lambda m: f"businessDateOf({m.group(1)}.checkInAt).slice(0, 7)",
        text,
    )
    # other timestamp day slices
    text = re.sub(
        r"(\w[\w.]*)\.at\.slice\(0, *10\)",
        lambda m: f"businessDateOf({m.group(1)}.at)",
        text,
    )
    text = re.sub(
        r"(\w[\w.]*)\.lastLoginAt\.slice\(0, *10\)",
        lambda m: f"businessDateOf({m.group(1)}.lastLoginAt)",
        text,
    )
    # peak-hour bucketing → business hour
    text = re.sub(
        r"new Date\((\w[\w.]*)\.checkInAt\)\.getHours\(\)",
        lambda m: f"businessHourOf({m.group(1)}.checkInAt)",
        text,
    )

    if text != orig:
        # collect which helpers are now referenced
        names = []
        if "businessDateOf(" in text and "businessDateOf(" not in orig:
            names.append("businessDateOf")
        if re.search(r"(?<!function )businessDateOf\(", text) and "businessDateOf(" not in orig:
            pass
        if "businessHourOf(" in text and "businessHourOf(" not in orig:
            names.append("businessHourOf")
        # names already present in file (from original) shouldn't be re-imported; ensure_import handles
        present = set(re.findall(r"business(?:DateOf|HourOf)", orig))
        names = [n for n in names if n not in present]
        if names:
            text = ensure_import(text, names)
        path.write_text(text, encoding="utf-8")
        total += 1
        print(f"updated: {rel}")

print(f"files updated: {total}")
