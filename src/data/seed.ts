// TW Fitness Management — deterministic demo dataset.
// Generated once from a fixed seed and persisted; reloading never re-rolls data.
// All records are fictional and for demonstration purposes only.

import type {
  DB, MembershipPlan, Member, Subscription, Trainer, StaffUser, AttendanceRecord,
  ClassSession, ClassBooking, Exercise, WorkoutPlan, WorkoutSession, BodyMetric,
  PTAppointment, Payment, Invoice, Expense, Equipment, MaintenanceRecord,
  AppNotification, ActivityEvent, GymSettings,
} from './types';
import { mulberry32, addDays, addMonths, toISODate, parseISO, todayISO, avatarColorFor, uid, startOfMonthISO, setBusinessTimeZone, businessHourOf } from '../lib/utils';
import { computeEndDate, memberAccessState } from '../lib/business';

type RNG = () => number;

const SEED = 20261212;

function pick<T>(rng: RNG, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

function randInt(rng: RNG, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

let seqCounter = 0;
function seq(prefix: string): string {
  seqCounter += 1;
  return `${prefix}_${String(seqCounter).padStart(5, '0')}`;
}

// ---------- name pools (Pakistani demo names — fictional) ----------
const MALE_FIRST = ['Ahmed', 'Bilal', 'Usman', 'Hamza', 'Faisal', 'Omar', 'Hassan', 'Ali', 'Zain', 'Daniyal', 'Kamran', 'Shahzaib', 'Talha', 'Imran', 'Saad', 'Farhan', 'Rehan', 'Arsalan', 'Muzammil', 'Danish', 'Ahsan', 'Kashif', 'Noman', 'Waleed', 'Shehryar', 'Faizan', 'Nadeem', 'Yasin', 'Junaid', 'Adnan', 'Babar', 'Tahir', 'Salman', 'Zeeshan', 'Amir'];
const FEMALE_FIRST = ['Ayesha', 'Sana', 'Hania', 'Zara', 'Mahnoor', 'Fatima', 'Aleena', 'Mehwish', 'Sidra', 'Areeba', 'Noor', 'Laiba', 'Iqra', 'Rabia', 'Sadia', 'Amna', 'Hira', 'Zainab', 'Mariam', 'Anam', 'Kainat', 'Saira', 'Nimra', 'Urwa', 'Mawra', 'Javeria', 'Shazia', 'Kashf', 'Gul', 'Rida', 'Areesh', 'Eman', 'Talia', 'Saba', 'Nida'];
const LAST_NAMES = ['Khan', 'Ahmed', 'Raza', 'Aslam', 'Malik', 'Javed', 'Baig', 'Farooqi', 'Sheikh', 'Qureshi', 'Siddiqui', 'Chaudhry', 'Iqbal', 'Butt', 'Ghauri', 'Ansari', 'Niazi', 'Khattak', 'Yousaf', 'Memon', 'Abbasi', 'Tariq', 'Ibrahim', 'Hashmi', 'Nadeem', 'Randhawa', 'Lakhani', 'Mehmood', 'Saeed', 'Farooq', 'Zaidi', 'Akhtar', 'Hussain', 'Shah', 'Pervez'];

const EMERGENCY_RELATIONS = ['Father', 'Mother', 'Spouse', 'Brother', 'Sister', 'Uncle', 'Friend'];

const GYM_NAME = 'TW Fitness Management';

// ---------- settings ----------
function makeSettings(): GymSettings {
  return {
    gymName: GYM_NAME,
    tagline: 'Everything your gym needs to operate, organized in one professional management system.',
    address: '24-B Main Boulevard, Gulberg III, Lahore, Pakistan',
    phone: '+92 300 1234567',
    email: 'hello@twfitness.pk',
    website: 'https://twfitness.pk',
    currency: 'PKR',
    currencySymbol: '₨',
    timeZone: 'Asia/Karachi',
    businessHours: { open: '06:00', close: '23:00' },
    invoicePrefix: 'TW-INV',
    invoiceNotes: 'Thank you for training with TW Fitness Management. Payments are non-refundable once the membership period has started.',
    taxRatePercent: 0,
    dateFormat: 'YYYY-MM-DD',
    notifyExpiryDays: 7,
    attendanceAutoCheckoutMins: 300,
    allowFrozenCheckIn: false,
    memberPortalEnabled: true,
  };
}

// ---------- plans ----------
function makePlans(): MembershipPlan[] {
  const now = todayISO();
  const defs: Array<Omit<MembershipPlan, 'id' | 'createdAt' | 'archived'>> = [
    { name: 'Monthly', code: 'MON', durationDays: 30, price: 3500, services: ['Gym floor access', 'Locker room', 'Body composition check'], access: ['Gym floor', 'Cardio zone'], sessionLimit: null, description: 'Flexible month-to-month membership.', color: '#22A447' },
    { name: 'Quarterly', code: 'QTR', durationDays: 90, price: 9000, services: ['Gym floor access', 'Locker room', '1 group class / week'], access: ['Gym floor', 'Cardio zone', 'Group classes'], sessionLimit: null, description: 'Three months of unlimited training.', color: '#137A35' },
    { name: 'Six Months', code: 'SIX', durationDays: 180, price: 16000, services: ['Gym floor access', 'Locker room', 'Group classes', 'Monthly progress review'], access: ['Gym floor', 'Cardio zone', 'Group classes', 'Sauna'], sessionLimit: null, description: 'Best value for committed members.', color: '#0E8C6A' },
    { name: 'Annual', code: 'ANN', durationDays: 365, price: 28000, services: ['All areas access', 'Group classes', 'Quarterly PT session', 'Guest pass ×2'], access: ['Gym floor', 'Cardio zone', 'Group classes', 'Sauna', 'Steam room'], sessionLimit: 4, description: 'Full-year premium membership.', color: '#1D6FA5' },
    { name: 'Student Plan', code: 'STU', durationDays: 90, price: 6500, services: ['Gym floor access', 'Locker room'], access: ['Gym floor', 'Cardio zone'], sessionLimit: null, description: 'Discounted plan with valid student ID.', color: '#6B4FBB' },
    { name: 'Couple Plan', code: 'CPL', durationDays: 365, price: 48000, services: ['Two full memberships', 'Group classes', 'Couple assessment'], access: ['Gym floor', 'Cardio zone', 'Group classes', 'Sauna'], sessionLimit: 2, description: 'Two-person annual membership.', color: '#B23A6B' },
    { name: 'Personal Training', code: 'PT', durationDays: 90, price: 24000, services: ['12 PT sessions', 'Custom workout plan', 'Nutrition guidance'], access: ['Gym floor', 'Cardio zone'], sessionLimit: 12, description: 'Coach-led transformation package.', color: '#C2703A' },
    { name: 'Flexible Custom', code: 'CUS', durationDays: 45, price: 6000, services: ['Gym floor access', 'Flexible dates'], access: ['Gym floor', 'Cardio zone'], sessionLimit: null, description: 'Custom duration for special cases.', color: '#8A6D1F' },
  ];
  return defs.map((d, i) => ({ ...d, id: `plan_${String(i + 1).padStart(2, '0')}`, archived: false, createdAt: addDays(now, -400 + i * 3) }));
}

// ---------- exercises ----------
function makeExercises(): Exercise[] {
  const defs: Array<[string, string, string, Exercise['difficulty'], string]> = [
    ['Barbell Squat', 'Legs', 'Barbell', 'Intermediate', 'Keep chest tall, knees tracking over toes, descend to parallel or below.'],
    ['Deadlift', 'Back', 'Barbell', 'Advanced', 'Hinge at hips, brace core, bar close to shins, lock out hips and knees together.'],
    ['Bench Press', 'Chest', 'Barbell', 'Intermediate', 'Shoulder blades pinned, lower bar to mid-chest, press up and slightly back.'],
    ['Overhead Press', 'Shoulders', 'Barbell', 'Intermediate', 'Squeeze glutes, ribs down, press the bar in a straight line overhead.'],
    ['Pull-Up', 'Back', 'Bodyweight', 'Intermediate', 'Full hang start, drive elbows down, chin over bar, control the descent.'],
    ['Lat Pulldown', 'Back', 'Machine', 'Beginner', 'Pull bar to upper chest, lean back slightly, avoid swinging.'],
    ['Dumbbell Row', 'Back', 'Dumbbell', 'Beginner', 'Flat back, pull elbow toward hip, squeeze shoulder blade at top.'],
    ['Romanian Deadlift', 'Hamstrings', 'Barbell', 'Intermediate', 'Soft knees, push hips back, feel the hamstring stretch, neutral spine.'],
    ['Walking Lunge', 'Legs', 'Dumbbell', 'Beginner', 'Long step, front knee over ankle, torso upright, alternate legs.'],
    ['Leg Press', 'Legs', 'Machine', 'Beginner', 'Feet mid-platform, lower until knees reach 90°, do not lock out hard.'],
    ['Leg Curl', 'Hamstrings', 'Machine', 'Beginner', 'Hips flat, curl smoothly, control the negative.'],
    ['Cable Fly', 'Chest', 'Cable', 'Beginner', 'Slight elbow bend, bring hands together with a controlled squeeze.'],
    ['Dumbbell Curl', 'Arms', 'Dumbbell', 'Beginner', 'Elbows pinned to sides, no swinging, full range of motion.'],
    ['Triceps Rope Pushdown', 'Arms', 'Cable', 'Beginner', 'Elbows fixed, press down and spread the rope at the bottom.'],
    ['Plank', 'Core', 'Bodyweight', 'Beginner', 'Neutral spine, squeeze glutes, breathe steadily, hold for time.'],
    ['Hanging Knee Raise', 'Core', 'Bodyweight', 'Intermediate', 'Control the swing, curl pelvis up, lower slowly.'],
    ['Russian Twist', 'Core', 'Dumbbell', 'Beginner', 'Lean back 45°, rotate from the thorax, not just the arms.'],
    ['Treadmill Intervals', 'Cardio', 'Machine', 'Beginner', 'Alternate 1 min hard / 2 min easy for the target duration.'],
    ['Rowing Machine', 'Cardio', 'Machine', 'Intermediate', 'Legs – hips – arms on the drive, reverse on the recovery.'],
    ['Assault Bike Sprint', 'Cardio', 'Machine', 'Advanced', 'Drive hard for the work interval, easy spin on recovery.'],
    ['Kettlebell Swing', 'Full Body', 'Kettlebell', 'Intermediate', 'Explosive hip hinge, float the bell to chest height, no arm pull.'],
    ['Battle Rope Waves', 'Full Body', 'Rope', 'Beginner', 'Quarter squat, alternating waves from the shoulders, keep core tight.'],
    ['Box Jump', 'Plyometrics', 'Box', 'Intermediate', 'Land soft with bent knees, step down to protect the Achilles.'],
    ['Farmer Carry', 'Full Body', 'Dumbbell', 'Beginner', 'Tall posture, tight grip, short controlled steps.'],
    ['Hip Thrust', 'Glutes', 'Barbell', 'Intermediate', 'Chin tucked, ribs down, squeeze glutes hard at lockout.'],
    ['Stretch & Mobility Flow', 'Flexibility', 'Mat', 'Beginner', 'Move slowly through each position, breathe into the stretch.'],
  ];
  return defs.map((d, i) => ({
    id: `ex_${String(i + 1).padStart(3, '0')}`,
    name: d[0], muscleGroup: d[1], equipment: d[2], difficulty: d[3], instructions: d[4], archived: false,
  }));
}

// ---------- trainers & staff ----------
function makeTrainers(rng: RNG): Trainer[] {
  const defs: Array<[string, Trainer['specializations'], number, Trainer['employment'], string]> = [
    ['Bilal Ahmed', ['HIIT', 'CrossFit', 'Strength'], 8, 'full-time', 'Former national-level athlete. Specialises in high-intensity conditioning and functional strength.'],
    ['Nadia Khan', ['Yoga', 'Pilates', 'Rehabilitation'], 6, 'full-time', 'Certified Vinyasa and clinical Pilates instructor with a gentle, alignment-first approach.'],
    ['Usman Tariq', ['Strength', 'Functional Training'], 10, 'full-time', 'Powerlifting coach focused on technique, progressive overload and injury-proof programming.'],
    ['Zara Sheikh', ['Weight Loss', 'Cardio', 'Nutrition'], 5, 'part-time', 'Lifestyle coach combining sustainable nutrition habits with cardio programming.'],
    ['Hamza Iqbal', ['CrossFit', 'Functional Training', 'HIIT'], 7, 'full-time', 'CrossFit L2 coach running the morning WOD and competitor track.'],
    ['Ayesha Noor', ['Yoga', 'Pilates'], 4, 'part-time', 'Morning mobility and restorative yoga — popular with beginners and ladies’ batch.'],
    ['Faisal Mehmood', ['Boxing', 'Strength'], 9, 'contract', 'Ex-professional boxer teaching boxing fundamentals and conditioning.'],
    ['Sana Yousaf', ['Pilates', 'Nutrition', 'Weight Loss'], 5, 'part-time', 'Reformer Pilates and nutrition plans for boutique studio members.'],
  ];
  return defs.map((d, i) => {
    const name = d[0];
    const id = `tr_${String(i + 1).padStart(2, '0')}`;
    const availability = [1, 2, 3, 4, 5, 6].map((day) => ({
      day,
      start: pick(rng, ['06:00', '07:00', '08:00']),
      end: pick(rng, ['14:00', '16:00', '18:00', '20:00']),
    }));
    if (i % 3 === 0) availability.push({ day: 0, start: '08:00', end: '13:00' });
    return {
      id,
      staffId: `TCH-${String(i + 1).padStart(3, '0')}`,
      name,
      phone: `+92 3${randInt(rng, 10, 33)} ${randInt(rng, 1000000, 9999999)}`,
      email: `${name.toLowerCase().replace(/\s+/g, '.')}@twfitness.pk`,
      specializations: d[1],
      experienceYears: d[2],
      employment: d[3],
      status: 'active',
      joinedAt: addDays(todayISO(), -randInt(rng, 200, 1400)),
      avatarColor: avatarColorFor(name),
      bio: d[4],
      availability,
      hourlyRate: randInt(rng, 15, 45) * 100,
    };
  });
}

function makeStaff(rng: RNG, trainers: Trainer[]): StaffUser[] {
  const now = todayISO();
  const base: StaffUser[] = [
    { id: 'st_01', userId: 'owner', name: 'Talha Imtiaz', role: 'owner', phone: '+92 300 1112223', email: 'owner@twfitness.pk', status: 'active', lastLoginAt: new Date().toISOString(), createdAt: addDays(now, -500) },
    { id: 'st_02', userId: 'manager', name: 'Sara Ahmed', role: 'manager', phone: '+92 321 4455667', email: 'manager@twfitness.pk', status: 'active', lastLoginAt: addDays(now, -1), createdAt: addDays(now, -420) },
    { id: 'st_03', userId: 'reception', name: 'Kashif Mehmood', role: 'receptionist', phone: '+92 333 8877665', email: 'frontdesk@twfitness.pk', status: 'active', lastLoginAt: new Date().toISOString(), createdAt: addDays(now, -300) },
  ];
  const trainerAccounts = trainers.slice(0, 4).map((t, i) => ({
    id: `st_t${i}`,
    userId: `trainer${i + 1}`,
    name: t.name,
    role: 'trainer' as const,
    phone: t.phone,
    email: t.email,
    status: 'active' as const,
    linkedTrainerId: t.id,
    lastLoginAt: addDays(todayISO(), -randInt(rng, 0, 3)),
    createdAt: t.joinedAt,
  }));
  return [...base, ...trainerAccounts];
}

// ---------- members & subscriptions ----------
interface MemberSeed {
  members: Member[];
  subscriptions: Subscription[];
}

function makeMembersAndSubs(rng: RNG, plans: MembershipPlan[], trainers: Trainer[], today: string): MemberSeed {
  const members: Member[] = [];
  const subscriptions: Subscription[] = [];
  const usedNames = new Set<string>();

  const planWeights: Array<[string, number]> = [
    ['plan_01', 22], ['plan_02', 18], ['plan_03', 14], ['plan_04', 14],
    ['plan_05', 12], ['plan_06', 4], ['plan_07', 10], ['plan_08', 6],
  ];
  const totalW = planWeights.reduce((a, p) => a + p[1], 0);
  const pickPlan = (): MembershipPlan => {
    let r = rng() * totalW;
    for (const [id, w] of planWeights) {
      r -= w;
      if (r <= 0) return plans.find((p) => p.id === id)!;
    }
    return plans[0];
  };

  // Distribution of current membership states:
  // ~70% active, ~8% expiring within 7 days, ~10% expired, ~5% frozen, rest active long
  const TOTAL = 68;

  for (let i = 0; i < TOTAL; i++) {
    const gender: 'male' | 'female' = rng() < 0.55 ? 'male' : 'female';
    const first = pick(rng, gender === 'male' ? MALE_FIRST : FEMALE_FIRST);
    let last = pick(rng, LAST_NAMES);
    let nameKey = `${first} ${last}`;
    let guard = 0;
    while (usedNames.has(nameKey) && guard < 40) {
      last = pick(rng, LAST_NAMES);
      nameKey = `${first} ${last}`;
      guard++;
    }
    usedNames.add(nameKey);

    const id = `mem_${String(i + 1).padStart(3, '0')}`;
    const memberId = `TW-${String(101 + i).padStart(4, '0')}`;
    const plan = pickPlan();
    const trainer = rng() < 0.65 ? pick(rng, trainers) : null;
    // Joined-recency mapping keeps one rng() call (stream-stable) while guaranteeing
    // a lively set of joins inside the current and previous calendar months.
    const joinRoll = randInt(rng, 1, 720);
    let joinDays: number;
    if (joinRoll <= 90) joinDays = Math.max(1, Math.ceil((joinRoll * 11) / 90));          // last 11 days (this month)
    else if (joinRoll <= 145) joinDays = 12 + Math.ceil(((joinRoll - 90) * 30) / 55);     // 12-41 days (last month)
    else joinDays = joinRoll;                                                             // older
    const joinedAt = addDays(today, -joinDays);

    // Decide lifecycle bucket
    const bucketRoll = rng();
    let bucket: 'active' | 'expiring' | 'expired' | 'frozen';
    if (bucketRoll < 0.70) bucket = 'active';
    else if (bucketRoll < 0.80) bucket = 'expiring';
    else if (bucketRoll < 0.92) bucket = 'expired';
    else bucket = 'frozen';

    // Build subscription chain: past renewals + current.
    // Each period after the first is a true renewal — renewedFromId links the chain
    // so renewal metrics, profile history and Plans "Renewals tracked" reflect records.
    const chainLength = randInt(rng, 1, 3);
    let currentSubId: string | null = null;
    let cursorEnd: string | null = null;
    let prevSubId: string | null = null;

    for (let c = 0; c < chainLength; c++) {
      const subId = seq('sub');
      const isCurrent = c === chainLength - 1;
      let startDate: string;
      if (cursorEnd) startDate = cursorEnd;
      else {
        // current membership start relative to bucket
        if (bucket === 'active') startDate = addDays(today, -randInt(rng, 3, Math.min(plan.durationDays - 10, plan.durationDays - 5)));
        else if (bucket === 'expiring') startDate = addDays(today, -randInt(rng, plan.durationDays - 7, plan.durationDays - 1));
        else if (bucket === 'expired') startDate = addDays(today, -randInt(rng, plan.durationDays + 5, plan.durationDays + 90));
        else startDate = addDays(today, -randInt(rng, 5, Math.min(plan.durationDays - 15, plan.durationDays - 5)));
        // chain starts earlier for previous subs
        if (chainLength > 1 && !cursorEnd) startDate = addDays(startDate, -plan.durationDays * (chainLength - 1 - c));
      }
      const endDate = computeEndDate(startDate, plan.durationDays, 0);
      const price = plan.price - (rng() < 0.18 ? Math.round(plan.price * 0.1 * rng()) : 0);

      const sub: Subscription = {
        id: subId,
        memberId: id,
        planId: plan.id,
        startDate,
        endDate,
        pricePaid: price,
        status: 'active',
        createdAt: startDate,
        renewedFromId: prevSubId ?? undefined,
      };

      if (isCurrent) {
        if (bucket === 'expired') sub.status = 'expired';
        if (bucket === 'frozen') {
          sub.status = 'frozen';
          sub.freezeStart = addDays(today, -randInt(rng, 3, 20));
          sub.freezeEnd = addDays(today, randInt(rng, 10, 40));
          sub.freezeReason = pick(rng, ['Travel', 'Medical leave', 'Injury rehabilitation', 'Exams']);
        }
        currentSubId = subId;
      } else {
        sub.status = 'expired';
      }
      subscriptions.push(sub);
      cursorEnd = endDate;
      prevSubId = subId;
    }

    const currentSub = subscriptions.find((s) => s.id === currentSubId)!;
    let status: Member['status'] = 'active';
    if (currentSub.status === 'expired') status = 'expired';
    else if (currentSub.status === 'frozen') status = 'frozen';

    const firstName = first;
    const lastName = last;
    members.push({
      id,
      memberId,
      firstName,
      lastName,
      email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}${i % 97}@example.com`,
      phone: `+92 3${randInt(rng, 10, 33)} ${randInt(rng, 1000000, 9999999)}`,
      gender,
      dob: `${randInt(rng, 1985, 2006)}-${String(randInt(rng, 1, 12)).padStart(2, '0')}-${String(randInt(rng, 1, 28)).padStart(2, '0')}`,
      address: `${randInt(rng, 1, 400)}-${pick(rng, ['C', 'D', 'E', 'F'])}, Block ${pick(rng, ['G', 'H', 'J', 'K'])} Phase ${randInt(rng, 1, 5)}, Lahore`,
      joinedAt,
      avatarColor: avatarColorFor(nameKey),
      emergency: {
        name: `${pick(rng, MALE_FIRST)} ${lastName}`,
        relation: pick(rng, EMERGENCY_RELATIONS),
        phone: `+92 3${randInt(rng, 10, 33)} ${randInt(rng, 1000000, 9999999)}`,
      },
      currentSubscriptionId: currentSubId,
      assignedTrainerId: trainer ? trainer.id : null,
      notes: rng() < 0.25 ? pick(rng, [
        'Prefers evening sessions.',
        'Working on a 12-week fat-loss block.',
        'Shoulder mobility — avoid overhead pressing for now.',
        'Renews on time; happy with the annual plan.',
        'Asked about couple plan for spouse next cycle.',
      ]) : '',
      portalAccess: rng() < 0.85,
      status,
    });
  }

  return { members, subscriptions };
}

// ---------- attendance ----------
function makeAttendance(rng: RNG, members: Member[], subs: Subscription[], plans: MembershipPlan[], today: string): AttendanceRecord[] {
  const out: AttendanceRecord[] = [];
  const planById = new Map(plans.map((p) => [p.id, p]));

  for (let d = 70; d >= 0; d--) {
    const day = addDays(today, -d);
    const dow = parseISO(day).getDay();
    const weekendBoost = dow === 0 || dow === 6 ? 1.15 : 1;
    const morning = rng();
    const evening = rng();

    for (const m of members) {
      const sub = subs.find((s) => s.id === m.currentSubscriptionId);
      if (!sub) continue;
      if (day < sub.startDate || day > sub.endDate) continue;
      if (sub.freezeStart && sub.freezeEnd && day >= sub.freezeStart && day <= sub.freezeEnd) continue;

      // visit frequency: some members come 3-6x/week, some 1-2x
      const freqSeed = (parseInt(m.id.slice(-3), 10) % 10) / 10; // deterministic per member
      const pVisit = (0.28 + freqSeed * 0.34) * weekendBoost;
      if (rng() > pVisit) continue;

      const hourRoll = rng();
      let hour: number;
      if (hourRoll < 0.34) hour = pick(rng, [6, 7, 7, 8, 8, 9]);
      else if (hourRoll < 0.52) hour = pick(rng, [11, 12, 13]);
      else hour = pick(rng, [17, 18, 18, 19, 19, 20, 21]);
      const minute = randInt(rng, 0, 59);
      const checkIn = new Date(parseISO(day).getTime() + hour * 3600000 + minute * 60000);
      const stayMin = randInt(rng, 35, 125);
      const checkOut = new Date(checkIn.getTime() + stayMin * 60000);
      const isToday = d === 0;
      const past = checkOut.getTime() < Date.now();

      out.push({
        id: seq('att'),
        memberId: m.id,
        checkInAt: checkIn.toISOString(),
        checkOutAt: isToday && !past ? null : checkOut.toISOString(),
        durationMin: isToday && !past ? null : stayMin,
        method: rng() < 0.55 ? 'qr' : rng() < 0.75 ? 'manual' : 'search',
      });
      void morning; void evening; void planById;
    }
  }
  // ensure today has a healthy number of open + closed visits
  return out;
}

// ---------- classes ----------
interface ClassTemplate {
  name: string;
  category: ClassSession['category'];
  trainerIdx: number;
  start: string;
  durationMin: number;
  capacity: number;
  days: number[];
  description: string;
}

// ---------- expenses ----------
function makeExpenses(rng: RNG, today: string): Expense[] {
  // Plausible small-gym operating profile: fixed contractual costs (rent, payroll),
  // seasonal utilities, and a varied tail of maintenance / marketing / supplies /
  // equipment spend. Monthly totals land in a believable band around the gym's
  // collected revenue — never a flat, suspiciously uniform figure.
  const out: Expense[] = [];
  const vendors: Record<string, string[]> = {
    Rent: ['Gulberg Property Group'],
    Utilities: ['LESCO', 'SNGPL', 'Internet — StormFiber'],
    Salaries: ['Staff payroll'],
    Equipment: ['IronWorks Fitness Supplies', 'Pak Gym Traders'],
    Maintenance: ['TechnoFix Services', 'Elevate Elevator Co.'],
    Marketing: ['Meta Ads', 'Google Ads', 'Local Print Co.'],
    Supplies: ['FreshWrap Supplies', 'CleanPro'],
    Other: ['Miscellaneous'],
  };

  for (let m = 6; m >= 0; m--) {
    const monthStart = startOfMonthISO(addMonths(today, -m));
    // fixed monthly contracts
    out.push({ id: seq('exp'), category: 'Rent', amount: 55000, date: addDays(monthStart, 1), description: 'Monthly gym rent — ground floor', vendor: vendors.Rent[0], method: 'bank_transfer', recordedBy: 'Sara Ahmed', createdAt: monthStart });
    out.push({ id: seq('exp'), category: 'Salaries', amount: 68000, date: addDays(monthStart, 2), description: 'Staff salaries — trainers & front desk', vendor: vendors.Salaries[0], method: 'bank_transfer', recordedBy: 'Sara Ahmed', createdAt: monthStart });
    out.push({ id: seq('exp'), category: 'Utilities', amount: randInt(rng, 95, 165) * 100, date: addDays(monthStart, 6), description: 'Electricity & gas bill', vendor: 'LESCO', method: 'bank_transfer', recordedBy: 'Talha Imtiaz', createdAt: monthStart });
    out.push({ id: seq('exp'), category: 'Utilities', amount: randInt(rng, 40, 75) * 100, date: addDays(monthStart, 8), description: 'Internet & telephone', vendor: 'StormFiber', method: 'card', recordedBy: 'Kashif Mehmood', createdAt: monthStart });

    // occasional trainer commissions / overtime on top of base payroll
    if (rng() < 0.40) {
      const d = addDays(monthStart, randInt(rng, 3, 24));
      if (d <= today) {
        out.push({ id: seq('exp'), category: 'Salaries', amount: Math.round(randInt(rng, 7000, 18000) / 100) * 100, date: d, description: 'Trainer commission & overtime', vendor: vendors.Salaries[0], method: 'bank_transfer', recordedBy: 'Sara Ahmed', createdAt: d });
      }
    }

    const extraCount = randInt(rng, 2, 4);
    for (let i = 0; i < extraCount; i++) {
      // Equipment purchases are rarer but larger; the rest are routine operating costs.
      const cat = rng() < 0.14
        ? ('Equipment' as const)
        : pick(rng, ['Maintenance', 'Marketing', 'Supplies', 'Other'] as const);
      const amountBase: Record<string, [number, number]> = {
        Maintenance: [2000, 14000],
        Marketing: [1500, 9000],
        Supplies: [800, 5500],
        Equipment: [6000, 26000],
        Other: [600, 6000],
      };
      const [lo, hi] = amountBase[cat];
      const dayOffset = randInt(rng, 1, 26);
      const date = addDays(monthStart, dayOffset);
      if (date > today) continue;
      const descMap: Record<string, string[]> = {
        Maintenance: ['Treadmill belt replacement', 'AC servicing', 'Weight plate repaint', 'Locker repair', 'Floor mat replacement'],
        Marketing: ['Instagram campaign', 'Google search ads', 'Flyer printing', 'Influencer collaboration', 'Referral posters'],
        Supplies: ['Cleaning supplies', 'Towel restock', 'Protein bar restock', 'First-aid supplies'],
        Equipment: ['New kettlebells set', 'Resistance bands', 'Rowing machine part', 'Yoga mats'],
        Other: ['Staff training workshop', 'Accounting fee', 'Insurance premium'],
      };
      out.push({
        id: seq('exp'),
        category: cat,
        amount: Math.round(randInt(rng, lo, hi) / 100) * 100,
        date,
        description: pick(rng, descMap[cat]),
        vendor: pick(rng, vendors[cat] || ['Vendor']),
        method: pick(rng, ['cash', 'bank_transfer', 'card', 'easypaisa'] as const),
        recordedBy: pick(rng, ['Talha Imtiaz', 'Sara Ahmed', 'Kashif Mehmood']),
        createdAt: date,
      });
    }
  }
  return out;
}

// ---------- equipment ----------
function makeEquipment(rng: RNG, today: string): { equipment: Equipment[]; maintenance: MaintenanceRecord[] } {
  const defs: Array<[string, Equipment['category'], string, number, Equipment['condition']]> = [
    ['Treadmill Pro X3', 'Cardio', 'LifeFitness', 385000, 'good'],
    ['Treadmill Pro X3', 'Cardio', 'LifeFitness', 385000, 'good'],
    ['Treadmill Sprint 2', 'Cardio', 'PowerMax', 245000, 'fair'],
    ['Elliptical E500', 'Cardio', 'Precor', 310000, 'good'],
    ['Upright Bike B2', 'Cardio', 'Monark', 145000, 'good'],
    ['Spin Bike Elite', 'Cardio', 'Keiser', 220000, 'excellent'],
    ['Rowing Machine R1', 'Cardio', 'Concept2', 295000, 'excellent'],
    ['Assault AirBike', 'Cardio', 'Rogue', 185000, 'good'],
    ['Squat Rack PowerRack', 'Strength', 'Rogue', 265000, 'excellent'],
    ['Squat Rack PowerRack', 'Strength', 'Rogue', 265000, 'good'],
    ['Olympic Barbell 20kg', 'Free Weights', 'Eleiko', 62000, 'good'],
    ['Olympic Barbell 20kg', 'Free Weights', 'Eleiko', 62000, 'good'],
    ['Bench Press Adjustable', 'Strength', 'Hammer Strength', 145000, 'good'],
    ['Leg Press 45°', 'Strength', 'Hammer Strength', 420000, 'good'],
    ['Cable Crossover Machine', 'Strength', 'LifeFitness', 480000, 'good'],
    ['Lat Pulldown Machine', 'Strength', 'TechGym', 185000, 'fair'],
    ['Seated Row Machine', 'Strength', 'TechGym', 165000, 'good'],
    ['Leg Curl Machine', 'Strength', 'TechGym', 155000, 'good'],
    ['Chest Press Machine', 'Strength', 'Hammer Strength', 210000, 'good'],
    ['Smith Machine', 'Strength', 'LifeFitness', 355000, 'good'],
    ['Dumbbell Set 5–40kg', 'Free Weights', 'Pak Gym Traders', 320000, 'excellent'],
    ['Kettlebell Set 8–32kg', 'Functional', 'Rogue', 95000, 'good'],
    ['Battle Ropes 15m', 'Functional', 'Rogue', 18000, 'good'],
    ['Pull-Up Rig 6-Station', 'Functional', 'Rogue', 245000, 'excellent'],
    ['Box Jump Set (30/45/60cm)', 'Functional', 'Pak Gym Traders', 24000, 'good'],
    ['Yoga Mat Bundle (20)', 'Flexibility', 'Manduka', 42000, 'good'],
    ['Heavy Bag 100lb', 'Other', 'Everlast', 28000, 'fair'],
    ['Foam Roller Station', 'Flexibility', 'TriggerPoint', 12000, 'good'],
  ];

  const equipment: Equipment[] = [];
  const maintenance: MaintenanceRecord[] = [];

  // Service cadence per category (days). nextMaintenance is always derived as
  // lastMaintenance + interval, so maintenance status is date-driven end to end.
  const SERVICE: Record<Equipment['category'], [number, number]> = {
    Cardio: [60, 75],
    Strength: [90, 120],
    'Free Weights': [150, 210],
    Functional: [120, 180],
    Flexibility: [180, 240],
    Other: [120, 180],
  };

  defs.forEach((d, i) => {
    const [name, category, brand, price, condition] = d;
    const purchaseDate = addDays(today, -randInt(rng, 120, 1300));
    const [iLo, iHi] = SERVICE[category];
    const interval = randInt(rng, iLo, iHi);

    // Lifecycle mixture — a believable fleet: some genuinely overdue (alerts stay
    // visible), some due soon, some just serviced, most mid-cycle.
    const roll = rng();
    let bucket: 'overdue' | 'soon' | 'recent' | 'mid';
    if (roll < 0.17) bucket = 'overdue';
    else if (roll < 0.35) bucket = 'soon';
    else if (roll < 0.65) bucket = 'recent';
    else bucket = 'mid';

    let lastMaint: string;
    let nextMaint: string;
    if (bucket === 'overdue') {
      lastMaint = addDays(today, -(interval + randInt(rng, 3, 45)));
      nextMaint = addDays(lastMaint, interval);
    } else if (bucket === 'soon') {
      nextMaint = addDays(today, randInt(rng, 1, 14));
      lastMaint = addDays(nextMaint, -interval);
    } else if (bucket === 'recent') {
      lastMaint = addDays(today, -randInt(rng, 2, 28));
      nextMaint = addDays(lastMaint, interval);
    } else {
      nextMaint = addDays(today, randInt(rng, 15, Math.max(16, interval - 10)));
      lastMaint = addDays(nextMaint, -interval);
    }

    // A serviced date can never predate the purchase — clamp (a freshly bought
    // asset simply starts its first service cycle from the purchase date).
    if (lastMaint < purchaseDate) {
      if (bucket === 'overdue') bucket = 'mid'; // too new to be overdue — schedule normally
      lastMaint = addDays(purchaseDate, randInt(rng, 3, 20));
      nextMaint = addDays(lastMaint, interval);
    }

    const status: Equipment['status'] = rng() < 0.09 ? 'maintenance' : 'active';
    const eq: Equipment = {
      id: `eq_${String(i + 1).padStart(3, '0')}`,
      assetCode: `AST-${String(i + 1).padStart(3, '0')}`,
      name,
      category,
      brand,
      purchaseDate,
      purchasePrice: price,
      condition,
      status,
      location: pick(rng, ['Cardio Zone', 'Strength Floor', 'Free Weights Area', 'Functional Zone', 'Studio 1', 'Studio 2']),
      lastMaintenance: lastMaint,
      nextMaintenance: nextMaint,
      notes: rng() < 0.2 ? pick(rng, ['Keep area wiped after use.', 'Slight noise — monitor.', 'Priority for next servicing round.']) : '',
      archived: false,
    };
    equipment.push(eq);

    // Service history: one record on the last-service date, plus older visits
    // (always at/after purchase) so the maintenance log reads like real upkeep.
    maintenance.push({
      id: seq('mnt'),
      equipmentId: eq.id,
      date: lastMaint,
      type: pick(rng, ['inspection', 'servicing', 'part-replacement'] as const),
      cost: Math.round(randInt(rng, 800, 14000) / 100) * 100,
      performedBy: pick(rng, ['TechnoFix Services', 'In-house maintenance', 'IronWorks Fitness Supplies']),
      notes: pick(rng, ['Routine check — all clear.', 'Lubricated moving parts.', 'Tightened bolts and recalibrated.']),
    });
    const olderCount = randInt(rng, 0, 2);
    for (let m = 0; m < olderCount; m++) {
      const span = Math.max(1, Math.floor((parseISO(lastMaint).getTime() - parseISO(purchaseDate).getTime()) / 86400000));
      const date = addDays(purchaseDate, randInt(rng, 0, span));
      if (date >= lastMaint) continue;
      maintenance.push({
        id: seq('mnt'),
        equipmentId: eq.id,
        date,
        type: pick(rng, ['inspection', 'repair', 'servicing', 'part-replacement'] as const),
        cost: Math.round(randInt(rng, 500, 18000) / 100) * 100,
        performedBy: pick(rng, ['TechnoFix Services', 'In-house maintenance', 'IronWorks Fitness Supplies']),
        notes: pick(rng, ['Routine check — all clear.', 'Lubricated moving parts.', 'Replaced worn belt/cable.', 'Tightened bolts and recalibrated.']),
      });
    }
  });

  return { equipment, maintenance };
}

// ---------- workout plans ----------
function makeWorkoutPlans(rng: RNG, exercises: Exercise[], members: Member[]): WorkoutPlan[] {
  const byGroup = (g: string) => exercises.filter((e) => e.muscleGroup === g || e.muscleGroup === 'Full Body');
  const mk = (id: string, name: string, description: string, difficulty: WorkoutPlan['difficulty'], goal: string, weeks: number, days: number, pool: Exercise[], createdBy: string): WorkoutPlan => {
    const chosen: Exercise[] = [];
    // Termination guarantee: pools are built by concatenating overlapping muscle-group
    // lists (e.g. [...core, ...byGroup('Flexibility')]), so pool.length can exceed the
    // number of DISTINCT exercise ids. The requested count must be clamped to the
    // distinct-id count or `while (chosen.length < count)` can never terminate
    // (latent date-dependent hang — blocked seeding entirely from 2026-12-14 onward).
    // Output-identical to the previous formula on every input where that formula
    // terminated: min(pool.length, randInt) <= distinct in all such cases.
    const requested = randInt(rng, 5, 8);
    const distinctIds = new Set(pool.map((e) => e.id)).size;
    const count = Math.min(pool.length, distinctIds, requested);
    const used = new Set<string>();
    let guard = 0;
    while (chosen.length < count) {
      if (++guard > 100000) break; // absolute safety net — never hit once count <= distinctIds
      const e = pick(rng, pool);
      if (used.has(e.id)) continue;
      used.add(e.id);
      chosen.push(e);
    }
    return {
      id,
      name,
      description,
      difficulty,
      goal,
      durationWeeks: weeks,
      daysPerWeek: days,
      exercises: chosen.map((e, i) => ({
        exerciseId: e.id,
        sets: randInt(rng, 3, 4),
        reps: pick(rng, ['8-10', '10-12', '12-15', '30s', '45s']),
        restSec: pick(rng, [45, 60, 75, 90, 120]),
        order: i + 1,
        notes: '',
      })),
      assignedMemberIds: [],
      createdBy,
      createdAt: addDays(todayISO(), -randInt(rng, 30, 300)),
      archived: false,
    };
  };

  const full = exercises;
  const legs = [...byGroup('Legs'), ...byGroup('Hamstrings'), ...byGroup('Glutes')];
  const push = [...byGroup('Chest'), ...byGroup('Shoulders'), ...byGroup('Arms')];
  const pull = [...byGroup('Back'), ...byGroup('Arms')];
  const core = [...byGroup('Core'), ...byGroup('Full Body')];

  const plans: WorkoutPlan[] = [
    mk('wp_01', 'Beginner Full-Body Foundation', 'Three-day full-body routine teaching the big movement patterns with conservative volume.', 'Beginner', 'General Fitness', 8, 3, full, 'Usman Tariq'),
    mk('wp_02', 'Fat Loss Accelerator', 'Circuit-style conditioning paired with strength to preserve lean mass while cutting.', 'Intermediate', 'Fat Loss', 12, 4, [...core, ...full], 'Zara Sheikh'),
    mk('wp_03', 'Upper / Lower Hypertrophy', 'Classic 4-day split focused on progressive overload and muscle growth.', 'Intermediate', 'Muscle Gain', 10, 4, [...push, ...pull, ...legs], 'Bilal Ahmed'),
    mk('wp_04', 'Strength Peak — Squat & Deadlift', 'Peaking block for the big three with dedicated accessory work.', 'Advanced', 'Strength', 12, 4, [...legs, ...pull], 'Usman Tariq'),
    mk('wp_05', 'Mobility & Core Reset', 'Low-intensity sessions for desk workers — hips, thoracic spine, core stability.', 'Beginner', 'General Fitness', 6, 3, [...core, ...byGroup('Flexibility')], 'Nadia Khan'),
    mk('wp_06', 'Conditioning for Athletes', 'Intervals, plyometrics and power work for field-sport conditioning.', 'Advanced', 'Endurance', 8, 5, [...full, ...byGroup('Cardio')], 'Hamza Iqbal'),
  ];

  // assign to members
  for (const p of plans) {
    const count = randInt(rng, 4, 11);
    const chosen = new Set<string>();
    while (chosen.size < count) chosen.add(pick(rng, members).id);
    p.assignedMemberIds = Array.from(chosen);
  }
  return plans;
}

function makeWorkoutSessions(rng: RNG, members: Member[], plans: WorkoutPlan[], today: string): WorkoutSession[] {
  const out: WorkoutSession[] = [];
  const assignable = members.filter((m) => m.status === 'active');
  for (let d = 60; d >= 1; d--) {
    const day = addDays(today, -d);
    const perDay = randInt(rng, 1, 4);
    for (let i = 0; i < perDay; i++) {
      const member = pick(rng, assignable);
      const plan = pick(rng, plans.filter((p) => p.assignedMemberIds.includes(member.id)));
      const entries = (plan ? plan.exercises.slice(0, 4) : []).map((pe) => ({
        exerciseId: pe.exerciseId,
        sets: pe.sets,
        reps: pe.reps,
        weightKg: rng() < 0.7 ? randInt(rng, 10, 120) : null,
        durationMin: null,
        completed: rng() < 0.88,
        notes: rng() < 0.15 ? 'Felt strong today.' : '',
      }));
      out.push({
        id: seq('wks'),
        memberId: member.id,
        planId: plan ? plan.id : null,
        date: day,
        title: plan ? plan.name : 'Free session',
        entries,
        notes: rng() < 0.2 ? pick(rng, ['Good energy.', 'Short on time — kept it tight.', 'Increased weight on main lift.']) : '',
        createdAt: `${day}T19:00:00.000Z`,
      });
    }
  }
  return out;
}

// ---------- body metrics ----------
function makeBodyMetrics(rng: RNG, members: Member[], today: string): BodyMetric[] {
  const out: BodyMetric[] = [];
  const tracked = members.filter((m) => m.status !== 'expired').slice(0, 46);
  for (const m of tracked) {
    const points = randInt(rng, 4, 9);
    const baseWeight = m.gender === 'male' ? randInt(rng, 62, 98) : randInt(rng, 50, 82);
    const height = m.gender === 'male' ? randInt(rng, 165, 188) : randInt(rng, 152, 174);
    let weight = baseWeight;
    let fat = m.gender === 'male' ? randInt(rng, 16, 30) : randInt(rng, 22, 38);
    let muscle = Math.round(baseWeight * (m.gender === 'male' ? 0.46 : 0.40));
    for (let p = 0; p < points; p++) {
      const date = addDays(today, -(points - 1 - p) * 14 - randInt(rng, 0, 3));
      const trend = m.gender === 'male' ? -0.6 : -0.45;
      weight = Math.round((weight + trend + (rng() - 0.5) * 1.6) * 10) / 10;
      fat = Math.max(8, Math.round((fat - 0.5 + (rng() - 0.5) * 1.2) * 10) / 10);
      muscle = Math.round((muscle + 0.25 + (rng() - 0.5) * 0.5) * 10) / 10;
      const waistBase = m.gender === 'male' ? 88 : 76;
      out.push({
        id: seq('bmt'),
        memberId: m.id,
        date,
        weightKg: weight,
        heightCm: height,
        bodyFatPct: fat,
        muscleMassKg: muscle,
        chestCm: Math.round((m.gender === 'male' ? 100 : 88) + p * 0.4),
        waistCm: Math.round(waistBase - p * 0.7 + (rng() - 0.5)),
        hipsCm: Math.round((m.gender === 'male' ? 98 : 96) - p * 0.3),
        notes: p === points - 1 ? 'Progress review checkpoint.' : '',
      });
    }
  }
  return out;
}

// ---------- PT appointments ----------
function makePT(rng: RNG, trainers: Trainer[], members: Member[], today: string): PTAppointment[] {
  const out: PTAppointment[] = [];
  const activeMembers = members.filter((m) => m.status !== 'expired');
  const types: PTAppointment['sessionType'][] = ['one-on-one', 'assessment', 'small-group', 'rehab'];

  for (let d = -18; d <= 24; d++) {
    const date = addDays(today, d);
    const sessions = randInt(rng, 2, 5);
    for (let s = 0; s < sessions; s++) {
      const trainer = pick(rng, trainers);
      const member = pick(rng, activeMembers);
      const startHour = pick(rng, [7, 8, 9, 10, 11, 16, 17, 18, 19, 20]);
      const start = `${String(startHour).padStart(2, '0')}:${pick(rng, ['00', '30'])}`;
      const dur = pick(rng, [45, 60, 60, 60, 75]);
      const startMin = startHour * 60 + (start.endsWith('30') ? 30 : 0);
      const end = `${String(Math.floor((startMin + dur) / 60)).padStart(2, '0')}:${String((startMin + dur) % 60).padStart(2, '0')}`;

      // avoid duplicate overlap for same trainer (simple check)
      const conflict = out.some((a) => a.trainerId === trainer.id && a.date === date && a.start < end && start < a.end && a.status !== 'cancelled');
      if (conflict) continue;

      let status: PTAppointment['status'];
      if (d < -1) status = rng() < 0.85 ? 'completed' : rng() < 0.6 ? 'cancelled' : 'no-show';
      // F-A2-005: "has this appointment already happened?" compares against the
      // CURRENT HOUR in the gym's configured zone, not the browser/UTC hour.
      else if (d === 0) status = startHour <= businessHourOf(new Date().toISOString()) ? (rng() < 0.9 ? 'completed' : 'no-show') : 'scheduled';
      else status = 'scheduled';

      out.push({
        id: seq('pt'),
        memberId: member.id,
        trainerId: trainer.id,
        date,
        start,
        end,
        sessionType: pick(rng, types),
        status,
        notes: rng() < 0.25 ? pick(rng, ['Focus on squat depth.', 'Assessment — baseline recorded.', 'Rehab session: left shoulder.', 'Progressive overload on main lift.']) : '',
        recurrence: rng() < 0.25 ? 'weekly' : 'none',
        createdAt: addDays(today, -randInt(rng, 1, 30)),
      });
    }
  }
  return out;
}

// ---------- classes & bookings (full implementation) ----------
function buildClasses(rng: RNG, trainers: Trainer[], members: Member[], today: string): { sessions: ClassSession[]; bookings: ClassBooking[] } {
  const templates: ClassTemplate[] = [
    { name: 'Functional HIIT', category: 'HIIT', trainerIdx: 0, start: '07:00', durationMin: 45, capacity: 16, days: [1, 3, 5], description: 'High-intensity intervals using functional movements.' },
    { name: 'Weekend Yoga', category: 'Yoga', trainerIdx: 1, start: '08:00', durationMin: 75, capacity: 22, days: [0, 6], description: 'Flow-based yoga to start the weekend refreshed.' },
    { name: 'Strength Foundations', category: 'Strength', trainerIdx: 2, start: '18:00', durationMin: 60, capacity: 12, days: [1, 4], description: 'Learn the squat, bench, deadlift and press with coaching.' },
    { name: 'Cardio Blast', category: 'Cardio', trainerIdx: 3, start: '19:00', durationMin: 45, capacity: 20, days: [2, 4], description: 'Machine and calisthenics cardio circuit.' },
    { name: 'CrossFit WOD', category: 'CrossFit', trainerIdx: 4, start: '06:30', durationMin: 60, capacity: 14, days: [1, 2, 3, 4, 5], description: 'Workout of the day — scaled options for every level.' },
    { name: 'Pilates Core', category: 'Pilates', trainerIdx: 7, start: '11:00', durationMin: 50, capacity: 14, days: [2, 5], description: 'Mat Pilates focused on deep core control.' },
    { name: 'Morning Mobility', category: 'Other', trainerIdx: 5, start: '07:30', durationMin: 40, capacity: 18, days: [1, 3, 5], description: 'Joint mobility and movement prep for the day.' },
    { name: 'Boxing Basics', category: 'Other', trainerIdx: 6, start: '20:00', durationMin: 60, capacity: 12, days: [2, 4], description: 'Stance, footwork, combinations and bag work.' },
    { name: 'Power Hour', category: 'Strength', trainerIdx: 2, start: '17:00', durationMin: 60, capacity: 10, days: [3, 6], description: 'Barbell strength hour with tempo and accessory work.' },
    { name: 'Lunch Express', category: 'Functional Training', trainerIdx: 0, start: '13:00', durationMin: 30, capacity: 16, days: [1, 2, 3, 4, 5], description: '30-minute express session for lunch breaks.' },
    { name: 'Ladies Only Circuit', category: 'Other', trainerIdx: 5, start: '16:00', durationMin: 50, capacity: 16, days: [2, 4], description: 'Ladies-only strength and conditioning circuit.' },
    { name: 'Core Crusher', category: 'HIIT', trainerIdx: 4, start: '19:30', durationMin: 30, capacity: 18, days: [1, 3], description: 'Dedicated core finisher after your training.' },
    { name: 'Stretch & Recover', category: 'Yoga', trainerIdx: 1, start: '21:00', durationMin: 40, capacity: 20, days: [0, 3, 5], description: 'Guided stretching and recovery session.' },
    { name: 'Beginners Circuit', category: 'Functional Training', trainerIdx: 3, start: '10:00', durationMin: 45, capacity: 12, days: [1, 4], description: 'Coached circuit for members in their first 8 weeks.' },
  ];

  const sessions: ClassSession[] = [];
  const bookings: ClassBooking[] = [];
  const activeMembers = members.filter((m) => m.status !== 'expired');

  for (let d = -16; d <= 21; d++) {
    const date = addDays(today, d);
    const dow = parseISO(date).getDay();
    for (const t of templates) {
      if (!t.days.includes(dow)) continue;
      const trainer = trainers[t.trainerIdx];
      const id = `cls_${date.replace(/-/g, '')}_${t.name.replace(/[^a-zA-Z]/g, '').slice(0, 8)}`;
      const session: ClassSession = {
        id,
        name: t.name,
        category: t.category,
        trainerId: trainer.id,
        date,
        start: t.start,
        durationMin: t.durationMin,
        capacity: t.capacity,
        description: t.description,
        status: d < 0 ? 'completed' : 'scheduled',
        archived: false,
        createdAt: addDays(today, -20),
      };
      sessions.push(session);

      if (d <= 7) {
        // historic + near-term bookings
        const fillRatio = d < 0 ? 0.55 + rng() * 0.4 : 0.3 + rng() * 0.5;
        const target = Math.min(t.capacity, Math.round(t.capacity * fillRatio));
        const chosen = new Set<string>();
        let guard = 0;
        while (chosen.size < target && guard < target * 8) {
          guard++;
          const m = pick(rng, activeMembers);
          if (chosen.has(m.id)) continue;
          chosen.add(m.id);
          bookings.push({
            id: seq('bkg'),
            sessionId: id,
            memberId: m.id,
            status: d < 0 ? (rng() < 0.86 ? 'attended' : rng() < 0.6 ? 'no-show' : 'cancelled') : 'booked',
            bookedAt: addDays(today, -randInt(rng, 1, 10)),
          });
        }
      }
    }
  }
  return { sessions, bookings };
}

// ---------- payments & invoices ----------
/**
 * Non-membership collected income: PT sessions, registration fees, retail sales,
 * day passes and PT packages. These are real payment records (invoiceId null) so
 * every revenue figure anywhere in the app still derives from actual payments.
 */
function buildExtraIncome(
  rng: RNG,
  members: Member[],
  ptAppointments: PTAppointment[],
  today: string
): Payment[] {
  const out: Payment[] = [];
  const memberById = new Map(members.map((m) => [m.id, m]));
  const push = (memberId: string, amount: number, date: string, notes: string, reference: string, status: Payment['status'] = 'paid') => {
    if (date > today || date < '2023-01-01') return;
    out.push({
      id: seq('pay'),
      memberId,
      subscriptionId: null,
      invoiceId: null,
      amount,
      date,
      method: pick(rng, ['cash', 'cash', 'card', 'jazzcash', 'easypaisa'] as const),
      reference,
      status,
      notes,
      recordedBy: pick(rng, ['Kashif Mehmood', 'Sara Ahmed', 'Talha Imtiaz']),
      createdAt: `${date}T11:00:00.000Z`,
      audit: [],
    });
  };

  // 1) Personal-training sessions collected at the desk (some run on package credits)
  for (const a of ptAppointments) {
    if (a.status !== 'completed') continue;
    if (rng() < 0.4) continue;
    const m = memberById.get(a.memberId);
    if (!m) continue;
    const date = a.date < m.joinedAt ? m.joinedAt : a.date;
    push(a.memberId, Math.round(randInt(rng, 2500, 7000) / 100) * 100, date,
      'Personal training session — collected at desk', `PTX-${randInt(rng, 10000, 99999)}`);
  }

  // 2) One-time registration & onboarding fee when the member joined
  for (const m of members) {
    if (rng() < 0.25) continue; // promo/waived joins
    push(m.id, randInt(rng, 1000, 2500), m.joinedAt,
      'Registration & onboarding fee', `REG-${randInt(rng, 1000, 9999)}`);
  }

  // 3) Monthly counter income: retail, day passes and occasional PT packages
  for (let m = 6; m >= 0; m--) {
    const monthStart = startOfMonthISO(addMonths(today, -m));
    const retailCount = randInt(rng, 2, 5);
    for (let i = 0; i < retailCount; i++) {
      const date = addDays(monthStart, randInt(rng, 1, 26));
      const mem = pick(rng, members);
      push(mem.id, Math.round(randInt(rng, 1500, 8000) / 100) * 100, date,
        'Supplements & merchandise sale', `RTL-${randInt(rng, 1000, 9999)}`,
        rng() < 0.1 ? 'pending' : 'paid');
    }
    const passCount = randInt(rng, 2, 5);
    for (let i = 0; i < passCount; i++) {
      const date = addDays(monthStart, randInt(rng, 1, 26));
      const mem = pick(rng, members);
      push(mem.id, randInt(rng, 500, 1200), date,
        'Day pass drop-in', `PASS-${randInt(rng, 100, 999)}`);
    }
    if (rng() < 0.65) {
      const date = addDays(monthStart, randInt(rng, 1, 22));
      const mem = pick(rng, members);
      push(mem.id, Math.round(randInt(rng, 12000, 35000) / 500) * 500, date,
        'Personal training package purchase', `PTPK-${randInt(rng, 1000, 9999)}`);
    }
  }
  return out;
}

function buildPayments(
  rng: RNG,
  members: Member[],
  subs: Subscription[],
  plans: MembershipPlan[],
  today: string
): { payments: Payment[]; invoices: Invoice[] } {
  const payments: Payment[] = [];
  const invoices: Invoice[] = [];
  const planById = new Map(plans.map((p) => [p.id, p]));
  let invCounter = 1000;

  const makeInvoice = (member: Member, sub: Subscription, plan: MembershipPlan, issuedAt: string, discount = 0): Invoice => {
    invCounter += 1;
    const total = Math.max(0, plan.price - discount);
    const inv: Invoice = {
      id: seq('inv'),
      invoiceNumber: `TW-INV-${invCounter}`,
      memberId: member.id,
      subscriptionId: sub.id,
      items: [
        { label: `${plan.name} membership (${plan.durationDays} days)`, amount: plan.price },
        ...(discount ? [{ label: 'Discount', amount: -discount }] : []),
      ],
      subtotal: plan.price,
      discount,
      total,
      amountPaid: 0,
      status: 'issued',
      issuedAt,
      dueAt: addDays(issuedAt, 7),
      notes: '',
    };
    invoices.push(inv);
    return inv;
  };

  const recordPayment = (member: Member, sub: Subscription, inv: Invoice, amount: number, date: string, status: Payment['status']) => {
    const method = pick(rng, ['cash', 'cash', 'cash', 'card', 'bank_transfer', 'jazzcash', 'easypaisa'] as const);
    const p: Payment = {
      id: seq('pay'),
      memberId: member.id,
      subscriptionId: sub.id,
      invoiceId: inv.id,
      amount,
      date,
      method,
      reference: method === 'cash' ? `CASH-${randInt(rng, 1000, 9999)}` : `${method.toUpperCase().slice(0, 4)}-${randInt(rng, 100000, 999999)}`,
      status,
      notes: '',
      recordedBy: pick(rng, ['Kashif Mehmood', 'Sara Ahmed', 'Talha Imtiaz']),
      createdAt: `${date}T10:00:00.000Z`,
      audit: [],
    };
    payments.push(p);
    if (status === 'paid') {
      inv.amountPaid = amount;
      inv.status = amount >= inv.total ? 'paid' : 'partial';
    } else if (status === 'partial') {
      inv.amountPaid = amount;
      inv.status = 'partial';
    } else {
      inv.status = inv.dueAt < today ? 'issued' : 'issued';
    }
    return p;
  };

  for (const m of members) {
    const memberSubs = subs.filter((s) => s.memberId === m.id);
    for (const sub of memberSubs) {
      const plan = planById.get(sub.planId)!;
      const inv = makeInvoice(m, sub, plan, sub.startDate, rng() < 0.15 ? Math.round(plan.price * 0.1) : 0);
      const current = sub.id === m.currentSubscriptionId;
      const roll = rng();

      if (sub.status === 'expired') {
        // most expired past memberships were paid; a few lapsed unpaid
        if (roll < 0.9) recordPayment(m, sub, inv, inv.total, addDays(sub.startDate, randInt(rng, 0, 5)), 'paid');
        else {
          inv.dueAt = addDays(sub.startDate, 7);
        }
      } else if (current && m.status === 'expired') {
        // current membership lapsed without full payment
        if (roll < 0.45) recordPayment(m, sub, inv, inv.total, sub.startDate, 'paid');
        else if (roll < 0.7) recordPayment(m, sub, inv, Math.round(inv.total * 0.5), sub.startDate, 'partial');
        // else remains unpaid → outstanding
      } else {
        // active / frozen — usually fully paid, some with outstanding balance
        if (roll < 0.86) {
          recordPayment(m, sub, inv, inv.total, addDays(sub.startDate, randInt(rng, 0, 4)), 'paid');
        } else if (roll < 0.95) {
          const part = Math.round(inv.total * pick(rng, [0.4, 0.5, 0.6]) / 100) * 100;
          recordPayment(m, sub, inv, part, addDays(sub.startDate, randInt(rng, 0, 6)), 'partial');
        } else {
          // pending — invoice issued, nothing collected yet
          inv.dueAt = addDays(sub.startDate, 7);
        }
      }
    }
  }

  // a few standalone pending invoices for extra realism (overdue receivables)
  const lapsed = members.filter((m) => m.status === 'expired').slice(0, 6);
  for (const m of lapsed) {
    const sub = subs.find((s) => s.id === m.currentSubscriptionId);
    if (!sub) continue;
    if (invoices.some((i) => i.subscriptionId === sub.id && i.amountPaid < i.total)) continue;
    const plan = planById.get(sub.planId)!;
    const inv = makeInvoice(m, sub, plan, addDays(sub.startDate, 5));
    inv.dueAt = addDays(sub.startDate, 12);
  }

  return { payments, invoices };
}

// ---------- notifications & activity ----------
function makeNotifications(today: string): AppNotification[] {
  const now = Date.now();
  const mk = (i: number, type: AppNotification['type'], title: string, message: string, read: boolean, route?: string): AppNotification => ({
    id: `ntf_seed_${i}`,
    type,
    title,
    message,
    createdAt: new Date(now - i * 3600000 * randSeed(i)).toISOString(),
    read,
    route,
  });
  return [
    mk(1, 'system', 'Welcome to TW Fitness Management', 'Demo data loaded. Explore every module — you can reset it anytime from Settings.', false, '/overview'),
    mk(2, 'payment', 'Payment recorded', 'Cash payment received from Ahmed Raza — Monthly membership.', true, '/payments'),
    mk(3, 'maintenance', 'Maintenance due', 'Treadmill Sprint 2 (AST-003) is due for servicing.', false, '/equipment'),
    mk(4, 'expiry', 'Membership expiring soon', 'Several memberships expire within the next 7 days — review the renewals list.', false, '/members?filter=expiring'),
    mk(5, 'new-member', 'New member registered', 'A new member joined via the front desk this week.', true, '/members'),
  ];
}
function randSeed(i: number): number {
  return 1 + (i % 5);
}

function makeActivity(today: string): ActivityEvent[] {
  return [
    { id: seq('act'), at: `${addDays(today, -0)}T09:12:00.000Z`, actor: 'Kashif Mehmood', action: 'Checked in member', target: 'Front desk station', route: '/attendance' },
    { id: seq('act'), at: `${addDays(today, -1)}T18:40:00.000Z`, actor: 'Sara Ahmed', action: 'Recorded payment', target: 'Annual membership renewal', route: '/payments' },
    { id: seq('act'), at: `${addDays(today, -2)}T11:05:00.000Z`, actor: 'Talha Imtiaz', action: 'Updated expense', target: 'Monthly salaries', route: '/expenses' },
    { id: seq('act'), at: `${addDays(today, -3)}T16:22:00.000Z`, actor: 'Bilal Ahmed', action: 'Logged workout', target: 'Member training session', route: '/workouts' },
  ];
}

// ---------- master builder ----------
export function buildSeedDatabase(seedNumber = SEED): DB {
  seqCounter = 0;
  const rng = mulberry32(seedNumber);

  const settings = makeSettings();
  // F-A2-005: seed dates must be computed under the seed's OWN configured zone —
  // apply it before the first todayISO() call so the demo dataset is internally
  // consistent (single date authority, no browser-local/UTC mixture).
  setBusinessTimeZone(settings.timeZone);
  const today = todayISO();
  const plans = makePlans();
  const exercises = makeExercises();
  const trainers = makeTrainers(rng);
  const staff = makeStaff(rng, trainers);
  const { members, subscriptions } = makeMembersAndSubs(rng, plans, trainers, today);
  const attendance = makeAttendance(rng, members, subscriptions, plans, today);
  const { sessions, bookings } = buildClasses(rng, trainers, members, today);
  const { payments, invoices } = buildPayments(rng, members, subscriptions, plans, today);
  const expenses = makeExpenses(rng, today);
  const { equipment, maintenance } = makeEquipment(rng, today);
  const workoutPlans = makeWorkoutPlans(rng, exercises, members);
  const workoutSessions = makeWorkoutSessions(rng, members, workoutPlans, today);
  const bodyMetrics = makeBodyMetrics(rng, members, today);
  const ptAppointments = makePT(rng, trainers, members, today);
  const extraIncome = buildExtraIncome(rng, members, ptAppointments, today);
  const notifications = makeNotifications(today);
  const activity = makeActivity(today);

  const db: DB = {
    version: 1,
    seededAt: new Date().toISOString(),
    seed: seedNumber,
    settings,
    plans,
    members,
    subscriptions,
    trainers,
    staff,
    attendance,
    classSessions: sessions,
    bookings,
    exercises,
    workoutPlans,
    workoutSessions,
    bodyMetrics,
    ptAppointments,
    payments: [...payments, ...extraIncome],
    invoices,
    expenses,
    equipment,
    maintenance,
    notifications,
    activity,
  };

  // sync denormalised member status from access state
  db.members = db.members.map((m) => {
    const st = memberAccessState(m, db.subscriptions, today, settings.notifyExpiryDays);
    const status: Member['status'] = st.state === 'frozen' ? 'frozen' : st.state === 'expired' || st.state === 'none' ? 'expired' : 'active';
    return { ...m, status };
  });

  return db;
}

export const DEFAULT_SEED = SEED;
