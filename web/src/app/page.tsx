'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  X,
} from 'lucide-react';
import { BookingModal } from '@/components/BookingModal';
import { ClinicShell } from '@/components/ClinicShell';
import {
  apiFetch,
  ApiError,
  Appointment,
  AppointmentStatus,
  AuthUser,
  Dentist,
  Treatment,
} from '@/lib/api';
import {
  addDays,
  formatDateShort,
  formatDhakaTime,
  getDhakaTodayStr,
  getWeekday,
  hhmmToMinutes,
  isoToDhakaMinutes,
} from '@/lib/time';

const GRID_START_MIN = 8 * 60 + 30; // 08:30
const GRID_END_MIN = 17 * 60 + 30; // 17:30
const PX_PER_MIN = 1.5; // 90px per hour
const GRID_HEIGHT = (GRID_END_MIN - GRID_START_MIN) * PX_PER_MIN;

const STATUS_STYLE: Record<
  AppointmentStatus,
  { label: string; card: string; badge: string }
> = {
  BOOKED: {
    label: 'Booked',
    card: 'bg-[#e6f3ee] border-l-4 border-[#1b5e4a] text-[#13221c]',
    badge: 'bg-[#1b5e4a] text-white',
  },
  CHECKED_IN: {
    label: 'Checked in',
    card: 'bg-[#fef3c7] border-l-4 border-[#d97706] text-[#78350f]',
    badge: 'bg-[#d97706] text-white',
  },
  COMPLETED: {
    label: 'Completed',
    card: 'bg-[#e2e8f0] border-l-4 border-[#64748b] text-[#1e293b]',
    badge: 'bg-[#475569] text-white',
  },
  CANCELLED: {
    label: 'Cancelled',
    card: 'bg-[#fee2e2]/70 border-l-4 border-[#dc2626] text-[#7f1d1d] opacity-75',
    badge: 'bg-[#dc2626] text-white',
  },
  NO_SHOW: {
    label: 'No-show',
    card: 'bg-[#f3e8ff] border-l-4 border-[#9333ea] text-[#581c87]',
    badge: 'bg-[#9333ea] text-white',
  },
};

