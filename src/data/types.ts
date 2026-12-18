// TW Fitness Management — core data model
// All entities used across the application.

export type ID = string;

export type Role = 'owner' | 'manager' | 'receptionist' | 'trainer' | 'member';

export type SubscriptionStatus = 'active' | 'expired' | 'frozen' | 'cancelled';

export interface BusinessHours {
  open: string; // HH:MM
  close: string;
}

export interface GymSettings {
  gymName: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  currency: string; // PKR
  currencySymbol: string; // ₨
  timeZone: string;
  businessHours: BusinessHours;
  invoicePrefix: string;
  invoiceNotes: string;
  taxRatePercent: number;
  dateFormat: string;
  notifyExpiryDays: number;
  attendanceAutoCheckoutMins: number;
  allowFrozenCheckIn: boolean;
  memberPortalEnabled: boolean;
}

export interface MembershipPlan {
  id: ID;
  name: string;
  code: string;
  durationDays: number;
  price: number;
  services: string[];
  access: string[]; // access restrictions / permissions e.g. "Gym floor", "Group classes"
  sessionLimit: number | null; // PT sessions included, null = unlimited gym access
  description: string;
  color: string;
  archived: boolean;
  createdAt: string;
}

export interface Subscription {
  id: ID;
  memberId: ID;
  planId: ID;
  startDate: string;
  endDate: string;
  pricePaid: number;
  status: SubscriptionStatus;
  freezeStart?: string;
  freezeEnd?: string;
  freezeReason?: string;
  renewedFromId?: ID;
  createdAt: string;
  note?: string;
}

export interface Member {
  id: ID;
  memberId: string; // human-friendly e.g. TW-0104
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  gender: 'male' | 'female' | 'other';
  dob?: string;
  address?: string;
  joinedAt: string;
  avatarColor: string;
  emergency: { name: string; relation: string; phone: string };
  currentSubscriptionId: ID | null;
  assignedTrainerId: ID | null;
  notes: string;
  portalAccess: boolean;
  status: 'active' | 'expired' | 'frozen' | 'pending';
}

export type TrainerSpecialization =
  | 'Strength' | 'Cardio' | 'HIIT' | 'Yoga' | 'Pilates' | 'CrossFit'
  | 'Functional Training' | 'Weight Loss' | 'Rehabilitation' | 'Boxing' | 'Nutrition';

export interface AvailabilitySlot {
  day: number; // 0 = Sunday
  start: string; // HH:MM
  end: string;
}

export interface Trainer {
  id: ID;
  staffId: string;
  name: string;
  phone: string;
  email: string;
  specializations: TrainerSpecialization[];
  experienceYears: number;
  employment: 'full-time' | 'part-time' | 'contract';
  status: 'active' | 'archived';
  joinedAt: string;
  avatarColor: string;
  bio: string;
  availability: AvailabilitySlot[];
  hourlyRate: number;
}

export interface StaffUser {
  id: ID;
  userId: string;
  name: string;
  role: Role;
  phone: string;
  email: string;
  status: 'active' | 'disabled';
  linkedTrainerId?: ID;
  linkedMemberId?: ID;
  lastLoginAt?: string;
  createdAt: string;
}

export interface AttendanceRecord {
  id: ID;
  memberId: ID;
  checkInAt: string; // ISO datetime
  checkOutAt: string | null;
  durationMin: number | null;
  method: 'qr' | 'manual' | 'search';
  note?: string;
}

export type ClassCategory =
  | 'Strength' | 'Cardio' | 'HIIT' | 'Yoga' | 'Pilates' | 'CrossFit' | 'Functional Training' | 'Other';

export interface ClassSession {
  id: ID;
  name: string;
  category: ClassCategory;
  trainerId: ID;
  date: string; // YYYY-MM-DD
  start: string; // HH:MM
  durationMin: number;
  capacity: number;
  description: string;
  status: 'scheduled' | 'completed' | 'cancelled';
  archived: boolean;
  createdAt: string;
}

export type BookingStatus = 'booked' | 'waitlist' | 'cancelled' | 'attended' | 'no-show';

export interface ClassBooking {
  id: ID;
  sessionId: ID;
  memberId: ID;
  status: BookingStatus;
  bookedAt: string;
}

export interface Exercise {
  id: ID;
  name: string;
  muscleGroup: string;
  equipment: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  instructions: string;
  archived: boolean;
}

export interface PlanExercise {
  exerciseId: ID;
  sets: number;
  reps: string; // e.g. "10" or "30s"
  restSec: number;
  order: number;
  notes: string;
}

export interface WorkoutPlan {
  id: ID;
  name: string;
  description: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  goal: string; // Fat Loss | Muscle Gain | Strength | Endurance | General Fitness
  durationWeeks: number;
  daysPerWeek: number;
  exercises: PlanExercise[];
  assignedMemberIds: ID[];
  createdBy: string;
  createdAt: string;
  archived: boolean;
}

export interface WorkoutLogEntry {
  exerciseId: ID;
  sets: number;
  reps: string;
  weightKg: number | null;
  durationMin: number | null;
  completed: boolean;
  notes: string;
}

