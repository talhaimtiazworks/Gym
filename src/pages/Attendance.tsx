// MODULE 4 — Attendance: check-in station, QR workflow & analytics
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Search, LogIn, LogOut, CheckCircle2, XCircle, QrCode, Camera, Keyboard, Users,
  Clock, CalendarDays, TrendingUp, Download, ScanLine, Timer,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useStore } from '../store/store';
import {
  PageHeader, Card, CardHeader, Button, Badge, Avatar, Tabs, Input, EmptyState,
  Section, IconButton, Spinner,
} from '../components/ui';
import { AreaChartView, BarChartView } from '../components/charts';
import { canCheckIn, memberAccessState, visitDurationMin } from '../lib/business';
import { createFlashTimer } from '../lib/flashTimer';
import { addDays, businessDateOf, businessHourOf, cn, endOfMonthISO, formatDate, formatDuration, formatTime12, lastNMonths, minutesFromHHMM, monthLabel, parseISO, startOfMonthISO, todayISO, uid } from '../lib/utils';
import type { Member } from '../data/types';

type Flash = { ok: boolean; title: string; message: string } | null;

export default function AttendancePage() {
  const { db, mutate, toast, confirm } = useStore();
  const [params, setParams] = useSearchParams();
  const today = todayISO();
  const [mode, setMode] = useState<'station' | 'analytics'>('station');
  const [q, setQ] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [flash, setFlash] = useState<Flash>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [manualId, setManualId] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanMsg, setScanMsg] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // deep-link: ?member=<id>
  useEffect(() => {
    const m = params.get('member');
    if (m) { setSelectedId(m); params.delete('member'); setParams(params, { replace: true }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const openVisits = useMemo(
    () => db.attendance.filter((a) => !a.checkOutAt).map((a) => ({ rec: a, m: db.members.find((x) => x.id === a.memberId) })).filter((x) => x.m),
    [db.attendance, db.members]
  );

  const todaysVisits = useMemo(
    () => db.attendance.filter((a) => businessDateOf(a.checkInAt) === today)
      .sort((a, b) => (a.checkInAt < b.checkInAt ? 1 : -1))
      .map((a) => ({ rec: a, m: db.members.find((x) => x.id === a.memberId) }))
      .filter((x) => x.m),
    [db.attendance, db.members, today]
  );

  const results = useMemo(() => {
    const query = q.trim().toLowerCase().replace(/\s/g, '');
    if (!query) return [];
    return db.members.filter((m) =>
      `${m.firstName}${m.lastName}`.toLowerCase().includes(query.replace(/\s/g, '')) ||
      m.memberId.toLowerCase().includes(query) ||
      m.phone.replace(/\s/g, '').includes(query) ||
      `${m.firstName} ${m.lastName}`.toLowerCase().includes(q.trim().toLowerCase())
    ).slice(0, 6);
  }, [db.members, q]);

  const selected = db.members.find((m) => m.id === selectedId) || null;
  const selectedSub = selected ? db.subscriptions.find((s) => s.id === selected.currentSubscriptionId) : null;
  const selectedState = selected ? memberAccessState(selected, db.subscriptions, today, db.settings.notifyExpiryDays) : null;
  const selectedVisit = selected ? db.attendance.find((a) => a.memberId === selected.id && !a.checkOutAt) : null;
  const check = selected ? canCheckIn(selected, db.subscriptions, db.attendance, today, { allowFrozen: db.settings.allowFrozenCheckIn }) : null;

  // QR generation for the selected member
  useEffect(() => {
    let alive = true;
    if (selected) {
      QRCode.toDataURL(`TWFM:${selected.memberId}`, { width: 300, margin: 1, color: { dark: '#0F1D15', light: '#FFFFFF' } })
        .then((url) => { if (alive) setQrDataUrl(url); })
        .catch(() => { if (alive) setQrDataUrl(''); });
    } else setQrDataUrl('');
    return () => { alive = false; };
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  // FC5 / F-A3-004 — single auto-clear timer for the visit-flash: every new
  // message cancels the previous pending timeout, and the owning component
  // disposes the timer on unmount so no stale callback can fire later.
  const flashTimerRef = useRef<ReturnType<typeof createFlashTimer> | null>(null);
  useEffect(() => () => {
    flashTimerRef.current?.dispose();
    flashTimerRef.current = null;
  }, []);

  const showFlash = (ok: boolean, title: string, message: string) => {
    setFlash({ ok, title, message });
    if (flashTimerRef.current === null) flashTimerRef.current = createFlashTimer(() => setFlash(null));
    flashTimerRef.current.schedule();
  };

  const doCheckIn = (member: Member, method: 'qr' | 'manual' | 'search') => {
    const res = canCheckIn(member, db.subscriptions, db.attendance, today, { allowFrozen: db.settings.allowFrozenCheckIn });
    if (!res.ok) {
      showFlash(false, 'Check-in rejected', res.reason);
      return;
    }
    const time = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const okIn = mutate((d) => {
      d.attendance.unshift({
        id: uid('att'), memberId: member.id, checkInAt: new Date().toISOString(),
        checkOutAt: null, durationMin: null, method,
      });
    }, { action: 'Checked in member', target: `${member.firstName} ${member.lastName}`, route: '/attendance' });
    // F-A2-006: never celebrate a check-in the store failed to persist.
    if (!okIn) return;
    showFlash(true, 'Welcome aboard!', `${member.firstName} ${member.lastName} · checked in at ${time} (${method})`);
    setQ('');
  };

  const doCheckOut = (memberId: string) => {
    const rec = db.attendance.find((a) => a.memberId === memberId && !a.checkOutAt);
    if (!rec) { toast('warning', 'No open visit'); return; }
    const now = new Date().toISOString();
    const mins = visitDurationMin(rec.checkInAt, now);
    const m = db.members.find((x) => x.id === memberId);
    const okOut = mutate((d) => {
      const r = d.attendance.find((x) => x.id === rec.id);
      if (r) { r.checkOutAt = now; r.durationMin = mins; }
    }, { action: 'Checked out member', target: `${m?.firstName} ${m?.lastName} · ${formatDuration(mins)}`, route: '/attendance' });
    // F-A2-006: failed write → no success flash (store raised the error toast).
    if (!okOut) return;
    showFlash(true, 'Checked out', `${m?.firstName} ${m?.lastName} · visit length ${formatDuration(mins)}`);
  };

  const handleManualId = () => {
    const value = manualId.trim().toUpperCase();
    if (!value) return;
    const member = db.members.find((m) => m.memberId.toUpperCase() === value || m.phone.replace(/\s/g, '') === value.replace(/\s/g, ''));
    if (!member) {
      showFlash(false, 'Unknown member', `No member matches “${manualId}”. Check the member ID and try again.`);
      setManualId('');
      return;
    }
    setSelectedId(member.id);
    doCheckIn(member, 'manual');
    setManualId('');
  };

  // camera scanning (BarcodeDetector where supported)
  const startScan = async () => {
    setScanMsg('');
    if (!('BarcodeDetector' in window)) {
      setScanMsg('Camera QR detection is not supported in this browser — use the manual member ID entry below instead.');
      return;
    }
    try {
      setScanning(true);
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const detector = new (window as any).BarcodeDetector({ formats: ['qr_code'] });
      const tick = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length) {
            const raw = String(codes[0].rawValue || '');
            stopScan();
            if (raw.startsWith('TWFM:')) {
              const mid = raw.slice(5);
              const member = db.members.find((m) => m.memberId === mid);
              if (member) { setSelectedId(member.id); doCheckIn(member, 'qr'); }
              else showFlash(false, 'Unknown QR', `No member with ID ${mid}.`);
            } else {
              showFlash(false, 'Invalid QR', 'This QR code is not a TW Fitness member code.');
            }
            return;
          }
        } catch { /* keep trying */ }
        window.setTimeout(tick, 350);
      };
      tick();
    } catch {
      setScanning(false);
      setScanMsg('Camera permission denied — use the manual member ID entry below.');
    }
  };

  const stopScan = () => {
    if (streamRef.current) { streamRef.current.getTracks().forEach((t) => t.stop()); streamRef.current = null; }
    setScanning(false);
  };
  useEffect(() => () => stopScan(), []);

  // ---------- analytics ----------
  const last14 = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const dailyData = last14.map((d) => ({ day: d.slice(5), visits: db.attendance.filter((a) => businessDateOf(a.checkInAt) === d).length }));

  const hourly = useMemo(() => {
    const b = new Array(24).fill(0);
    for (let d = 29; d >= 0; d--) {
      const day = addDays(today, -d);
      db.attendance.filter((a) => businessDateOf(a.checkInAt) === day).forEach((a) => b[businessHourOf(a.checkInAt)]++);
    }
    return b;
  }, [db.attendance, today]);

  const dowData = useMemo(() => {
    const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const counts = new Array(7).fill(0);
    for (let d = 27; d >= 0; d--) {
      const day = addDays(today, -d);
      counts[parseISO(day).getDay()] += db.attendance.filter((a) => businessDateOf(a.checkInAt) === day).length;
    }
    return labels.map((l, i) => ({ day: l, visits: counts[i] }));
  }, [db.attendance, today]);

  const monthData = useMemo(() => {
    return lastNMonths(6, today).map((mk) => {
      const s = `${mk}-01`;
      const e = endOfMonthISO(s);
      return {
        month: monthLabel(mk),
        visits: db.attendance.filter((a) => businessDateOf(a.checkInAt) >= s && businessDateOf(a.checkInAt) <= e).length,
      };
    });
  }, [db.attendance, today]);

  const freqData = useMemo(() => {
    const counts = new Map<string, number>();
    for (let d = 29; d >= 0; d--) {
      const day = addDays(today, -d);
      db.attendance.filter((a) => businessDateOf(a.checkInAt) === day).forEach((a) => counts.set(a.memberId, (counts.get(a.memberId) || 0) + 1));
    }
    return Array.from(counts.entries())
      .map(([mid, n]) => ({ m: db.members.find((x) => x.id === mid), n }))
      .filter((x) => x.m)
      .sort((a, b) => b.n - a.n)
      .slice(0, 8);
  }, [db.attendance, db.members, today]);

  // Rolling windows are [today-N, today] inclusive — never count future-dated
  // records (F-A2-005: business-date bucketing made tomorrow-dated instants possible).
  const visits30 = db.attendance.filter((a) => {
    const d = businessDateOf(a.checkInAt);
    return d >= addDays(today, -29) && d <= today;
  }).length;
  const visits7 = db.attendance.filter((a) => {
    const d = businessDateOf(a.checkInAt);
    return d >= addDays(today, -6) && d <= today;
  }).length;
  const durations = db.attendance.filter((a) => a.durationMin).map((a) => a.durationMin!);
  const avgDur = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;
  const peakIdx = hourly.indexOf(Math.max(...hourly));

  const stateBadge = selectedState
    ? selectedState.state === 'active' ? <Badge variant="green" dot>Active</Badge>
      : selectedState.state === 'expiring' ? <Badge variant="warn" dot>Expiring in {selectedState.daysLeft}d</Badge>
      : selectedState.state === 'frozen' ? <Badge variant="info" dot>Frozen</Badge>
      : <Badge variant="danger" dot>Expired</Badge>
    : null;

  return (
    <>
      <PageHeader
        title="Attendance & Check-in"
        desc="Front-desk check-in station with QR support — expired or frozen memberships are blocked automatically."
        actions={
          <Tabs
            tabs={[{ id: 'station', label: 'Check-in Station' }, { id: 'analytics', label: 'Analytics' }]}
            active={mode}
            onChange={(m) => setMode(m as any)}
          />
        }
      />

      {mode === 'station' && (
        <div className="station page-enter">
          {/* left: search & member */}
          <div className="flex-col gap-16">
            <Card>
              <div className="card-pad" style={{ paddingBottom: 8 }}>
                <div className="station-search">
                  <Search />
                  <Input
                    value={q}
                    onChange={(e) => { setQ(e.target.value); setFlash(null); }}
                    placeholder="Search by name, phone or member ID…"
                    aria-label="Search members by name, phone or member ID"
                    autoFocus
                  />
                </div>
              </div>

              {q && (
                <div className="card-body" style={{ paddingTop: 6 }}>
                  {results.length === 0 && (
                    <EmptyState title="No member found" message="Try the member ID (e.g. TW-0101) or a phone number." />
                  )}
                  <div className="flex-col gap-8">
                    {results.map((m, i) => {
                      const st = memberAccessState(m, db.subscriptions, today, db.settings.notifyExpiryDays);
                      return (
                        <div
                          key={m.id}
                          className={cn('member-result', selectedId === m.id && 'selected')}
                          style={{ animationDelay: `${i * 40}ms` }}
                          onClick={() => { setSelectedId(m.id); setQ(''); }}
                        >
                          <Avatar name={`${m.firstName} ${m.lastName}`} color={m.avatarColor} />
                          <div className="grow">
                            <div className="li-title">{m.firstName} {m.lastName}</div>
                            <div className="li-sub">{m.memberId} · {m.phone}</div>
                          </div>
                          {st.state === 'active' || st.state === 'expiring'
                            ? <Badge variant="green">OK</Badge>
                            : <Badge variant={st.state === 'frozen' ? 'info' : 'danger'}>{st.state}</Badge>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* selected member card */}
              {selected && selectedState && (
                <div className="card-pad" style={{ borderTop: '1px solid var(--border)' }}>
                  <div className="flex gap-12 wrap">
                    <Avatar name={`${selected.firstName} ${selected.lastName}`} color={selected.avatarColor} size="lg" ring />
                    <div className="grow" style={{ minWidth: 180 }}>
                      <div className="flex gap-8 wrap" style={{ alignItems: 'center' }}>
                        <span className="semibold" style={{ fontSize: 16 }}>{selected.firstName} {selected.lastName}</span>
                        {stateBadge}
                      </div>
                      <div className="text-sm text-muted">
                        {selectedSub ? `${db.plans.find((p) => p.id === selectedSub.planId)?.name} · expires ${formatDate(selectedSub.endDate)}` : 'No membership'}
                        {selectedVisit && ' · currently in gym'}
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-10 mt-16 wrap">
                    {selectedVisit ? (
                      <Button variant="secondary" icon={<LogOut size={16} />} block onClick={() => doCheckOut(selected.id)}>
                        Check Out · {formatDuration(visitDurationMin(selectedVisit.checkInAt, new Date().toISOString()))} in gym
                      </Button>
                    ) : (
                      <Button
                        icon={<LogIn size={16} />} block
                        disabled={!check?.ok}
                        onClick={() => doCheckIn(selected, 'search')}
                      >
                        Check In
                      </Button>
                    )}
                  </div>
                  {check && !check.ok && (
                    <div className="alert alert-danger mt-12"><XCircle /><span>{check.reason}</span></div>
                  )}
                </div>
              )}

              {/* FC5 / F-A3-005 — the flash renders for EVERY station flow,
                  including unknown manual member IDs on a fresh station where no
                  member card is selected. role=status + aria-live for SR users. */}
              {flash && (
                <div className="card-pad">
                  <div className={`visit-flash ${flash.ok ? 'ok' : 'fail'}`} role="status" aria-live="polite">
                    {flash.ok ? <CheckCircle2 /> : <XCircle />}
                    <h3>{flash.title}</h3>
                    <p>{flash.message}</p>
                  </div>
                </div>
              )}
            </Card>

            {/* QR panel */}
            <Card>
              <CardHeader
                title={<span className="flex gap-8" style={{ alignItems: 'center' }}><QrCode size={16} /> QR check-in</span>}
                sub="Every member has a unique QR code encoded with their member ID"
                action={
                  selected && qrDataUrl ? (
                    <a href={qrDataUrl} download={`tw-qr-${selected.memberId}.png`} className="btn btn-secondary btn-sm">
                      <Download size={13} /> Download
                    </a>
                  ) : undefined
                }
              />
              <div className="card-body">
                <div className="grid grid-2" style={{ gap: 14 }}>
                  <div className="qr-panel">
                    <div className="text-sm semibold">Member QR</div>
                    {selected && qrDataUrl ? (
                      <>
                        <img className="qr-code" src={qrDataUrl} alt={`QR code for ${selected.memberId}`} />
                        <div className="text-sm text-muted mono">{selected.memberId}</div>
                      </>
                    ) : (
                      <div className="text-sm text-muted mt-12" style={{ padding: '18px 6px' }}>
                        Select a member to display their unique QR code.
                      </div>
                    )}
                  </div>

                  <div className="flex-col gap-10">
                    <div className="qr-panel" style={{ padding: 14 }}>
                      <div className="text-sm semibold flex gap-6" style={{ justifyContent: 'center', alignItems: 'center' }}>
                        <Camera size={15} /> Scan QR
                      </div>
                      {!scanning ? (
                        <Button variant="secondary" block className="mt-8" onClick={startScan}>Start camera scan</Button>
                      ) : (
                        <>
                          <video ref={videoRef} style={{ width: '100%', borderRadius: 8, marginTop: 8, background: '#000', maxHeight: 150 }} muted playsInline />
                          <Button variant="ghost" block className="mt-8" onClick={stopScan}>Stop scanning</Button>
                        </>
                      )}
                      {scanMsg && <div className="text-xs text-muted mt-8">{scanMsg}</div>}
                      <div className="text-xs text-muted mt-8">
                        Camera unavailable? Use manual entry — it validates against live member data.
                      </div>
                    </div>

                    <div className="qr-panel" style={{ padding: 14 }}>
                      <div className="text-sm semibold flex gap-6" style={{ justifyContent: 'center', alignItems: 'center' }}>
                        <Keyboard size={15} /> Manual member ID
                      </div>
                      <div className="flex gap-8 mt-8">
                        <Input value={manualId} onChange={(e) => setManualId(e.target.value)} placeholder="TW-0101" aria-label="Member ID for manual check-in" onKeyDown={(e) => e.key === 'Enter' && handleManualId()} />
                        <Button onClick={handleManualId}>Check in</Button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          </div>

          {/* right: live board */}
          <div className="flex-col gap-16">
            <div className="grid grid-2" style={{ gap: 12 }}>
              <Card className="kpi">
                <div className="kpi-label">Today's check-ins</div>
                <div className="kpi-value">{todaysVisits.length}</div>
                <div className="kpi-foot"><Clock size={13} /> {new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</div>
              </Card>
              <Card className="kpi">
                <div className="kpi-label">In the gym now</div>
                <div className="kpi-value" style={{ color: 'var(--green-600)' }}>{openVisits.length}</div>
                <div className="kpi-foot"><Users size={13} /> open visits</div>
              </Card>
            </div>

            <Card flush>
              <CardHeader title="In the gym now" sub="Check members out to calculate visit duration" />
              <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
                {openVisits.length === 0 && <EmptyState icon={<Users />} title="Gym is empty" message="Checked-in members appear here live." />}
                {openVisits.map(({ rec, m }) => (
                  <div key={rec.id} className="list-item">
                    <Avatar name={`${m!.firstName} ${m!.lastName}`} color={m!.avatarColor} size="sm" />
                    <div className="grow">
                      <div className="li-title">{m!.firstName} {m!.lastName}</div>
                      <div className="li-sub">since {new Date(rec.checkInAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</div>
                    </div>
                    <span className="badge badge-green pulse-dot">{formatDuration(visitDurationMin(rec.checkInAt, new Date().toISOString()))}</span>
                    <Button size="sm" variant="secondary" icon={<LogOut size={13} />} onClick={() => doCheckOut(m!.id)}>Out</Button>
                  </div>
                ))}
              </div>
            </Card>

            <Card flush>
              <CardHeader title="Recent check-ins" sub="Today, newest first" />
              <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6, maxHeight: 380, overflowY: 'auto' }}>
                {todaysVisits.length === 0 && <EmptyState title="No check-ins yet today" />}
                {todaysVisits.slice(0, 20).map(({ rec, m }) => (
                  <div key={rec.id} className="list-item">
                    <Avatar name={`${m!.firstName} ${m!.lastName}`} color={m!.avatarColor} size="sm" />
                    <div className="grow">
                      <div className="li-title">{m!.firstName} {m!.lastName}</div>
                      <div className="li-sub">{new Date(rec.checkInAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })} · {rec.method}</div>
                    </div>
                    {rec.checkOutAt
                      ? <Badge variant="outline">{formatDuration(rec.durationMin || 0)}</Badge>
                      : <Badge variant="green" dot>In gym</Badge>}
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}

      {mode === 'analytics' && (
        <div className="page-enter flex-col gap-16">
          <div className="grid grid-kpi stagger">
            <Card className="kpi">
              <div className="kpi-top"><span className="kpi-label">Today</span><span className="kpi-icon"><ScanLine size={17} /></span></div>
              <div className="kpi-value">{todaysVisits.length}</div>
              <div className="kpi-foot">check-ins recorded</div>
            </Card>
            <Card className="kpi">
              <div className="kpi-top"><span className="kpi-label">Last 7 days</span><span className="kpi-icon info"><CalendarDays size={17} /></span></div>
              <div className="kpi-value">{visits7}</div>
              <div className="kpi-foot">{Math.round(visits7 / 7)} per day average</div>
            </Card>
            <Card className="kpi">
              <div className="kpi-top"><span className="kpi-label">Last 30 days</span><span className="kpi-icon violet"><TrendingUp size={17} /></span></div>
              <div className="kpi-value">{visits30}</div>
              <div className="kpi-foot">total visits</div>
            </Card>
            <Card className="kpi">
              <div className="kpi-top"><span className="kpi-label">Average visit</span><span className="kpi-icon warn"><Timer size={17} /></span></div>
              <div className="kpi-value">{formatDuration(avgDur)}</div>
              <div className="kpi-foot">peak hour {String(peakIdx).padStart(2, '0')}:00</div>
            </Card>
          </div>

          <div className="grid grid-2">
            <Card className="chart-card">
              <CardHeader title="Daily attendance" sub="Last 14 days" />
              <div className="card-body" style={{ height: 260 }}>
                <AreaChartView data={dailyData} xKey="day" series={[{ key: 'visits', name: 'Visits', color: '#22A447' }]} height={215} />
              </div>
            </Card>
            <Card className="chart-card">
              <CardHeader title="Monthly attendance" sub="Last 6 months" />
              <div className="card-body" style={{ height: 260 }}>
                <BarChartView data={monthData} xKey="month" series={[{ key: 'visits', name: 'Visits', color: '#1D6FA5' }]} height={215} />
              </div>
            </Card>
          </div>

          <div className="grid grid-2">
            <Section title="Peak attendance hours" sub="Check-ins by hour, last 30 days">
              <div className="hourly-bars">
                {hourly.map((count, h) => (
                  <div key={h} className="hour-bar" style={{ height: `${Math.max(4, (count / Math.max(...hourly, 1)) * 100)}%`, animationDelay: `${h * 20}ms` }}>
                    <span className="tip-pop">{h}:00 · {count}</span>
                  </div>
                ))}
              </div>
              <div className="hourly-labels"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>23:00</span></div>
              <div className="text-sm text-muted mt-12">
                Busiest window: <strong style={{ color: 'var(--green-600)' }}>{String(peakIdx).padStart(2, '0')}:00–{String((peakIdx + 2) % 24).padStart(2, '0')}:00</strong> — staff the floor accordingly.
              </div>
            </Section>

            <Card className="chart-card">
              <CardHeader title="Attendance by day of week" sub="Last 4 weeks" />
              <div className="card-body" style={{ height: 250 }}>
                <BarChartView data={dowData} xKey="day" series={[{ key: 'visits', name: 'Visits', color: '#6B4FBB' }]} height={205} />
              </div>
            </Card>
          </div>

          <Card flush>
            <CardHeader title="Most frequent visitors" sub="Last 30 days" />
            <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
              <table className="table">
                <thead><tr><th>Member</th><th>Visits</th><th>This month</th><th>Status</th></tr></thead>
                <tbody>
                  {freqData.map(({ m, n }) => {
                    const st = memberAccessState(m!, db.subscriptions, today, db.settings.notifyExpiryDays);
                    return (
                      <tr key={m!.id}>
                        <td>
                          <div className="flex gap-10">
                            <Avatar name={`${m!.firstName} ${m!.lastName}`} color={m!.avatarColor} size="sm" />
                            <div>
                              <div className="cell-main">{m!.firstName} {m!.lastName}</div>
                              <div className="cell-sub">{m!.memberId}</div>
                            </div>
                          </div>
                        </td>
                        <td className="cell-main">{n}</td>
                        <td>{db.attendance.filter((a) => a.memberId === m!.id && businessDateOf(a.checkInAt).slice(0, 7) === today.slice(0, 7)).length}</td>
                        <td>
                          <Badge variant={st.state === 'active' || st.state === 'expiring' ? 'green' : st.state === 'frozen' ? 'info' : 'danger'}>
                            {st.state}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                  {freqData.length === 0 && <tr><td colSpan={4}><EmptyState title="No attendance data yet" /></td></tr>}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
