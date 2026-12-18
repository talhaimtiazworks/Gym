#!/bin/bash
# FC4 full regression battery — every suite, nothing weakened.
cd /home/user/tw-fitness-management || exit 1
exec > scripts/fc4_battery.log 2>&1
echo "BATTERY START $(date -u +%H:%M:%S)"

echo "== tsc =="
npx tsc --noEmit -p tsconfig.json; echo "TSC_RC=$?"

echo "== vitest (unit) =="
npx vitest run; echo "VITEST_RC=$?"

echo "== FC1 =="
python3 -u scripts/fix_cycle1_e2e.py; echo "FC1_RC=$?"

echo "== FC2 =="
python3 -u scripts/fix_cycle2_e2e.py; echo "FC2_RC=$?"

echo "== FC3 =="
python3 -u scripts/fix_cycle3_e2e.py; echo "FC3_RC=$?"

echo "== FC4 =="
python3 -u scripts/fix_cycle4_e2e.py; echo "FC4_RC=$?"

echo "== audit_calcs =="
python3 scripts/audit_calcs.py; echo "CALCS_RC=$?"

echo "== audit_scenarios =="
python3 scripts/audit_scenarios.py; echo "SCEN_RC=$?"

echo "== audit_permissions =="
python3 scripts/audit_permissions.py; echo "PERM_RC=$?"

echo "== smoke =="
python3 scripts/smoke_test.py; echo "SMOKE_RC=$?"

echo "== workflows =="
python3 scripts/workflows_test.py; echo "WF_RC=$?"

echo "== audit2 t1 finance =="
python3 audit2/t1_finance.py; echo "T1_RC=$?"

echo "== audit2 t2 lifecycle =="
python3 audit2/t2_lifecycle_attendance.py; echo "T2_RC=$?"

echo "== audit2 t3 classes =="
python3 audit2/t3_classes_trainers.py; echo "T3_RC=$?"

echo "== audit2 t4 permissions =="
python3 audit2/t4_permissions.py; echo "T4_RC=$?"

echo "== audit2 t5 storage =="
python3 audit2/t5_storage_backup.py; echo "T5_RC=$?"

echo "== audit2 t6 visual =="
python3 audit2/t6_visual_sweep.py; echo "T6_RC=$?"

echo "== audit2 t7 demo =="
python3 audit2/t7_demo_readiness.py; echo "T7_RC=$?"

echo "== audit2 t8 modules =="
python3 audit2/t8_module_consistency.py; echo "T8_RC=$?"

echo "== production build =="
npx vite build; echo "BUILD_RC=$?"

echo "BATTERY DONE $(date -u +%H:%M:%S)"
