import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, CalendarPlus, ArrowRight } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type {
  AcademicMeta,
  ActivePage,
  Classroom,
  SubjectRecord,
} from '../types.ts';

const ALL_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

interface GenerationResponse {
  timetable: { id: number; title: string };
  summary: {
    totalSessionsPlaced: number;
    totalBreakSlots: number;
    conflictCount: number;
    utilizationPercent: number;
  };
  conflicts: Array<{
    subjectId: number;
    subjectCode: string;
    subjectName: string;
    reason: string;
    suggestions: string[];
  }>;
}

interface TimetableGeneratorProps {
  onNavigate: (page: ActivePage, timetableId?: number) => void;
}

export const TimetableGenerator: React.FC<TimetableGeneratorProps> = ({ onNavigate }) => {
  const [meta, setMeta] = useState<AcademicMeta | null>(null);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GenerationResponse | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [departmentId, setDepartmentId] = useState<number>(0);
  const [courseId, setCourseId] = useState<number>(0);
  const [semesterId, setSemesterId] = useState<number>(0);
  const [academicYearId, setAcademicYearId] = useState<number>(0);
  const [batchId, setBatchId] = useState<number>(0);
  const [workingDays, setWorkingDays] = useState<string[]>([
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
  ]);
  const [startHour, setStartHour] = useState('09:00');
  const [endHour, setEndHour] = useState('16:00');
  const [slotDurationMinutes, setSlotDurationMinutes] = useState(60);
  const [lunchBreakSlot, setLunchBreakSlot] = useState(3);
  const [shortBreakSlot, setShortBreakSlot] = useState(-1);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<number[]>([]);
  const [selectedClassroomIds, setSelectedClassroomIds] = useState<number[]>([]);

  useEffect(() => {
    Promise.all([
      authFetch('/api/meta').then((r) => r.json()),
      authFetch('/api/subjects').then((r) => r.json()),
      authFetch('/api/classrooms').then((r) => r.json()),
    ])
      .then(([m, s, c]: [AcademicMeta, SubjectRecord[], Classroom[]]) => {
        setMeta(m);
        setSubjects(s);
        setClassrooms(c);

        const defaultDept = m.departments[0];
        const defaultYear = m.academicYears.find((y) => y.isCurrent) ?? m.academicYears[0];
        const defaultCourse = m.courses.find((co) => co.departmentId === defaultDept?.id) ?? m.courses[0];
        const defaultBatch = m.batches.find((b) => b.courseId === defaultCourse?.id) ?? m.batches[0];
        const defaultSem =
          m.semesters.find((se) => se.id === defaultBatch?.semesterId) ?? m.semesters[0];

        if (defaultDept) setDepartmentId(defaultDept.id);
        if (defaultYear) setAcademicYearId(defaultYear.id);
        if (defaultCourse) setCourseId(defaultCourse.id);
        if (defaultSem) setSemesterId(defaultSem.id);
        if (defaultBatch) {
          setBatchId(defaultBatch.id);
          setTitle(`${defaultBatch.name} (${defaultYear?.name ?? '2026-27'})`);
        }

        const usableRooms = c.filter((r) => r.status !== 'Maintenance').map((r) => r.id);
        setSelectedClassroomIds(usableRooms);
      })
      .catch(() => setError('Failed to load scheduling setup data.'))
      .finally(() => setLoading(false));
  }, []);

  const filteredCourses = useMemo(
    () => meta?.courses.filter((c) => c.departmentId === departmentId) ?? [],
    [meta, departmentId]
  );

  const filteredBatches = useMemo(
    () =>
      meta?.batches.filter((b) => b.courseId === courseId && b.semesterId === semesterId) ?? [],
    [meta, courseId, semesterId]
  );

  const filteredSubjects = useMemo(
    () => subjects.filter((s) => s.courseId === courseId && s.semesterId === semesterId),
    [subjects, courseId, semesterId]
  );

  useEffect(() => {
    setSelectedSubjectIds(filteredSubjects.map((s) => s.id));
  }, [filteredSubjects]);

  useEffect(() => {
    if (filteredBatches.length > 0 && !filteredBatches.some((b) => b.id === batchId)) {
      const next = filteredBatches[0];
      setBatchId(next.id);
      const yr = meta?.academicYears.find((y) => y.id === academicYearId);
      setTitle(`${next.name} (${yr?.name ?? ''})`);
    }
  }, [filteredBatches, batchId, meta, academicYearId]);

  const timeWindowsPreview = useMemo(() => {
    const [sh, sm] = startHour.split(':').map(Number);
    const [eh, em] = endHour.split(':').map(Number);
    let cur = (sh || 9) * 60 + (sm || 0);
    const end = (eh || 16) * 60 + (em || 0);
    const arr: Array<{ idx: number; label: string }> = [];
    let i = 0;
    while (cur + slotDurationMinutes <= end && i < 12) {
      const s = `${String(Math.floor(cur / 60)).padStart(2, '0')}:${String(cur % 60).padStart(2, '0')}`;
      const e = `${String(Math.floor((cur + slotDurationMinutes) / 60)).padStart(2, '0')}:${String((cur + slotDurationMinutes) % 60).padStart(2, '0')}`;
      arr.push({ idx: i, label: `${s}–${e}` });
      cur += slotDurationMinutes;
      i++;
    }
    return arr;
  }, [startHour, endHour, slotDurationMinutes]);

  const toggleDay = (day: string) => {
    setWorkingDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const toggleSubject = (id: number) => {
    setSelectedSubjectIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleRoom = (id: number) => {
    setSelectedClassroomIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);

    if (!title.trim()) return setError('Please enter a timetable title.');
    if (!batchId) return setError('Please select a student batch.');
    if (workingDays.length === 0) return setError('Select at least one working day.');
    if (selectedSubjectIds.length === 0) return setError('Select at least one subject to schedule.');
    if (selectedClassroomIds.length === 0) return setError('Select at least one classroom.');

    setSubmitting(true);
    try {
      const res = await authFetch('/api/timetables/generate', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          departmentId,
          courseId,
          semesterId,
          academicYearId,
          batchId,
          subjectIds: selectedSubjectIds,
          classroomIds: selectedClassroomIds,
          workingDays: ALL_DAYS.filter((d) => workingDays.includes(d)),
          startHour,
          endHour,
          slotDurationMinutes,
          lunchBreakSlot,
          shortBreakSlot,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Timetable generation failed.');
      setResult(json);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to generate timetable.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || !meta) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 animate-pulse h-96" />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
          Automatic Timetable Generator
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Configure department, batch, working hours, breaks, subjects, and rooms. The constraint solver automatically prevents faculty, room, and batch overlaps.
        </p>
      </div>

      {/* Generation Result Banner */}
      {result && (
        <div
          className={`rounded-xl border p-5 ${
            result.conflicts.length === 0
              ? 'bg-[#F0FDF4] border-emerald-200'
              : 'bg-amber-50 border-amber-200'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              {result.conflicts.length === 0 ? (
                <CheckCircle2 className="w-5 h-5 text-[#16A34A] mt-0.5 shrink-0" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-[#D97706] mt-0.5 shrink-0" />
              )}
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {result.timetable.title}
                </h2>
                <p className="text-sm text-slate-700 mt-0.5 tabular-nums">
                  Placed {result.summary.totalSessionsPlaced} class slots ·{' '}
                  {result.summary.totalBreakSlots} break slots ·{' '}
                  {result.summary.utilizationPercent}% week utilization ·{' '}
                  {result.summary.conflictCount} conflict{result.summary.conflictCount === 1 ? '' : 's'}
                </p>
              </div>
            </div>
            <button
              onClick={() => onNavigate('timetables', result.timetable.id)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Open Timetable Grid</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {result.conflicts.length > 0 && (
            <div className="mt-4 pt-4 border-t border-amber-200/80 space-y-2.5">
              <p className="text-xs font-semibold text-amber-900">
                Unplaced Sessions & Suggested Fixes
              </p>
              {result.conflicts.map((c, idx) => (
                <div key={idx} className="bg-white/90 border border-amber-200 rounded-lg p-3 text-xs">
                  <p className="font-semibold text-slate-900">
                    {c.subjectCode} — {c.subjectName}
                  </p>
                  <p className="text-red-700 mt-0.5">{c.reason}</p>
                  <ul className="list-disc list-inside text-slate-600 mt-1 space-y-0.5">
                    {c.suggestions.map((s, si) => (
                      <li key={si}>{s}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-4 py-3">
          {error}
        </div>
      )}

      <form onSubmit={handleGenerate} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Core Configuration */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <h2 className="text-base font-semibold text-slate-900">Academic Scope</h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Timetable Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., BCA Sem 5 - Section A (Odd 2026-27)"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 focus:border-[#2563EB]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Department
                </label>
                <select
                  value={departmentId}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    setDepartmentId(id);
                    const c = meta.courses.find((co) => co.departmentId === id);
                    if (c) setCourseId(c.id);
                  }}
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {meta.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Academic Year
                </label>
                <select
                  value={academicYearId}
                  onChange={(e) => setAcademicYearId(Number(e.target.value))}
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {meta.academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Course / Program
                </label>
                <select
                  value={courseId}
                  onChange={(e) => setCourseId(Number(e.target.value))}
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {(filteredCourses.length > 0 ? filteredCourses : meta.courses).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Semester
                </label>
                <select
                  value={semesterId}
                  onChange={(e) => setSemesterId(Number(e.target.value))}
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {meta.semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Student Batch
              </label>
              <select
                value={batchId}
                onChange={(e) => setBatchId(Number(e.target.value))}
                className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {(filteredBatches.length > 0 ? filteredBatches : meta.batches).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} — {b.studentCount} students
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Timing & Breaks */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <h2 className="text-base font-semibold text-slate-900">Working Hours & Breaks</h2>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">Working Days</label>
              <div className="flex flex-wrap gap-2">
                {ALL_DAYS.map((day) => {
                  const active = workingDays.includes(day);
                  return (
                    <button
                      type="button"
                      key={day}
                      onClick={() => toggleDay(day)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#EFF6FF] border-[#2563EB] text-[#1D4ED8]'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Start Time</label>
                <input
                  type="time"
                  value={startHour}
                  onChange={(e) => setStartHour(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">End Time</label>
                <input
                  type="time"
                  value={endHour}
                  onChange={(e) => setEndHour(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Class Duration
                </label>
                <select
                  value={slotDurationMinutes}
                  onChange={(e) => setSlotDurationMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value={45}>45 minutes</option>
                  <option value={50}>50 minutes</option>
                  <option value={60}>60 minutes</option>
                  <option value={90}>90 minutes</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Lunch Break Slot
                </label>
                <select
                  value={lunchBreakSlot}
                  onChange={(e) => setLunchBreakSlot(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value={-1}>No Lunch Break</option>
                  {timeWindowsPreview.map((tw) => (
                    <option key={tw.idx} value={tw.idx}>
                      Slot {tw.idx + 1} ({tw.label})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Short Break Slot
                </label>
                <select
                  value={shortBreakSlot}
                  onChange={(e) => setShortBreakSlot(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value={-1}>None</option>
                  {timeWindowsPreview.map((tw) => (
                    <option key={tw.idx} value={tw.idx}>
                      Slot {tw.idx + 1} ({tw.label})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Subjects & Classrooms Checklists */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-semibold text-slate-900">Subjects to Schedule</h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {selectedSubjectIds.length} selected
              </span>
            </div>
            {filteredSubjects.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">
                No subjects configured for this course and semester. Add subjects in Academic Setup first.
              </p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {filteredSubjects.map((s) => (
                  <label
                    key={s.id}
                    className="flex items-start gap-3 p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedSubjectIds.includes(s.id)}
                      onChange={() => toggleSubject(s.id)}
                      className="mt-0.5 rounded border-slate-300 text-[#2563EB]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {s.code} · {s.name}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {s.subjectType} · {s.hoursPerWeek} hrs/wk · {s.facultyName ?? 'Unassigned'}
                      </p>
                    </div>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-semibold text-slate-900">Available Classrooms</h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {selectedClassroomIds.length} selected
              </span>
            </div>
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {classrooms.map((r) => {
                const disabled = r.status === 'Maintenance';
                return (
                  <label
                    key={r.id}
                    className={`flex items-start gap-3 p-2.5 rounded-lg border border-slate-200 ${
                      disabled ? 'opacity-50 bg-slate-50 cursor-not-allowed' : 'hover:bg-slate-50 cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={selectedClassroomIds.includes(r.id)}
                      onChange={() => toggleRoom(r.id)}
                      className="mt-0.5 rounded border-slate-300 text-[#2563EB]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900">
                        {r.roomNumber} · {r.roomType}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                        {r.buildingName} · Capacity {r.capacity} · {r.status}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-blue-300 text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
          >
            <CalendarPlus className="w-4 h-4" />
            <span>{submitting ? 'Generating Optimized Schedule...' : 'Generate Timetable Automatically'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
