import React, { useEffect, useState } from 'react';
import { Trash2, Plus } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type {
  AcademicMeta,
  AppRole,
  AppUser,
  FacultyRecord,
  StudentRecord,
  SubjectRecord,
} from '../types.ts';

type TabKey = 'subjects' | 'faculty' | 'students' | 'departments' | 'users';

interface AcademicManagerProps {
  onToast: (message: string, kind?: 'success' | 'error') => void;
}

export const AcademicManager: React.FC<AcademicManagerProps> = ({ onToast }) => {
  const [tab, setTab] = useState<TabKey>('subjects');
  const [meta, setMeta] = useState<AcademicMeta | null>(null);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [facultyList, setFacultyList] = useState<FacultyRecord[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [usersList, setUsersList] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);

  // Add Subject form
  const [subCode, setSubCode] = useState('');
  const [subName, setSubName] = useState('');
  const [subType, setSubType] = useState<'Lecture' | 'Lab' | 'Seminar'>('Lecture');
  const [subHours, setSubHours] = useState(4);
  const [subCredits, setSubCredits] = useState(4);
  const [subFacultyId, setSubFacultyId] = useState<number | ''>('');
  const [subDeptId, setSubDeptId] = useState(0);
  const [subCourseId, setSubCourseId] = useState(0);
  const [subSemId, setSubSemId] = useState(0);

  // Add Faculty form
  const [facEmpId, setFacEmpId] = useState('');
  const [facName, setFacName] = useState('');
  const [facEmail, setFacEmail] = useState('');
  const [facDeptId, setFacDeptId] = useState(0);
  const [facDesig, setFacDesig] = useState('Assistant Professor');
  const [facMaxHrs, setFacMaxHrs] = useState(20);

  // Add Student form
  const [stuRoll, setStuRoll] = useState('');
  const [stuName, setStuName] = useState('');
  const [stuEmail, setStuEmail] = useState('');
  const [stuBatchId, setStuBatchId] = useState(0);

  // Add Department form
  const [deptCode, setDeptCode] = useState('');
  const [deptName, setDeptName] = useState('');
  const [deptHead, setDeptHead] = useState('');
  const [deptBuilding, setDeptBuilding] = useState('');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [m, s, f, st, u] = await Promise.all([
        authFetch('/api/meta').then((r) => r.json()),
        authFetch('/api/subjects').then((r) => r.json()),
        authFetch('/api/faculty').then((r) => r.json()),
        authFetch('/api/students').then((r) => r.json()),
        authFetch('/api/users').then((r) => r.json()),
      ]);
      setMeta(m);
      setSubjects(s);
      setFacultyList(f);
      setStudents(st);
      setUsersList(u);

      if (!subDeptId && m.departments[0]) setSubDeptId(m.departments[0].id);
      if (!subCourseId && m.courses[0]) setSubCourseId(m.courses[0].id);
      if (!subSemId && m.semesters[0]) setSubSemId(m.semesters[0].id);
      if (!facDeptId && m.departments[0]) setFacDeptId(m.departments[0].id);
      if (!stuBatchId && m.batches[0]) setStuBatchId(m.batches[0].id);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/subjects', {
        method: 'POST',
        body: JSON.stringify({
          code: subCode,
          name: subName,
          departmentId: subDeptId,
          courseId: subCourseId,
          semesterId: subSemId,
          subjectType: subType,
          credits: Number(subCredits),
          hoursPerWeek: Number(subHours),
          sessionDurationSlots: subType === 'Lab' ? 2 : 1,
          assignedFacultyId: subFacultyId === '' ? null : Number(subFacultyId),
          requiresLabType:
            subType === 'Lab'
              ? 'Computer Laboratory'
              : subType === 'Seminar'
                ? 'Seminar Hall'
                : '',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setSubCode('');
      setSubName('');
      onToast('Subject added.');
      await loadAll();
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Failed to add subject.', 'error');
    }
  };

  const handleAddFaculty = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/faculty', {
        method: 'POST',
        body: JSON.stringify({
          employeeId: facEmpId,
          fullName: facName,
          email: facEmail,
          departmentId: facDeptId,
          designation: facDesig,
          maxHoursPerWeek: Number(facMaxHrs),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setFacEmpId('');
      setFacName('');
      setFacEmail('');
      onToast('Faculty member added.');
      await loadAll();
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Failed to add faculty.', 'error');
    }
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const batch = meta?.batches.find((b) => b.id === stuBatchId);
    const course = meta?.courses.find((c) => c.id === batch?.courseId);
    if (!batch || !course) return;
    try {
      const res = await authFetch('/api/students', {
        method: 'POST',
        body: JSON.stringify({
          rollNumber: stuRoll,
          fullName: stuName,
          email: stuEmail,
          departmentId: course.departmentId,
          courseId: course.id,
          semesterId: batch.semesterId,
          batchId: batch.id,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setStuRoll('');
      setStuName('');
      setStuEmail('');
      onToast('Student enrolled.');
      await loadAll();
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Failed to add student.', 'error');
    }
  };

  const handleAddDept = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/departments', {
        method: 'POST',
        body: JSON.stringify({
          code: deptCode,
          name: deptName,
          headName: deptHead,
          building: deptBuilding || 'Main Block',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setDeptCode('');
      setDeptName('');
      setDeptHead('');
      setDeptBuilding('');
      onToast('Department added.');
      await loadAll();
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Failed to add department.', 'error');
    }
  };

  const handleRoleChange = async (userId: number, role: AppRole) => {
    try {
      const res = await authFetch(`/api/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      if (!res.ok) throw new Error('Update failed');
      onToast('User role updated.');
      await loadAll();
    } catch {
      onToast('Could not update user role.', 'error');
    }
  };

  const handleDelete = async (endpoint: string, label: string) => {
    try {
      await authFetch(endpoint, { method: 'DELETE' });
      onToast(`${label} deleted.`);
      await loadAll();
    } catch {
      onToast(`Failed to delete ${label.toLowerCase()}.`, 'error');
    }
  };

  const tabs: Array<{ id: TabKey; label: string }> = [
    { id: 'subjects', label: 'Subjects' },
    { id: 'faculty', label: 'Faculty' },
    { id: 'students', label: 'Students' },
    { id: 'departments', label: 'Departments & Courses' },
    { id: 'users', label: 'User Roles' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Academic Setup</h1>
        <p className="text-sm text-slate-600 mt-1">
          Manage departments, courses, subjects, faculty workload limits, enrolled students, and account permissions.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-xl w-fit">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading || !meta ? (
        <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : (
        <>
          {tab === 'subjects' && (
            <div className="space-y-6">
              <form
                onSubmit={handleAddSubject}
                className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
              >
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Code</label>
                  <input required value={subCode} onChange={(e) => setSubCode(e.target.value)} placeholder="BCA507" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div className="lg:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Subject Name</label>
                  <input required value={subName} onChange={(e) => setSubName(e.target.value)} placeholder="Artificial Intelligence" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Type</label>
                  <select value={subType} onChange={(e) => setSubType(e.target.value as 'Lecture' | 'Lab' | 'Seminar')} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                    <option value="Lecture">Lecture</option>
                    <option value="Lab">Lab</option>
                    <option value="Seminar">Seminar</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Course</label>
                  <select value={subCourseId} onChange={(e) => setSubCourseId(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                    {meta.courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Semester</label>
                  <select value={subSemId} onChange={(e) => setSubSemId(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                    {meta.semesters.map((s) => <option key={s.id} value={s.id}>Sem {s.number}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Faculty</label>
                  <select value={subFacultyId} onChange={(e) => setSubFacultyId(e.target.value ? Number(e.target.value) : '')} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                    <option value="">Unassigned</option>
                    {facultyList.map((f) => <option key={f.id} value={f.id}>{f.fullName}</option>)}
                  </select>
                </div>
                <div className="flex gap-2">
                  <div className="w-20">
                    <label className="block text-xs font-medium text-slate-600 mb-1">Hrs/Wk</label>
                    <input type="number" min={1} max={10} value={subHours} onChange={(e) => setSubHours(Number(e.target.value))} className="w-full px-2 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
                  </div>
                  <div className="w-20">
                    <label className="block text-xs font-medium text-slate-600 mb-1">Credits</label>
                    <input type="number" min={1} max={8} value={subCredits} onChange={(e) => setSubCredits(Number(e.target.value))} className="w-full px-2 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
                  </div>
                  <button type="submit" className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 bg-[#2563EB] text-white text-xs font-medium rounded-lg cursor-pointer self-end h-[38px]">
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </div>
              </form>

              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Code</th>
                      <th className="py-3 px-4">Subject Name</th>
                      <th className="py-3 px-4">Course / Sem</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Faculty</th>
                      <th className="py-3 px-4 text-right">Hrs/Wk</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {subjects.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono font-medium text-[#1D4ED8]">{s.code}</td>
                        <td className="py-3 px-4 font-medium text-slate-900">{s.name}</td>
                        <td className="py-3 px-4 text-slate-600">{s.courseCode} · Sem {s.semesterNumber}</td>
                        <td className="py-3 px-4 text-slate-600">{s.subjectType}</td>
                        <td className="py-3 px-4 text-slate-700">{s.facultyName ?? 'Unassigned'}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{s.hoursPerWeek}</td>
                        <td className="py-3 px-4 text-right">
                          <button onClick={() => handleDelete(`/api/subjects/${s.id}`, 'Subject')} className="text-red-600 hover:text-red-800 cursor-pointer">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'faculty' && (
            <div className="space-y-6">
              <form onSubmit={handleAddFaculty} className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Emp ID</label>
                  <input required value={facEmpId} onChange={(e) => setFacEmpId(e.target.value)} placeholder="FAC-109" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Full Name</label>
                  <input required value={facName} onChange={(e) => setFacName(e.target.value)} placeholder="Dr. Neha Kapoor" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
                  <input required type="email" value={facEmail} onChange={(e) => setFacEmail(e.target.value)} placeholder="neha@unischedule.edu" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Department</label>
                  <select value={facDeptId} onChange={(e) => setFacDeptId(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                    {meta.departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Designation</label>
                  <input value={facDesig} onChange={(e) => setFacDesig(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div className="flex gap-2">
                  <div className="w-16">
                    <label className="block text-xs font-medium text-slate-600 mb-1">Max</label>
                    <input type="number" min={4} max={36} value={facMaxHrs} onChange={(e) => setFacMaxHrs(Number(e.target.value))} className="w-full px-2 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
                  </div>
                  <button type="submit" className="flex-1 bg-[#2563EB] text-white text-xs font-medium rounded-lg cursor-pointer h-[38px]">Add</button>
                </div>
              </form>

              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">ID</th>
                      <th className="py-3 px-4">Faculty</th>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Designation</th>
                      <th className="py-3 px-4 text-right">Weekly Load</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {facultyList.map((f) => (
                      <tr key={f.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono text-xs text-slate-600">{f.employeeId}</td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900">{f.fullName}</p>
                          <p className="text-xs text-slate-500">{f.email}</p>
                        </td>
                        <td className="py-3 px-4 text-slate-700">{f.departmentCode}</td>
                        <td className="py-3 px-4 text-slate-600">{f.designation}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                          {f.assignedHours ?? 0} / {f.maxHoursPerWeek} hrs
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button onClick={() => handleDelete(`/api/faculty/${f.id}`, 'Faculty')} className="text-red-600 cursor-pointer">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'students' && (
            <div className="space-y-6">
              <form onSubmit={handleAddStudent} className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Roll No</label>
                  <input required value={stuRoll} onChange={(e) => setStuRoll(e.target.value)} placeholder="BCA24-099" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Full Name</label>
                  <input required value={stuName} onChange={(e) => setStuName(e.target.value)} placeholder="Riya Sharma" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
                  <input required type="email" value={stuEmail} onChange={(e) => setStuEmail(e.target.value)} placeholder="riya@student.unischedule.edu" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Batch</label>
                  <select value={stuBatchId} onChange={(e) => setStuBatchId(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                    {meta.batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </div>
                <button type="submit" className="bg-[#2563EB] text-white text-xs font-medium rounded-lg cursor-pointer h-[38px]">Enroll Student</button>
              </form>

              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Roll No</th>
                      <th className="py-3 px-4">Student</th>
                      <th className="py-3 px-4">Course / Sem</th>
                      <th className="py-3 px-4">Batch</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {students.map((st) => (
                      <tr key={st.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono text-xs text-[#1D4ED8]">{st.rollNumber}</td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900">{st.fullName}</p>
                          <p className="text-xs text-slate-500">{st.email}</p>
                        </td>
                        <td className="py-3 px-4 text-slate-700">{st.courseCode} · Sem {st.semesterNumber}</td>
                        <td className="py-3 px-4 text-slate-600">{st.batchName}</td>
                        <td className="py-3 px-4 text-right">
                          <button onClick={() => handleDelete(`/api/students/${st.id}`, 'Student')} className="text-red-600 cursor-pointer">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'departments' && (
            <div className="space-y-6">
              <form onSubmit={handleAddDept} className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Dept Code</label>
                  <input required value={deptCode} onChange={(e) => setDeptCode(e.target.value)} placeholder="PHY" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Name</label>
                  <input required value={deptName} onChange={(e) => setDeptName(e.target.value)} placeholder="Department of Physics" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Head of Dept</label>
                  <input value={deptHead} onChange={(e) => setDeptHead(e.target.value)} placeholder="Dr. A. Sen" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Building</label>
                  <input value={deptBuilding} onChange={(e) => setDeptBuilding(e.target.value)} placeholder="Science Wing" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <button type="submit" className="bg-[#2563EB] text-white text-xs font-medium rounded-lg cursor-pointer h-[38px]">Add Department</button>
              </form>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                    Departments ({meta.departments.length})
                  </div>
                  <div className="divide-y divide-slate-100">
                    {meta.departments.map((d) => (
                      <div key={d.id} className="p-4 flex items-center justify-between">
                        <div>
                          <p className="text-sm font-medium text-slate-900">{d.name}</p>
                          <p className="text-xs text-slate-500 mt-0.5">{d.code} · {d.headName || 'No HOD assigned'} · {d.building}</p>
                        </div>
                        <button onClick={() => handleDelete(`/api/departments/${d.id}`, 'Department')} className="text-red-600 cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                    Student Batches ({meta.batches.length})
                  </div>
                  <div className="divide-y divide-slate-100">
                    {meta.batches.map((b) => (
                      <div key={b.id} className="p-4 flex items-center justify-between">
                        <div>
                          <p className="text-sm font-medium text-slate-900">{b.name}</p>
                          <p className="text-xs text-slate-500 tabular-nums mt-0.5">{b.studentCount} students enrolled</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'users' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Name</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">Assigned Role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {usersList.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-medium text-slate-900">{u.fullName}</td>
                      <td className="py-3 px-4 text-slate-600">{u.email}</td>
                      <td className="py-3 px-4">
                        <select
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.id, e.target.value as AppRole)}
                          className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white capitalize"
                        >
                          <option value="admin">Admin</option>
                          <option value="faculty">Faculty</option>
                          <option value="student">Student</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
};
