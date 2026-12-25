'use client';

import { useEffect, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import {
  apiFetch,
  ApiError,
  Appointment,
  Dentist,
  FreeSlot,
  Patient,
  Treatment,
} from '@/lib/api';

interface BookingModalProps {
  open: boolean;
  mode: 'create' | 'reschedule';
  initialDate: string;
  dentists: Dentist[];
  treatments: Treatment[];
  rescheduleTarget?: Appointment | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function BookingModal({
  open,
  mode,
  initialDate,
  dentists,
  treatments,
  rescheduleTarget,
  onClose,
  onSuccess,
}: BookingModalProps) {
  const [patientQuery, setPatientQuery] = useState('');
  const [patients, setPatients] = useState<Patient[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<number | ''>('');
  const [showNewPatient, setShowNewPatient] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');

  const [dentistId, setDentistId] = useState<number>(dentists[0]?.id ?? 0);
  const [treatmentId, setTreatmentId] = useState<number>(
    treatments[0]?.id ?? 0,
  );
  const [date, setDate] = useState(initialDate);
  const [slots, setSlots] = useState<FreeSlot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [selectedStart, setSelectedStart] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSelectedStart('');
    if (mode === 'reschedule' && rescheduleTarget) {
      setDentistId(rescheduleTarget.dentistId);
      setTreatmentId(rescheduleTarget.treatmentId);
      setDate(initialDate);
    } else {
      setDate(initialDate);
      if (dentists.length > 0 && !dentistId) setDentistId(dentists[0].id);
      if (treatments.length > 0 && !treatmentId)
        setTreatmentId(treatments[0].id);
    }
  }, [open, mode, rescheduleTarget, initialDate, dentists, treatments]);

  useEffect(() => {
    if (!open || mode !== 'create') return;
    const timer = setTimeout(() => {
      apiFetch<Patient[]>(
        `/patients?search=${encodeURIComponent(patientQuery.trim())}`,
      )
        .then(setPatients)
        .catch(() => setPatients([]));
    }, 200);
    return () => clearTimeout(timer);
  }, [open, mode, patientQuery]);

  async function loadSlots(dId: number, dt: string, tId: number) {
    if (!dId || !dt || !tId) return;
    setSlotsLoading(true);
    try {
      const res = await apiFetch<{ slots: FreeSlot[] }>(
        `/availability?dentistId=${dId}&date=${dt}&treatmentId=${tId}`,
      );
      setSlots(res.slots);
      setSelectedStart((prev) =>
        res.slots.some((s) => s.startLocal === prev) ? prev : '',
      );
    } catch (err) {
      setSlots([]);
      setError(
        err instanceof ApiError ? err.message : 'Failed to load free slots',
      );
    } finally {
      setSlotsLoading(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    loadSlots(dentistId, date, treatmentId);
  }, [open, dentistId, date, treatmentId]);

  if (!open) return null;

  async function handleQuickAddPatient() {
    if (!newName.trim() || !newPhone.trim()) {
      setError('Patient name and phone are required');
      return;
    }
    setError(null);
    try {
      const created = await apiFetch<Patient>('/patients', {
        method: 'POST',
        body: JSON.stringify({ fullName: newName, phone: newPhone }),
      });
      setPatients((prev) => [created, ...prev]);
      setSelectedPatientId(created.id);
      setShowNewPatient(false);
      setNewName('');
      setNewPhone('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add patient');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedStart) {
      setError('Please select an available time slot');
      return;
    }
    if (mode === 'create' && !selectedPatientId) {
      setError('Please select a patient');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'create') {
        await apiFetch('/appointments', {
          method: 'POST',
          body: JSON.stringify({
            patientId: Number(selectedPatientId),
            dentistId,
            treatmentId,
            date,
            startLocal: selectedStart,
          }),
        });
      } else if (rescheduleTarget) {
        await apiFetch(`/appointments/${rescheduleTarget.id}/reschedule`, {
          method: 'PATCH',
          body: JSON.stringify({
            date,
            startLocal: selectedStart,
            treatmentId,
          }),
        });
      }
      onSuccess();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(err.message);
        await loadSlots(dentistId, date, treatmentId);
      } else {
        setError(
          err instanceof ApiError ? err.message : 'Could not save appointment',
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  const chosenSlot = slots.find((s) => s.startLocal === selectedStart);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4">
      <div className="w-full sm:max-w-lg bg-white rounded-t-2xl sm:rounded-2xl border border-[#dce7e0] shadow-xl max-h-[92vh] overflow-y-auto p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-[#13221c]">
            {mode === 'create' ? 'Book Appointment' : 'Reschedule Appointment'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[#ebf2ed] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'create' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium text-[#13221c]">
                  Patient
                </label>
                <button
                  type="button"
                  onClick={() => setShowNewPatient((v) => !v)}
                  className="text-xs font-semibold text-[#1b5e4a] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {showNewPatient ? 'Select existing' : 'New patient'}
                </button>
              </div>

              {showNewPatient ? (
                <div className="p-3 rounded-xl bg-[#f3f7f4] border border-[#dce7e0] space-y-2">
                  <input
                    type="text"
                    placeholder="Full name"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-[#dce7e0] bg-white text-sm"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Phone (e.g. 017...)"
                      value={newPhone}
                      onChange={(e) => setNewPhone(e.target.value)}
                      className="flex-1 h-10 px-3 rounded-lg border border-[#dce7e0] bg-white text-sm"
                    />
                    <button
                      type="button"
                      onClick={handleQuickAddPatient}
                      className="px-3 h-10 rounded-lg bg-[#1b5e4a] text-white text-xs font-semibold cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#4e635a] absolute left-3 top-3" />
                    <input
                      type="text"
                      value={patientQuery}
                      onChange={(e) => setPatientQuery(e.target.value)}
                      placeholder="Search patient by name or phone..."
                      className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#dce7e0] text-sm"
                    />
                  </div>
                  <select
                    required
                    value={selectedPatientId}
                    onChange={(e) =>
                      setSelectedPatientId(
                        e.target.value ? Number(e.target.value) : '',
                      )
                    }
                    className="w-full h-11 px-3 rounded-lg border border-[#dce7e0] bg-white text-sm"
                  >
                    <option value="">Choose patient...</option>
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName} — {p.phone}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-[#f3f7f4] border border-[#dce7e0] text-sm">
              <div className="font-semibold text-[#13221c]">
                {rescheduleTarget?.patient.fullName}
              </div>
              <div className="text-xs text-[#4e635a]">
                Dentist: {rescheduleTarget?.dentist.displayName}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-[#13221c] mb-1">
                Dentist
              </label>
              <select
                disabled={mode === 'reschedule'}
                value={dentistId}
                onChange={(e) => setDentistId(Number(e.target.value))}
                className="w-full h-11 px-3 rounded-lg border border-[#dce7e0] bg-white text-sm disabled:bg-[#ebf2ed]"
              >
                {dentists.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.displayName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-[#13221c] mb-1">
                Treatment
              </label>
              <select
                value={treatmentId}
                onChange={(e) => setTreatmentId(Number(e.target.value))}
                className="w-full h-11 px-3 rounded-lg border border-[#dce7e0] bg-white text-sm"
              >
                {treatments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.durationMinutes} min)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-[#13221c] mb-1">
              Date (Asia/Dhaka)
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full h-11 px-3 rounded-lg border border-[#dce7e0] bg-white text-sm"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-sm font-medium text-[#13221c]">
                Available Free Slots
              </label>
              {chosenSlot && (
                <span className="text-xs font-semibold text-[#14533f] bg-[#e6f3ee] px-2 py-0.5 rounded">
                  {chosenSlot.startLocal} – {chosenSlot.endLocal}
                </span>
              )}
            </div>

            {slotsLoading ? (
              <div className="text-xs text-[#4e635a] py-4 text-center border border-dashed border-[#dce7e0] rounded-xl">
                Checking available slots...
              </div>
            ) : slots.length === 0 ? (
              <div className="text-xs text-[#4e635a] py-4 text-center border border-dashed border-[#dce7e0] rounded-xl">
                No free slots available for this selection.
              </div>
            ) : (
              <div className="grid grid-cols-4 sm:grid-cols-5 gap-2 max-h-44 overflow-y-auto p-1">
                {slots.map((s) => {
                  const active = selectedStart === s.startLocal;
                  return (
                    <button
                      key={s.startLocal}
                      type="button"
                      onClick={() => setSelectedStart(s.startLocal)}
                      className={`h-10 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                        active
                          ? 'bg-[#1b5e4a] text-white border-[#1b5e4a]'
                          : 'bg-white text-[#13221c] border-[#dce7e0] hover:bg-[#ebf2ed]'
                      }`}
                    >
                      {s.startLocal}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="text-sm text-[#991b1b] bg-[#fee2e2] border border-[#fecaca] rounded-lg px-3 py-2"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-11 px-4 rounded-lg border border-[#dce7e0] text-sm font-medium cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedStart}
              className="h-11 px-5 rounded-lg bg-[#1b5e4a] hover:bg-[#134637] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              {submitting
                ? 'Saving...'
                : mode === 'create'
                  ? 'Confirm Booking'
                  : 'Save Reschedule'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