function DayBoardContent({ user }: { user: AuthUser }) {
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    getDhakaTodayStr(),
  );
  const [dentists, setDentists] = useState<Dentist[]>([]);
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [mobileDentistId, setMobileDentistId] = useState<number | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [modalMode, setModalMode] = useState<'create' | 'reschedule' | null>(
    null,
  );

  const loadStatic = useCallback(async () => {
    const [dList, tList] = await Promise.all([
      apiFetch<Dentist[]>('/dentists'),
      apiFetch<Treatment[]>('/treatments'),
    ]);
    setDentists(dList);
    setTreatments(tList);
    if (dList.length > 0) {
      setMobileDentistId((prev) => prev ?? dList[0].id);
    }
  }, []);

  const loadAppointments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await apiFetch<Appointment[]>(
        `/appointments?date=${selectedDate}`,
      );
      setAppointments(list);
      setSelectedId((prev) =>
        list.some((a) => a.id === prev) ? prev : (list[0]?.id ?? null),
      );
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to load appointments',
      );
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    loadStatic().catch(() => {});
  }, [loadStatic]);

  useEffect(() => {
    loadAppointments();
  }, [loadAppointments]);

  const dateStrip = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => addDays(selectedDate, i - 2));
  }, [selectedDate]);

  const selectedAppt = useMemo(
    () => appointments.find((a) => a.id === selectedId) ?? null,
    [appointments, selectedId],
  );

  const weekday = getWeekday(selectedDate);
  const hourLabels = [9, 10, 11, 12, 13, 14, 15, 16, 17];

  async function handleStatusChange(
    id: number,
    status: AppointmentStatus,
    reason?: string,
  ) {
    setActionError(null);
    setActionBusy(true);
    try {
      await apiFetch(`/appointments/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          ...(reason !== undefined ? { cancellationReason: reason } : {}),
        }),
      });
      setCancelOpen(false);
      setCancelReason('');
      await loadAppointments();
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : 'Status update failed',
      );
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Top Title + Date Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#13221c]">
            {formatDateShort(selectedDate).full}
          </h1>
          <p className="text-xs text-[#4e635a]">
            {user.role === 'RECEPTIONIST'
              ? `${appointments.filter((a) => a.status !== 'CANCELLED').length} active appointments across ${dentists.length} dentists`
              : `Your schedule · ${appointments.filter((a) => a.status !== 'CANCELLED').length} active appointments`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedDate(addDays(selectedDate, -1))}
            className="w-10 h-10 rounded-lg bg-white border border-[#dce7e0] flex items-center justify-center hover:bg-[#ebf2ed] cursor-pointer"
            aria-label="Previous day"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(getDhakaTodayStr())}
            className="h-10 px-3 rounded-lg bg-white border border-[#dce7e0] text-xs font-semibold hover:bg-[#ebf2ed] cursor-pointer"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(addDays(selectedDate, 1))}
            className="w-10 h-10 rounded-lg bg-white border border-[#dce7e0] flex items-center justify-center hover:bg-[#ebf2ed] cursor-pointer"
            aria-label="Next day"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          {user.role === 'RECEPTIONIST' && (
            <button
              type="button"
              onClick={() => setModalMode('create')}
              className="h-10 px-4 rounded-lg bg-[#1b5e4a] hover:bg-[#134637] text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Book slot</span>
            </button>
          )}
        </div>
      </div>

      {/* Scrollable 7-day Date Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {dateStrip.map((d) => {
          const info = formatDateShort(d);
          const active = d === selectedDate;
          return (
            <button
              key={d}
              type="button"
              onClick={() => setSelectedDate(d)}
              className={`min-w-[76px] px-3 py-2 rounded-xl border text-left transition shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#1b5e4a] text-white border-[#1b5e4a]'
                  : 'bg-white text-[#13221c] border-[#dce7e0] hover:bg-[#ebf2ed]'
              }`}
            >
              <div
                className={`text-[11px] ${active ? 'text-white/80' : 'text-[#4e635a]'}`}
              >
                {info.dayName}
              </div>
              <div className="text-sm font-bold">
                {info.dayNum} {info.monthShort}
              </div>
            </button>
          );
        })}
      </div>

      {/* Mobile Dentist Switcher */}
      {dentists.length > 1 && (
        <div className="flex md:hidden items-center gap-2 overflow-x-auto pb-1">
          {dentists.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setMobileDentistId(d.id)}
              className={`px-3 h-9 rounded-full text-xs font-semibold whitespace-nowrap border cursor-pointer ${
                mobileDentistId === d.id
                  ? 'bg-[#1b5e4a] text-white border-[#1b5e4a]'
                  : 'bg-white text-[#13221c] border-[#dce7e0]'
              }`}
            >
              {d.displayName}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-[#fee2e2] text-[#991b1b] text-sm">
          {error}
        </div>
      )}

      {/* Main Workspace: Day Columns + Persistent Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-4 items-start">
        <div className="bg-white border border-[#dce7e0] rounded-2xl overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-sm text-[#4e635a]">
              Loading day schedule...
            </div>
          ) : dentists.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#4e635a]">
              No active dentists found.
            </div>
          ) : (
            <div className="flex">
              {/* Time Axis */}
              <div className="w-14 shrink-0 border-r border-[#dce7e0] bg-[#f8fbf9]">
                <div className="h-12 border-b border-[#dce7e0]" />
                <div className="relative" style={{ height: GRID_HEIGHT }}>
                  {hourLabels.map((h) => {
                    const top = (h * 60 - GRID_START_MIN) * PX_PER_MIN;
                    return (
                      <div
                        key={h}
                        style={{ top: top - 8 }}
                        className="absolute right-2 text-[11px] font-mono text-[#4e635a]"
                      >
                        {String(h).padStart(2, '0')}:00
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Dentist Columns */}
              <div
                className="flex-1 grid"
                style={{
                  gridTemplateColumns: `repeat(${dentists.length}, minmax(0, 1fr))`,
                }}
              >
                {dentists.map((dentist) => {
                  const hiddenOnMobile =
                    dentists.length > 1 && mobileDentistId !== dentist.id;
                  const wh = dentist.workingHours.find(
                    (w) => w.weekday === weekday,
                  );
                  const colAppts = appointments.filter(
                    (a) => a.dentistId === dentist.id,
                  );

                  const breakTop =
                    wh?.breakStartLocal && wh?.breakEndLocal
                      ? (hhmmToMinutes(wh.breakStartLocal) - GRID_START_MIN) *
                        PX_PER_MIN
                      : null;
                  const breakHeight =
                    wh?.breakStartLocal && wh?.breakEndLocal
                      ? (hhmmToMinutes(wh.breakEndLocal) -
                          hhmmToMinutes(wh.breakStartLocal)) *
                        PX_PER_MIN
                      : null;

                  return (
                    <div
                      key={dentist.id}
                      className={`${hiddenOnMobile ? 'hidden md:block' : 'block'} border-r last:border-r-0 border-[#dce7e0] min-w-0`}
                    >
                      <div className="h-12 px-3 border-b border-[#dce7e0] flex flex-col justify-center bg-[#f8fbf9]">
                        <div className="text-sm font-bold text-[#13221c] truncate">
                          {dentist.displayName}
                        </div>
                        <div className="text-[11px] text-[#4e635a] truncate">
                          {wh
                            ? `${wh.startLocal}–${wh.endLocal}`
                            : 'Day off'}
                        </div>
                      </div>

                      <div
                        className="relative"
                        style={{ height: GRID_HEIGHT }}
                      >
                        {/* Hour Grid Lines */}
                        {hourLabels.map((h) => (
                          <div
                            key={h}
                            style={{
                              top: (h * 60 - GRID_START_MIN) * PX_PER_MIN,
                            }}
                            className="absolute inset-x-0 border-t border-[#ebf2ed]"
                          />
                        ))}

                        {/* Day Off Overlay */}
                        {!wh && (
                          <div className="absolute inset-0 bg-[#f3f7f4]/80 flex items-center justify-center text-xs font-medium text-[#4e635a]">
                            Not working
                          </div>
                        )}

                        {/* Break Block */}
                        {breakTop !== null && breakHeight !== null && (
                          <div
                            style={{ top: breakTop, height: breakHeight }}
                            className="absolute inset-x-1.5 rounded-lg bg-[#ebf2ed] border border-dashed border-[#c5d6cc] flex items-center justify-center text-xs font-medium text-[#4e635a]"
                          >
                            Break ({wh?.breakStartLocal}–{wh?.breakEndLocal})
                          </div>
                        )}

                        {/* Appointment Cards */}
                        {colAppts.map((appt) => {
                          const startMin = isoToDhakaMinutes(appt.startsAt);
                          const top = (startMin - GRID_START_MIN) * PX_PER_MIN;
                          const height = Math.max(
                            appt.durationMinutesSnapshot * PX_PER_MIN,
                            34,
                          );
                          const st = STATUS_STYLE[appt.status];
                          const isSelected = appt.id === selectedId;

                          return (
                            <button
                              key={appt.id}
                              type="button"
                              onClick={() => {
                                setSelectedId(appt.id);
                                setCancelOpen(false);
                                setActionError(null);
                              }}
                              style={{ top, height }}
                              className={`absolute inset-x-1.5 rounded-lg p-2 text-left transition overflow-hidden cursor-pointer ${st.card} ${
                                isSelected
                                  ? 'ring-2 ring-[#1b5e4a] shadow-md z-10'
                                  : 'hover:shadow-sm'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-1">
                                <span className="text-xs font-bold truncate">
                                  {appt.patient.fullName}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${st.badge}`}
                                >
                                  {st.label}
                                </span>
                              </div>
                              <div className="text-[11px] opacity-85 truncate">
                                {appt.treatment.name} ·{' '}
                                {formatDhakaTime(appt.startsAt)}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Persistent Inspector (Desktop Rail + Mobile Sheet when selected) */}
        <aside className="bg-white border border-[#dce7e0] rounded-2xl p-4 lg:sticky lg:top-20">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold uppercase tracking-wide text-[#4e635a]">
              Appointment Inspector
            </h2>
            {selectedAppt && (
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="lg:hidden p-1 rounded hover:bg-[#ebf2ed]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {!selectedAppt ? (
            <p className="text-sm text-[#4e635a] py-6 text-center">
              Click any appointment card on the schedule to inspect or update
              its status.
            </p>
          ) : (
            <div className="space-y-4">
              <div>
                <div className="text-lg font-bold text-[#13221c]">
                  {selectedAppt.patient.fullName}
                </div>
                {selectedAppt.patient.phone && (
                  <div className="text-xs text-[#4e635a]">
                    {selectedAppt.patient.phone}
                  </div>
                )}
              </div>

              <div className="p-3 rounded-xl bg-[#f3f7f4] space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#4e635a]">Time</span>
                  <span className="font-semibold text-[#13221c]">
                    {formatDhakaTime(selectedAppt.startsAt)} –{' '}
                    {formatDhakaTime(selectedAppt.endsAt)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#4e635a]">Treatment</span>
                  <span className="font-semibold text-[#13221c]">
                    {selectedAppt.treatment.name} (
                    {selectedAppt.durationMinutesSnapshot}m)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#4e635a]">Dentist</span>
                  <span className="font-semibold text-[#13221c]">
                    {selectedAppt.dentist.displayName}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-1">
                  <span className="text-[#4e635a]">Status</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLE[selectedAppt.status].badge}`}
                  >
                    {STATUS_STYLE[selectedAppt.status].label}
                  </span>
                </div>
              </div>

              {selectedAppt.cancellationReason && (
                <div className="p-2.5 rounded-lg bg-[#fee2e2]/60 text-xs text-[#991b1b]">
                  <span className="font-semibold">Reason: </span>
                  {selectedAppt.cancellationReason}
                </div>
              )}

              {actionError && (
                <div className="p-2.5 rounded-lg bg-[#fee2e2] text-xs text-[#991b1b]">
                  {actionError}
                </div>
              )}

              <div className="space-y-2">
                {selectedAppt.status === 'BOOKED' && (
                  <>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() =>
                        handleStatusChange(selectedAppt.id, 'CHECKED_IN')
                      }
                      className="w-full h-11 rounded-lg bg-[#1b5e4a] hover:bg-[#134637] text-white text-sm font-semibold cursor-pointer"
                    >
                      Check in
                    </button>

                    {user.role === 'RECEPTIONIST' && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => setModalMode('reschedule')}
                        className="w-full h-11 rounded-lg border border-[#dce7e0] hover:bg-[#ebf2ed] text-sm font-semibold text-[#13221c] cursor-pointer"
                      >
                        Reschedule
                      </button>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() =>
                          handleStatusChange(selectedAppt.id, 'NO_SHOW')
                        }
                        className="h-10 rounded-lg border border-[#dce7e0] hover:bg-[#f3e8ff] text-xs font-semibold text-[#581c87] cursor-pointer"
                      >
                        No-show
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => setCancelOpen((v) => !v)}
                        className="h-10 rounded-lg bg-[#fee2e2] hover:bg-[#fecaca] text-xs font-semibold text-[#991b1b] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                )}

                {selectedAppt.status === 'CHECKED_IN' && (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() =>
                      handleStatusChange(selectedAppt.id, 'COMPLETED')
                    }
                    className="w-full h-11 rounded-lg bg-[#1b5e4a] hover:bg-[#134637] text-white text-sm font-semibold cursor-pointer"
                  >
                    Mark Completed
                  </button>
                )}

                {cancelOpen && selectedAppt.status === 'BOOKED' && (
                  <div className="p-3 rounded-xl bg-[#f3f7f4] border border-[#dce7e0] space-y-2">
                    <label className="block text-xs font-semibold text-[#13221c]">
                      Cancellation reason (required)
                    </label>
                    <input
                      type="text"
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder="e.g. Patient requested reschedule"
                      className="w-full h-10 px-3 rounded-lg border border-[#dce7e0] bg-white text-xs"
                    />
                    <button
                      type="button"
                      disabled={actionBusy || !cancelReason.trim()}
                      onClick={() =>
                        handleStatusChange(
                          selectedAppt.id,
                          'CANCELLED',
                          cancelReason,
                        )
                      }
                      className="w-full h-10 rounded-lg bg-[#dc2626] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      Confirm Cancel &amp; Free Slot
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>

      <BookingModal
        open={modalMode !== null}
        mode={modalMode ?? 'create'}
        initialDate={selectedDate}
        dentists={dentists}
        treatments={treatments}
        rescheduleTarget={selectedAppt}
        onClose={() => setModalMode(null)}
        onSuccess={loadAppointments}
      />
    </div>
  );
}

export default function HomePage() {
  return <ClinicShell>{(user) => <DayBoardContent user={user} />}</ClinicShell>;
}