export interface WorkoutSession {
  id: ID;
  memberId: ID;
  planId: ID | null;
  date: string;
  title: string;
  entries: WorkoutLogEntry[];
  notes: string;
  createdAt: string;
}

export interface BodyMetric {
  id: ID;
  memberId: ID;
  date: string;
  weightKg: number;
  heightCm: number | null;
  bodyFatPct: number | null;
  muscleMassKg: number | null;
  chestCm: number | null;
  waistCm: number | null;
  hipsCm: number | null;
  notes: string;
}

export type PTStatus = 'scheduled' | 'completed' | 'cancelled' | 'no-show';

export interface PTAppointment {
  id: ID;
  memberId: ID;
  trainerId: ID;
  date: string;
  start: string; // HH:MM
  end: string; // HH:MM
  sessionType: 'one-on-one' | 'assessment' | 'small-group' | 'rehab';
  status: PTStatus;
  notes: string;
  recurrence: 'none' | 'weekly' | 'biweekly';
  createdAt: string;
}

export type PaymentMethod = 'cash' | 'card' | 'bank_transfer' | 'jazzcash' | 'easypaisa' | 'other';
export type PaymentStatus = 'paid' | 'pending' | 'partial' | 'overdue' | 'failed';

export interface PaymentAuditEntry {
  at: string;
  field: string;
  from: string;
  to: string;
  by: string;
}

export interface Payment {
  id: ID;
  memberId: ID;
  subscriptionId: ID | null;
  invoiceId: ID | null;
  amount: number;
  date: string; // YYYY-MM-DD
  method: PaymentMethod;
  reference: string;
  status: PaymentStatus;
  notes: string;
  recordedBy: string;
  createdAt: string;
  audit: PaymentAuditEntry[];
}

export type InvoiceStatus = 'draft' | 'issued' | 'paid' | 'partial' | 'void';

export interface InvoiceItem {
  label: string;
  amount: number;
}

export interface Invoice {
  id: ID;
  invoiceNumber: string;
  memberId: ID;
  subscriptionId: ID | null;
  items: InvoiceItem[];
  subtotal: number;
  discount: number;
  total: number;
  amountPaid: number;
  status: InvoiceStatus;
  issuedAt: string;
  dueAt: string;
  notes: string;
}

export type ExpenseCategory =
  | 'Rent' | 'Utilities' | 'Salaries' | 'Equipment' | 'Maintenance'
  | 'Marketing' | 'Supplies' | 'Other';

export interface Expense {
  id: ID;
  category: ExpenseCategory;
  amount: number;
  date: string;
  description: string;
  vendor: string;
  method: PaymentMethod;
  recordedBy: string;
  createdAt: string;
}

export type EquipmentCategory =
  | 'Cardio' | 'Strength' | 'Free Weights' | 'Functional' | 'Flexibility' | 'Other';
export type EquipmentStatus = 'active' | 'maintenance' | 'retired';
export type EquipmentCondition = 'excellent' | 'good' | 'fair' | 'poor';

export interface Equipment {
  id: ID;
  assetCode: string;
  name: string;
  category: EquipmentCategory;
  brand: string;
  purchaseDate: string;
  purchasePrice: number;
  condition: EquipmentCondition;
  status: EquipmentStatus;
  location: string;
  lastMaintenance: string | null;
  nextMaintenance: string | null;
  notes: string;
  archived: boolean;
}

export interface MaintenanceRecord {
  id: ID;
  equipmentId: ID;
  date: string;
  type: 'inspection' | 'repair' | 'servicing' | 'part-replacement';
  cost: number;
  performedBy: string;
  notes: string;
}

export type NotificationType =
  | 'expiry' | 'expired' | 'overdue' | 'new-member' | 'maintenance'
  | 'pt-upcoming' | 'class-full' | 'payment' | 'system';

export interface AppNotification {
  id: ID;
  type: NotificationType;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
  route?: string;
  entityKey?: string; // stable key for derived notifications (dedupe)
}

export interface ActivityEvent {
  id: ID;
  at: string;
  actor: string;
  action: string;
  target: string;
  route?: string;
}

/** Root database shape persisted to storage. */
export interface DB {
  version: number;
  seededAt: string;
  seed: number;
  settings: GymSettings;
  plans: MembershipPlan[];
  members: Member[];
  subscriptions: Subscription[];
  trainers: Trainer[];
  staff: StaffUser[];
  attendance: AttendanceRecord[];
  classSessions: ClassSession[];
  bookings: ClassBooking[];
  exercises: Exercise[];
  workoutPlans: WorkoutPlan[];
  workoutSessions: WorkoutSession[];
  bodyMetrics: BodyMetric[];
  ptAppointments: PTAppointment[];
  payments: Payment[];
  invoices: Invoice[];
  expenses: Expense[];
  equipment: Equipment[];
  maintenance: MaintenanceRecord[];
  notifications: AppNotification[];
  activity: ActivityEvent[];
}
