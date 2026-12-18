// Demo role permissions — client-side demonstration only.
// PRODUCTION NOTE: real security requires server-side authentication &
// authorization. These checks shape the demo experience; they are not a
// security boundary.

import type { Role } from '../data/types';

export type Permission =
  | 'members:view' | 'members:write' | 'members:delete'
  | 'plans:write'
  | 'attendance:check'
  | 'staff:write'
  | 'classes:write'
  | 'workouts:write'
  | 'pt:write'
  | 'finance:view' | 'finance:write'
  | 'expenses:view' | 'expenses:write'
  | 'reports:view'
  | 'equipment:write'
  | 'settings:write' | 'settings:danger'
  | 'portal:access';

const ALL: Permission[] = [
  'members:view', 'members:write', 'members:delete', 'plans:write', 'attendance:check',
  'staff:write', 'classes:write', 'workouts:write', 'pt:write', 'finance:view',
  'finance:write', 'expenses:view', 'expenses:write', 'reports:view', 'equipment:write',
  'settings:write', 'settings:danger', 'portal:access',
];

const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  owner: ALL,
  manager: [
    'members:view', 'members:write', 'members:delete', 'plans:write', 'attendance:check',
    'staff:write', 'classes:write', 'workouts:write', 'pt:write', 'finance:view',
    'finance:write', 'expenses:view', 'expenses:write', 'reports:view', 'equipment:write',
    'settings:write', 'portal:access',
  ],
  receptionist: [
    'members:view', 'members:write', 'attendance:check', 'classes:write',
    'finance:view', 'finance:write', 'portal:access',
  ],
  trainer: [
    'members:view', 'attendance:check', 'classes:write', 'workouts:write', 'pt:write',
    'portal:access',
  ],
  member: ['portal:access'],
};

export function can(role: Role, perm: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(perm);
}

export const ROLE_LABELS: Record<Role, string> = {
  owner: 'Owner',
  manager: 'Manager',
  receptionist: 'Receptionist',
  trainer: 'Trainer',
  member: 'Member',
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  owner: 'Full access to every module, settings and data management.',
  manager: 'Runs day-to-day operations: members, staff, classes, finance and reports.',
  receptionist: 'Front desk: member registration, check-ins, class bookings and payments.',
  trainer: 'Coaching view: member profiles, schedules, workouts and PT sessions.',
  member: 'Customer experience through the separate Member Portal.',
};
