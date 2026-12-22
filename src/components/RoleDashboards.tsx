import React, { useEffect, useState } from 'react';
import { Download, Send } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { downloadAuthenticatedFile } from '../lib/download.ts';
import type {
  FacultyRecord,
  NotificationItem,
  StudentBatch,
  TimetableSlot,
  TimetableSummary,
} from '../types.ts';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

interface FacultyDashboardProps {
  linkedFacultyId: number | null;
  onToast: (message: string, kind?: 'success' | 'error') => void;
}

export const FacultyDashboard: React.FC<FacultyDashboardProps> = ({
  linkedFacultyId,
  onToast,
}) => {
  const [facultyList, setFacultyList] = useState<FacultyRecord[]>([]);
  const [selectedFacId, setSelectedFacId] = useState<number | null>(linkedFacultyId);
  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [reqType, setReqType] = useState<'Timing Change' | 'Room Change' | 'Substitute Faculty' | 'Conflict Report'>('Timing Change');
  const [reqReason, setReqReason] = useState('');
  const [reqDay, setReqDay] = useState('Monday');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    authFetch('/api/faculty')
      .then((r) => r.json())
      .then((list: FacultyRecord[]) => {
        setFacultyList(list);
        if (!selectedFacId && list.length > 0) {
          setSelectedFacId(list[0].id);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedFacId) return;
    authFetch(`/api/schedule/faculty/${selectedFacId}`)
      .then((r) => r.json())
      .then((data: TimetableSlot[]) => setSlots(data));
  }, [selectedFacId]);

  const activeFaculty = facultyList.find((f) => f.id === selectedFacId);
  const uniqueSubjects = Array.from(new Set(slots.map((s) => `${s.subjectCode} · ${s.subjectName}`))).filter(Boolean);
  const uniqueRooms = Array.from(new Set(slots.map((s) => s.roomNumber))).filter(Boolean);

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqReason.trim()) return;
    setSubmitting(true);
    try {
      const res = await authFetch('/api/change-requests', {
        method: 'POST',
        body: JSON.stringify({
          facultyId: selectedFacId,
          requestType: reqType,
          preferredDay: reqDay,
          reason: reqReason.trim(),
        }),
      });
      if (!res.ok) throw new Error('Could not submit request');
      setReqReason('');
      onToast('Request sent to administration.');
    } catch {
      onToast('Failed to submit change request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Faculty Teaching Dashboard
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Review your weekly teaching schedule, assigned classrooms, subjects, and submit timing or conflict requests.
          </p>
        </div>
        <select
          value={selectedFacId ?? ''}
          onChange={(e) => setSelectedFacId(Number(e.target.value))}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          {facultyList.map((f) => (
            <option key={f.id} value={f.id}>
              {f.fullName} ({f.departmentCode})
            </option>
          ))}
        </select>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Weekly Teaching Hours</p>
          <p className="text-3xl font-semibold font-mono tabular-nums text-slate-900 mt-2">
            {slots.length}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Limit: {activeFaculty?.maxHoursPerWeek ?? 20} hrs/week
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Assigned Subjects</p>
          <p className="text-3xl font-semibold font-mono tabular-nums text-[#2563EB] mt-2">
            {uniqueSubjects.length}
          </p>
          <p className="text-xs text-slate-400 mt-1 truncate">{uniqueSubjects[0] ?? 'None yet'}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Allocated Classrooms</p>
          <p className="text-3xl font-semibold font-mono tabular-nums text-[#16A34A] mt-2">
            {uniqueRooms.length}
          </p>
          <p className="text-xs text-slate-400 mt-1 truncate">
            {uniqueRooms.join(', ') || 'No rooms assigned'}
          </p>
        </div>
      </div>

      {/* Schedule Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Personal Teaching Schedule</h2>
          {slots[0]?.timetableId && (
            <button
              onClick={() =>
                downloadAuthenticatedFile(
                  `/api/timetables/${slots[0].timetableId}/export/pdf`,
                  'faculty-timetable.pdf'
                ).catch(() => onToast('PDF export failed', 'error'))
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Download PDF
            </button>
          )}
        </div>
        <div className="divide-y divide-slate-100">
          {DAYS.map((day) => {
            const daySlots = slots
              .filter((s) => s.dayOfWeek === day)
              .sort((a, b) => a.startTime.localeCompare(b.startTime));
            return (
              <div key={day} className="p-4 flex flex-col sm:flex-row gap-4">
                <span className="text-sm font-semibold text-slate-900 w-28 shrink-0">{day}</span>
                {daySlots.length === 0 ? (
                  <span className="text-xs text-slate-400">No lectures scheduled</span>
                ) : (
                  <div className="flex flex-wrap gap-3 flex-1">
                    {daySlots.map((s) => (
                      <div
                        key={s.id}
                        className={`px-3.5 py-2.5 rounded-lg border text-xs min-w-[200px] ${
                          s.classType === 'Lab'
                            ? 'bg-[#F0FDF4] border-emerald-200'
                            : 'bg-[#EFF6FF] border-blue-200'
                        }`}
                      >
                        <p className="font-mono font-semibold text-[#1D4ED8] tabular-nums">
                          {s.startTime}–{s.endTime} · {s.subjectCode}
                        </p>
                        <p className="font-medium text-slate-900 mt-0.5">{s.subjectName}</p>
                        <p className="text-slate-600 mt-0.5">
                          {s.roomNumber
                            ? /^\d/.test(s.roomNumber)
                              ? `Class ${s.roomNumber}`
                              : s.roomNumber
                            : 'TBD'}{' '}
                          · {s.batchName}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Request Timetable Change / Report Conflict */}
      <form
        onSubmit={handleSubmitRequest}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <h2 className="text-base font-semibold text-slate-900">
          Request Schedule Change or Report Conflict
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Request Type</label>
            <select
              value={reqType}
              onChange={(e) => setReqType(e.target.value as typeof reqType)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="Timing Change">Timing Change</option>
              <option value="Room Change">Room Change</option>
              <option value="Substitute Faculty">Substitute Faculty</option>
              <option value="Conflict Report">Conflict Report</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Affected Day</label>
            <select
              value={reqDay}
              onChange={(e) => setReqDay(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Details / Reason</label>
          <textarea
            required
            rows={2}
            value={reqReason}
            onChange={(e) => setReqReason(e.target.value)}
            placeholder="Describe the requested change, room preference, or scheduling conflict..."
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium rounded-lg cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{submitting ? 'Submitting...' : 'Submit Request'}</span>
        </button>
      </form>
    </div>
  );
};

interface StudentDashboardProps {
  linkedBatchId: number | null;
  onToast: (message: string, kind?: 'success' | 'error') => void;
}

export const StudentDashboard: React.FC<StudentDashboardProps> = ({
  linkedBatchId,
  onToast,
}) => {
  const [batches, setBatches] = useState<StudentBatch[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(linkedBatchId);
  const [activeTt, setActiveTt] = useState<TimetableSummary | null>(null);
  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      authFetch('/api/meta').then((r) => r.json()),
      authFetch('/api/notifications').then((r) => r.json()),
    ])
      .then(([meta, notifs]) => {
        setBatches(meta.batches);
        setNotifications(notifs.slice(0, 4));
        if (!selectedBatchId && meta.batches.length > 0) {
          setSelectedBatchId(meta.batches[0].id);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedBatchId) return;
    authFetch(`/api/schedule/batch/${selectedBatchId}`)
      .then((r) => r.json())
      .then((data) => {
        setActiveTt(data.timetable);
        setSlots(data.slots ?? []);
      });
  }, [selectedBatchId]);

  const classSlots = slots.filter(
    (s) => s.classType !== 'Lunch Break' && s.classType !== 'Short Break'
  );
  const days = activeTt?.workingDays.split(',').filter(Boolean) ?? DAYS;

  if (loading) {
    return <div className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Student Class Schedule
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            View your weekly lecture timetable, laboratory sessions, assigned faculty, and classroom numbers.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={selectedBatchId ?? ''}
            onChange={(e) => setSelectedBatchId(Number(e.target.value))}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
          >
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          {activeTt && (
            <button
              onClick={() =>
                downloadAuthenticatedFile(
                  `/api/timetables/${activeTt.id}/export/pdf`,
                  `schedule-${activeTt.id}.pdf`
                ).catch(() => onToast('PDF export failed', 'error'))
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" /> PDF
            </button>
          )}
        </div>
      </div>

      {/* Weekly Cards */}
      {!activeTt || classSlots.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-slate-800">No published timetable for this batch yet.</p>
          <p className="text-xs text-slate-500 mt-1">Check back once your department publishes the semester schedule.</p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {days.map((day) => {
            const daySlots = slots
              .filter((s) => s.dayOfWeek === day)
              .sort((a, b) => a.slotIndex - b.slotIndex);
            return (
              <div key={day} className="p-4 flex flex-col lg:flex-row gap-4">
                <span className="text-sm font-semibold text-slate-900 w-28 shrink-0 pt-1">
                  {day}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 flex-1">
                  {daySlots.map((s) => {
                    const isBreak = s.classType === 'Lunch Break' || s.classType === 'Short Break';
                    if (isBreak) {
                      return (
                        <div key={s.id} className="px-3 py-2 rounded-lg bg-slate-100 text-xs text-slate-500 flex items-center justify-between">
                          <span>{s.classType}</span>
                          <span className="font-mono tabular-nums">{s.startTime}–{s.endTime}</span>
                        </div>
                      );
                    }
                    return (
                      <div
                        key={s.id}
                        className={`p-3 rounded-lg border text-xs ${
                          s.classType === 'Lab'
                            ? 'bg-[#F0FDF4] border-emerald-200'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <p className="font-mono font-semibold text-[#1D4ED8] tabular-nums">
                          {s.startTime}–{s.endTime} · {s.subjectCode}
                        </p>
                        <p className="font-semibold text-slate-900 mt-0.5">{s.subjectName}</p>
                        <p className="text-slate-600 mt-1">{s.facultyName ?? 'TBA'}</p>
                        <p className="text-[#15803D] font-medium mt-0.5">
                          {s.roomNumber
                            ? /^\d/.test(s.roomNumber)
                              ? `Class ${s.roomNumber}`
                              : s.roomNumber
                            : 'TBD'}{' '}
                          · {s.classType}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Timetable Updates */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-semibold text-slate-900 mb-3">Latest Timetable Updates</h2>
        {notifications.length === 0 ? (
          <p className="text-xs text-slate-500">No recent updates.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {notifications.map((n) => (
              <div key={n.id} className="py-3">
                <p className="text-sm font-medium text-slate-900">{n.title}</p>
                <p className="text-xs text-slate-500 mt-0.5">{n.message}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
