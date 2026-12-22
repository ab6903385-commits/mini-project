import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { downloadAuthenticatedFile } from '../lib/download.ts';
import type {
  AppRole,
  Classroom,
  FacultyRecord,
  SubjectRecord,
  TimetableSlot,
  TimetableSummary,
} from '../types.ts';

interface ValidationResult {
  valid: boolean;
  conflicts: Array<{ type: string; severity: string; message: string }>;
  suggestedClassrooms: Array<{
    id: number;
    roomNumber: string;
    buildingName: string;
    capacity: number;
    roomType: string;
  }>;
}

interface TimetableViewerProps {
  role: AppRole;
  initialTimetableId?: number | null;
  onToast: (message: string, kind?: 'success' | 'error') => void;
}

export const TimetableViewer: React.FC<TimetableViewerProps> = ({
  role,
  initialTimetableId,
  onToast,
}) => {
  const [timetables, setTimetables] = useState<TimetableSummary[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(initialTimetableId ?? null);
  const [activeTt, setActiveTt] = useState<TimetableSummary | null>(null);
  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [viewMode, setViewMode] = useState<'weekly' | 'daily'>('weekly');
  const [selectedDay, setSelectedDay] = useState('Monday');
  const [loading, setLoading] = useState(true);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [facultyList, setFacultyList] = useState<FacultyRecord[]>([]);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);

  // Slot editor modal state
  const [editingSlot, setEditingSlot] = useState<TimetableSlot | null>(null);
  const [editSubjectId, setEditSubjectId] = useState<number | ''>('');
  const [editFacultyId, setEditFacultyId] = useState<number | ''>('');
  const [editRoomId, setEditRoomId] = useState<number | ''>('');
  const [editClassType, setEditClassType] = useState('Lecture');
  const [editNotes, setEditNotes] = useState('');
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [saving, setSaving] = useState(false);

  const loadList = async () => {
    const res = await authFetch('/api/timetables');
    const list: TimetableSummary[] = await res.json();
    setTimetables(list);
    if (list.length > 0 && !selectedId) {
      setSelectedId(initialTimetableId ?? list[0].id);
    }
    return list;
  };

  const loadDetail = async (id: number) => {
    setLoading(true);
    try {
      const res = await authFetch(`/api/timetables/${id}`);
      if (!res.ok) throw new Error('Failed to load timetable');
      const json = await res.json();
      setActiveTt(json.timetable);
      setSlots(json.slots);
      const firstDay = json.timetable.workingDays.split(',')[0];
      if (firstDay) setSelectedDay(firstDay);
    } catch {
      onToast('Could not load timetable details.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    Promise.all([
      loadList(),
      authFetch('/api/subjects').then((r) => r.json()),
      authFetch('/api/faculty').then((r) => r.json()),
      authFetch('/api/classrooms').then((r) => r.json()),
    ])
      .then(([, subjs, facs, rooms]) => {
        setSubjects(subjs);
        setFacultyList(facs);
        setClassrooms(rooms);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (initialTimetableId) setSelectedId(initialTimetableId);
  }, [initialTimetableId]);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
  }, [selectedId]);

  const days = useMemo(
    () => (activeTt?.workingDays ? activeTt.workingDays.split(',').filter(Boolean) : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']),
    [activeTt]
  );

  const timeKeys = useMemo(() => {
    const set = new Set(slots.map((s) => `${s.startTime}-${s.endTime}`));
    return Array.from(set).sort();
  }, [slots]);

  const openEditor = (slot: TimetableSlot) => {
    if (role !== 'admin') return;
    setEditingSlot(slot);
    setEditSubjectId(slot.subjectId ?? '');
    setEditFacultyId(slot.facultyId ?? '');
    setEditRoomId(slot.classroomId ?? '');
    setEditClassType(slot.classType);
    setEditNotes(slot.notes ?? '');
    setValidation(null);
  };

  // Real-time conflict check whenever admin changes assignment in modal
  useEffect(() => {
    if (!editingSlot) return;
    const timer = setTimeout(async () => {
      try {
        const res = await authFetch('/api/slots/validate', {
          method: 'POST',
          body: JSON.stringify({
            timetableId: editingSlot.timetableId,
            excludeSlotId: editingSlot.id,
            dayOfWeek: editingSlot.dayOfWeek,
            startTime: editingSlot.startTime,
            endTime: editingSlot.endTime,
            slotIndex: editingSlot.slotIndex,
            subjectId: editSubjectId === '' ? null : Number(editSubjectId),
            facultyId: editFacultyId === '' ? null : Number(editFacultyId),
            classroomId: editRoomId === '' ? null : Number(editRoomId),
            batchId: editingSlot.batchId,
            classType: editClassType,
          }),
        });
        if (res.ok) {
          setValidation(await res.json());
        }
      } catch {
        // ignore transient errors while typing
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [editingSlot, editSubjectId, editFacultyId, editRoomId, editClassType]);

  const handleSaveSlot = async () => {
    if (!editingSlot) return;
    setSaving(true);
    try {
      const res = await authFetch(`/api/slots/${editingSlot.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          subjectId: editSubjectId === '' ? null : Number(editSubjectId),
          facultyId: editFacultyId === '' ? null : Number(editFacultyId),
          classroomId: editRoomId === '' ? null : Number(editRoomId),
          classType: editClassType,
          notes: editNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json.validation) setValidation(json.validation);
        throw new Error(json.error || 'Could not update slot due to conflict.');
      }
      setEditingSlot(null);
      onToast('Timetable slot updated successfully.');
      if (selectedId) await loadDetail(selectedId);
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSlot = async () => {
    if (!editingSlot) return;
    setSaving(true);
    try {
      const res = await authFetch(`/api/slots/${editingSlot.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to remove slot');
      setEditingSlot(null);
      onToast('Slot removed.');
      if (selectedId) await loadDetail(selectedId);
    } catch {
      onToast('Failed to remove slot.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (status: 'Draft' | 'Published' | 'Archived') => {
    if (!activeTt) return;
    try {
      const res = await authFetch(`/api/timetables/${activeTt.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error('Failed to update status');
      onToast(`Timetable marked as ${status}.`);
      await loadList();
      await loadDetail(activeTt.id);
    } catch {
      onToast('Could not update timetable status.', 'error');
    }
  };

  const handleDeleteTimetable = async () => {
    if (!activeTt) return;
    try {
      const res = await authFetch(`/api/timetables/${activeTt.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to delete timetable');
      onToast('Timetable deleted.');
      setSelectedId(null);
      setActiveTt(null);
      setSlots([]);
      await loadList();
    } catch {
      onToast('Could not delete timetable.', 'error');
    }
  };

  const handleExportPdf = async () => {
    if (!activeTt) return;
    try {
      await downloadAuthenticatedFile(
        `/api/timetables/${activeTt.id}/export/pdf`,
        `timetable-${activeTt.id}.pdf`
      );
      onToast('PDF timetable downloaded.');
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'PDF download failed.', 'error');
    }
  };

  const handleExportExcel = async () => {
    if (!activeTt) return;
    try {
      await downloadAuthenticatedFile(
        `/api/timetables/${activeTt.id}/export/excel`,
        `timetable-${activeTt.id}.xlsx`
      );
      onToast('Excel timetable downloaded.');
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Excel download failed.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Timetable Management
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            View weekly or daily schedules, inspect classroom allocations, edit slots with real-time conflict checks, and export PDF or Excel files.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedId ?? ''}
            onChange={(e) => setSelectedId(Number(e.target.value))}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 min-w-[220px]"
          >
            {timetables.length === 0 && <option value="">No timetables available</option>}
            {timetables.map((tt) => (
              <option key={tt.id} value={tt.id}>
                {tt.title} ({tt.status})
              </option>
            ))}
          </select>

          <div className="flex items-center p-1 bg-slate-100 rounded-lg">
            <button
              onClick={() => setViewMode('weekly')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'weekly' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Weekly
            </button>
            <button
              onClick={() => setViewMode('daily')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'daily' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Daily
            </button>
          </div>
        </div>
      </div>

      {/* Timetable Metadata & Actions Bar */}
      {activeTt && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{activeTt.title}</h2>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              {activeTt.departmentName} · {activeTt.batchName} ({activeTt.studentCount ?? 0} students) ·{' '}
              {activeTt.startHour}–{activeTt.endHour} · Status:{' '}
              <span
                className={
                  activeTt.status === 'Published'
                    ? 'text-[#16A34A] font-semibold'
                    : activeTt.status === 'Draft'
                      ? 'text-[#D97706] font-semibold'
                      : 'text-slate-600'
                }
              >
                {activeTt.status}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            {role === 'admin' && activeTt.status !== 'Published' && (
              <button
                onClick={() => handleStatusChange('Published')}
                className="px-3.5 py-2 text-xs font-medium bg-[#16A34A] hover:bg-emerald-700 text-white rounded-lg cursor-pointer whitespace-nowrap"
              >
                Publish Timetable
              </button>
            )}
            <button
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
            <button
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
            {role === 'admin' && (
              <button
                onClick={handleDeleteTimetable}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Grid Display */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl h-80 animate-pulse" />
      ) : !activeTt || slots.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <p className="text-sm font-medium text-slate-800">No schedule entries to display</p>
          <p className="text-xs text-slate-500 mt-1">
            Select a timetable from the dropdown or generate a new schedule.
          </p>
        </div>
      ) : viewMode === 'weekly' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[900px]">
              <thead>
                <tr className="bg-[#EFF6FF] border-b border-slate-200">
                  <th className="text-left text-xs font-semibold text-[#1E3A8A] px-4 py-3 w-28 border-r border-slate-200">
                    Day / Time
                  </th>
                  {timeKeys.map((tk) => (
                    <th
                      key={tk}
                      className="text-center text-xs font-semibold font-mono tabular-nums text-[#1E3A8A] px-3 py-3 border-r border-slate-200 last:border-r-0"
                    >
                      {tk.replace('-', ' – ')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {days.map((day) => (
                  <tr key={day} className="border-b border-slate-200 last:border-b-0">
                    <td className="bg-slate-50 px-4 py-4 text-sm font-semibold text-slate-900 border-r border-slate-200 align-middle">
                      {day}
                    </td>
                    {timeKeys.map((tk) => {
                      const [st, et] = tk.split('-');
                      const slot = slots.find(
                        (s) => s.dayOfWeek === day && s.startTime === st && s.endTime === et
                      );

                      if (!slot) {
                        return (
                          <td
                            key={tk}
                            className="p-3 border-r border-slate-100 last:border-r-0 text-center text-xs text-slate-400 align-middle"
                          >
                            Free
                          </td>
                        );
                      }

                      const isBreak =
                        slot.classType === 'Lunch Break' || slot.classType === 'Short Break';
                      if (isBreak) {
                        return (
                          <td
                            key={tk}
                            className="p-3 border-r border-slate-100 last:border-r-0 bg-slate-100/70 text-center text-xs font-medium text-slate-500 align-middle"
                          >
                            {slot.classType}
                          </td>
                        );
                      }

                      const isLab = slot.classType === 'Lab';
                      return (
                        <td
                          key={tk}
                          onClick={() => openEditor(slot)}
                          className={`p-3 border-r border-slate-100 last:border-r-0 align-top transition-colors ${
                            isLab ? 'bg-[#F0FDF4]' : 'bg-white'
                          } ${role === 'admin' ? 'hover:bg-blue-50/70 cursor-pointer' : ''}`}
                        >
                          <p className="text-[11px] font-mono font-semibold text-[#1D4ED8]">
                            {slot.subjectCode}
                          </p>
                          <p className="text-xs font-semibold text-slate-900 leading-snug mt-0.5 line-clamp-2">
                            {slot.subjectName}
                          </p>
                          <p className="text-[11px] text-slate-600 mt-1.5 truncate">
                            {slot.facultyName ?? 'Unassigned'}
                          </p>
                          <p className="text-[11px] font-medium text-[#15803D] mt-0.5 tabular-nums">
                            {slot.roomNumber
                              ? /^\d/.test(slot.roomNumber)
                                ? `Class ${slot.roomNumber}`
                                : slot.roomNumber
                              : 'TBD'}
                          </p>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {role === 'admin' && (
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-500 no-print">
              Click any class cell to edit subject, faculty, or classroom with real-time conflict checking.
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {days.map((d) => (
              <button
                key={d}
                onClick={() => setSelectedDay(d)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                  selectedDay === d
                    ? 'bg-[#2563EB] text-white border-[#2563EB]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {d}
              </button>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {slots
              .filter((s) => s.dayOfWeek === selectedDay)
              .sort((a, b) => a.slotIndex - b.slotIndex)
              .map((slot) => (
                <div
                  key={slot.id}
                  onClick={() =>
                    slot.classType !== 'Lunch Break' &&
                    slot.classType !== 'Short Break' &&
                    openEditor(slot)
                  }
                  className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    role === 'admin' && slot.subjectId ? 'hover:bg-slate-50 cursor-pointer' : ''
                  }`}
                >
                  <div className="flex items-center gap-5">
                    <span className="font-mono tabular-nums text-sm font-medium text-slate-700 w-28 shrink-0">
                      {slot.startTime} – {slot.endTime}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {slot.subjectName ?? slot.classType}
                      </p>
                      {slot.subjectCode && (
                        <p className="text-xs text-slate-500 mt-0.5">
                          {slot.subjectCode} · {slot.facultyName ?? 'Unassigned'} · {slot.classType}
                        </p>
                      )}
                    </div>
                  </div>
                  {slot.roomNumber && (
                    <span className="text-xs font-mono font-medium text-[#15803D] shrink-0">
                      {/^\d/.test(slot.roomNumber) ? `Class ${slot.roomNumber}` : slot.roomNumber}
                    </span>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Manual Edit & Conflict Check Modal */}
      {editingSlot && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-lg">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">Edit Timetable Slot</h3>
                <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                  {editingSlot.dayOfWeek} · {editingSlot.startTime} – {editingSlot.endTime}
                </p>
              </div>
              <button
                onClick={() => setEditingSlot(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
                <select
                  value={editSubjectId}
                  onChange={(e) => {
                    const id = e.target.value ? Number(e.target.value) : '';
                    setEditSubjectId(id);
                    const s = subjects.find((x) => x.id === id);
                    if (s?.assignedFacultyId) setEditFacultyId(s.assignedFacultyId);
                    if (s?.subjectType) setEditClassType(s.subjectType);
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">None</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Faculty Member</label>
                <select
                  value={editFacultyId}
                  onChange={(e) => setEditFacultyId(e.target.value ? Number(e.target.value) : '')}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Unassigned</option>
                  {facultyList.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.fullName} ({f.departmentCode})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Classroom</label>
                  <select
                    value={editRoomId}
                    onChange={(e) => setEditRoomId(e.target.value ? Number(e.target.value) : '')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Unassigned</option>
                    {classrooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.roomNumber} ({r.capacity} seats · {r.roomType})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Class Type</label>
                  <select
                    value={editClassType}
                    onChange={(e) => setEditClassType(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Lecture">Lecture</option>
                    <option value="Lab">Lab</option>
                    <option value="Seminar">Seminar</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  placeholder="Optional remark"
                />
              </div>

              {/* Live Validation Panel */}
              {validation && (
                <div
                  className={`rounded-lg border p-3.5 text-xs space-y-2 ${
                    validation.valid
                      ? 'bg-[#F0FDF4] border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    {validation.valid ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
                        <span>No scheduling conflicts detected</span>
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="w-4 h-4 text-red-600" />
                        <span>Conflict detected — choose another room or faculty</span>
                      </>
                    )}
                  </div>
                  {validation.conflicts.map((c, idx) => (
                    <p key={idx} className="leading-snug">
                      • {c.message}
                    </p>
                  ))}

                  {!validation.valid && validation.suggestedClassrooms.length > 0 && (
                    <div className="pt-2 border-t border-red-200/70">
                      <p className="font-medium text-slate-800 mb-1.5">
                        Available alternative classrooms:
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {validation.suggestedClassrooms.map((room) => (
                          <button
                            type="button"
                            key={room.id}
                            onClick={() => setEditRoomId(room.id)}
                            className="px-2.5 py-1 bg-white border border-slate-300 hover:border-[#2563EB] text-slate-800 rounded-md cursor-pointer"
                          >
                            {room.roomNumber} ({room.capacity} seats)
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <button
                onClick={handleDeleteSlot}
                disabled={saving}
                className="text-xs font-medium text-red-600 hover:underline cursor-pointer"
              >
                Remove Slot
              </button>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setEditingSlot(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveSlot}
                  disabled={saving || (validation !== null && !validation.valid)}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-blue-300 rounded-lg cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
