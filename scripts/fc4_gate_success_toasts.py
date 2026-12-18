#!/usr/bin/env python3
"""FC4 F-A2-006 helper: gate success toasts that IMMEDIATELY follow a `mutate(...)`
statement on the boolean write result.

Transform (statement-adjacent pairs only — semantics on success paths are unchanged):
    mutate((d) => {...}, {...});
    toast('success', ...);
→
    const __okW0 = mutate((d) => {...}, {...});
    if (__okW0) toast('success', ...);

Already-gated sites (`okWrite = mutate(` / `if (!mutate` / `const x = mutate`) are
skipped, as are pairs with any statement between the mutate call and the toast.
Non-adjacent pairs are reported for manual review (mandated flows were gated by
hand: Settings saveProfile/savePrefs, PaymentForm, MemberForm).
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "src"
FILES = sorted(list((ROOT / "pages").glob("*.tsx")) + list((ROOT / "components").glob("*.tsx")) + list((ROOT / "layout").glob("*.tsx")))

def find_matching(text: str, start: int) -> int:
    """start points at '('; return index just past the matching ')'."""
    depth = 0
    i = start
    in_str = None
    escape = False
    while i < len(text):
        ch = text[i]
        if in_str:
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == in_str:
                in_str = None
        else:
            if ch in "'\"`":
                in_str = ch
            elif ch == "(":
                depth += 1
            elif ch == ")":
                depth -= 1
                if depth == 0:
                    return i + 1
        i += 1
    return -1

changed_files = 0
total_gates = 0
non_adjacent = []

for path in FILES:
    text = path.read_text(encoding="utf-8")
    out = text
    counter = 0
    idx = 0
    mutate_pat = re.compile(r"(?<![\w.$!])mutate\(")
    while True:
        m = mutate_pat.search(out, idx)
        if not m:
            break
        open_paren = m.end() - 1
        end = find_matching(out, open_paren)
        if end < 0:
            break
        # statement position check: char before 'mutate' (skip whitespace) must not
        # be an operator that makes it an expression (assignment, !, etc.)
        pre = out[: m.start()].rstrip()
        prev_ch = pre[-1] if pre else "{"
        if prev_ch in "=!&,?:(" :
            idx = end
            continue
        # optional semicolon after the call
        j = end
        while j < len(out) and out[j] in " \t\r\n":
            j += 1
        if j < len(out) and out[j] == ";":
            j += 1
            while j < len(out) and out[j] in " \t\r\n":
                j += 1
        if not out.startswith("toast('success'", j):
            # look ahead for a non-adjacent success toast (report only)
            peek = out[j : j + 400]
            if re.match(r"[\s\S]{0,120}?toast\('success'", peek) and "mutate" not in peek.split("toast('success'")[0]:
                non_adjacent.append(f"{path.relative_to(ROOT)}:{out[:m.start()].count(chr(10))+1}")
            idx = end
            continue
        name = f"__okW{counter}"
        counter += 1
        # apply transform
        out = out[: m.start()] + f"const {name} = " + out[m.start() :]
        # toast position shifted by inserted prefix
        shift = len(f"const {name} = ")
        toast_pos = j + shift
        out = out[:toast_pos] + f"if ({name}) " + out[toast_pos :]
        total_gates += 1
        idx = toast_pos + len(f"if ({name}) ") + len("toast('success'")
    if out != text:
        path.write_text(out, encoding="utf-8")
        changed_files += 1
        print(f"gated: {path.relative_to(ROOT)}")

print(f"\nfiles changed: {changed_files}, gates added: {total_gates}")
if non_adjacent:
    print("\nNON-adjacent mutate→success pairs (manual review):")
    for x in non_adjacent:
        print("  " + x)
