import React, { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { AlertTriangle, ArrowRight, CheckCircle2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { ActivePage, NotificationItem, TimetableSummary } from '../types.ts';

interface DashboardPayload {
  stats: {
    totalStudents: number;
    totalFaculty: number;
    totalClassrooms: number;
    totalSubjects: number;
    totalDepartments: number;
    totalScheduledClasses: number;
    availableClassrooms: number;
    occupiedClassrooms: number;
    maintenanceClassrooms: number;
    pendingRequests: number;
    conflictCount: number;
  };
  classroomPie: Array<{ name: string; value: number; color: string }>;
  classroomOccupancy: Array<{
    roomNumber: string;
    roomType: string;
    hoursBooked: number;
    capacity: number;
    utilization: number;
  }>;
  departmentStats: Array<{
    code: string;
    name: string;
    subjects: number;
    faculty: number;
    scheduledClasses: number;
    students: number;
  }>;
  weeklyDistribution: Array<{
    day: string;
    fullDay: string;
    lectures: number;
    labs: number;
    seminars: number;
  }>;
  recentTimetables: TimetableSummary[];
  recentNotifications: NotificationItem[];
  conflicts: Array<{
    id: string;
    type: string;
    severity: string;
    dayOfWeek: string;
    time: string;
    message: string;
  }>;
}

interface AdminDashboardProps {
  onNavigate: (page: ActivePage, timetableId?: number) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onNavigate }) => {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    authFetch('/api/dashboard')
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to fetch dashboard data');
        return res.json();
      })
      .then((json: DashboardPayload) => {
        if (active) setData(json);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-72 bg-slate-200/70 rounded-lg animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />
          <div className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 text-red-700">
        <p className="font-medium">Unable to load dashboard metrics</p>
        <p className="text-sm mt-1 text-red-600">{error}</p>
      </div>
    );
  }

  const kpis = [
    { label: 'Total Students', value: data.stats.totalStudents, sub: 'Enrolled across batches' },
    { label: 'Total Faculty', value: data.stats.totalFaculty, sub: `${data.stats.totalDepartments} departments` },
    { label: 'Total Classrooms', value: data.stats.totalClassrooms, sub: `${data.stats.maintenanceClassrooms} maintenance` },
    { label: 'Total Subjects', value: data.stats.totalSubjects, sub: 'Lectures, labs & seminars' },
    { label: 'Total Departments', value: data.stats.totalDepartments, sub: 'Active academic units' },
    { label: 'Scheduled Classes', value: data.stats.totalScheduledClasses, sub: 'Weekly teaching slots' },
    { label: 'Available Rooms', value: data.stats.availableClassrooms, sub: 'Unassigned for allocation', accent: 'text-[#16A34A]' },
    { label: 'Occupied Rooms', value: data.stats.occupiedClassrooms, sub: 'Active in current timetables', accent: 'text-[#2563EB]' },
  ];

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            University Scheduling Overview
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Live timetable metrics, classroom occupancy, and conflict checks for Academic Year 2026–2027.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={() => onNavigate('timetables')}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            View Timetables
          </button>
          <button
            onClick={() => onNavigate('generate')}
            className="px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            Auto-Generate Schedule
          </button>
        </div>
      </div>

      {/* 8 KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((item) => (
          <div
            key={item.label}
            className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between"
          >
            <p className="text-xs font-medium text-slate-500">{item.label}</p>
            <p
              className={`text-3xl font-semibold font-mono tabular-nums mt-2 tracking-tight ${
                item.accent ?? 'text-slate-900'
              }`}
            >
              {item.value}
            </p>
            <p className="text-xs text-slate-400 mt-1.5">{item.sub}</p>
          </div>
        ))}
      </div>

      {/* Conflict Alert Banner (only if real conflicts exist or clean confirmation) */}
      {data.conflicts.length > 0 ? (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-red-900">
                {data.conflicts.length} scheduling conflict{data.conflicts.length > 1 ? 's' : ''} detected across active timetables
              </p>
              <p className="text-xs text-red-700 mt-0.5">
                {data.conflicts[0].message}
              </p>
            </div>
          </div>
          <button
            onClick={() => onNavigate('reports')}
            className="text-xs font-medium text-red-800 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Review Conflict Audit
          </button>
        </div>
      ) : (
        <div className="bg-[#F0FDF4] border border-emerald-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
            <span>Zero faculty, classroom, or capacity conflicts detected across active schedules.</span>
          </div>
          {data.stats.pendingRequests > 0 && (
            <button
              onClick={() => onNavigate('requests')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              {data.stats.pendingRequests} pending request{data.stats.pendingRequests > 1 ? 's' : ''}
            </button>
          )}
        </div>
      )}

      {/* Charts Row 1: Classroom Occupancy Bar + Available vs Occupied Pie */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Classroom Weekly Occupancy</h2>
              <p className="text-xs text-slate-500 mt-0.5">Hours allocated per room across active timetables</p>
            </div>
            <button
              onClick={() => onNavigate('classrooms')}
              className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer whitespace-nowrap"
            >
              Manage Rooms
            </button>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.classroomOccupancy} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="roomNumber" tick={{ fontSize: 11, fill: '#475569' }} axisLine={{ stroke: '#CBD5E1' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 8,
                    border: '1px solid #E2E8F0',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="hoursBooked" name="Hours Booked / Wk" fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-900">Room Status Split</h2>
            <p className="text-xs text-slate-500 mt-0.5">Occupied vs available inventory</p>
          </div>
          <div className="h-64 flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.classroomPie.filter((p) => p.value > 0)}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="45%"
                  innerRadius={56}
                  outerRadius={84}
                  paddingAngle={2}
                >
                  {data.classroomPie
                    .filter((p) => p.value > 0)
                    .map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }} />
                <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 2: Weekly Distribution + Department Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="mb-5">
            <h2 className="text-base font-semibold text-slate-900">Weekly Timetable Distribution</h2>
            <p className="text-xs text-slate-500 mt-0.5">Lectures, labs, and seminars scheduled by day</p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.weeklyDistribution} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} allowDecimals={false} />
                <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="lectures" stackId="a" name="Lectures" fill="#2563EB" />
                <Bar dataKey="labs" stackId="a" name="Labs" fill="#16A34A" />
                <Bar dataKey="seminars" stackId="a" name="Seminars" fill="#64748B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="mb-5">
            <h2 className="text-base font-semibold text-slate-900">Department-wise Statistics</h2>
            <p className="text-xs text-slate-500 mt-0.5">Subjects, faculty, and scheduled classes per department</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                  <th className="py-2.5 pr-3">Department</th>
                  <th className="py-2.5 px-3 text-right">Subjects</th>
                  <th className="py-2.5 px-3 text-right">Faculty</th>
                  <th className="py-2.5 pl-3 text-right">Classes/Wk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.departmentStats.map((d) => (
                  <tr key={d.code} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-3">
                      <p className="font-medium text-slate-900">{d.name}</p>
                      <p className="text-xs text-slate-500 font-mono">{d.code}</p>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {d.subjects}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {d.faculty}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono tabular-nums font-medium text-[#2563EB]">
                      {d.scheduledClasses}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Bottom Row: Recent Timetables + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900">Recent Timetables</h2>
            <button
              onClick={() => onNavigate('timetables')}
              className="text-xs font-medium text-[#2563EB] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>All Schedules</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {data.recentTimetables.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">No timetables generated yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentTimetables.map((tt) => (
                <button
                  key={tt.id}
                  onClick={() => onNavigate('timetables', tt.id)}
                  className="w-full py-3.5 flex items-center justify-between gap-4 text-left hover:bg-slate-50/70 transition-colors rounded-lg px-2 -mx-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{tt.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      {tt.startHour}–{tt.endHour} · {tt.slotDurationMinutes} min slots ·{' '}
                      <span
                        className={
                          tt.status === 'Published'
                            ? 'text-[#16A34A] font-medium'
                            : tt.status === 'Draft'
                              ? 'text-[#D97706] font-medium'
                              : 'text-slate-500'
                        }
                      >
                        {tt.status}
                      </span>
                    </p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900">Recent Notifications</h2>
            <button
              onClick={() => onNavigate('notifications')}
              className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>
          {data.recentNotifications.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">No notifications recorded.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentNotifications.slice(0, 5).map((n) => (
                <div key={n.id} className="py-3">
                  <p className="text-sm font-medium text-slate-900">{n.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{n.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
