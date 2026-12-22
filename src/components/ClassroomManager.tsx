import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Search, Trash2, CheckCircle2, XCircle, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { AppRole, Classroom } from '../types.ts';

const ROOM_TYPES = [
  'Regular Classroom',
  'Computer Laboratory',
  'Science Laboratory',
  'Seminar Hall',
  'Auditorium',
] as const;

interface AvailableRoomResult extends Classroom {
  isAvailableForSlot: boolean;
  availabilityNote: string;
}

interface ClassroomManagerProps {
  role: AppRole;
  onToast: (message: string, kind?: 'success' | 'error') => void;
}

export const ClassroomManager: React.FC<ClassroomManagerProps> = ({ role, onToast }) => {
  const [rooms, setRooms] = useState<Classroom[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  // Availability checker state
  const [checkDay, setCheckDay] = useState('Monday');
  const [checkStart, setCheckStart] = useState('10:00');
  const [checkEnd, setCheckEnd] = useState('11:00');
  const [checkCap, setCheckCap] = useState(40);
  const [checkResults, setCheckResults] = useState<AvailableRoomResult[] | null>(null);
  const [checking, setChecking] = useState(false);

  // Add/Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Classroom | null>(null);
  const [roomNumber, setRoomNumber] = useState('');
  const [buildingName, setBuildingName] = useState('');
  const [floor, setFloor] = useState('1st Floor');
  const [capacity, setCapacity] = useState(60);
  const [roomType, setRoomType] = useState<Classroom['roomType']>('Regular Classroom');
  const [equipment, setEquipment] = useState('Projector, Whiteboard, AC');
  const [status, setStatus] = useState<Classroom['status']>('Available');

  const loadRooms = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/classrooms');
      setRooms(await res.json());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRooms();
  }, []);

  const filteredRooms = useMemo(
    () =>
      rooms.filter((r) => {
        const q = search.toLowerCase();
        const matchSearch =
          !q ||
          r.roomNumber.toLowerCase().includes(q) ||
          r.buildingName.toLowerCase().includes(q) ||
          r.equipment.toLowerCase().includes(q);
        const matchType = typeFilter === 'All' || r.roomType === typeFilter;
        const matchStatus = statusFilter === 'All' || r.status === statusFilter;
        return matchSearch && matchType && matchStatus;
      }),
    [rooms, search, typeFilter, statusFilter]
  );

  const runAvailabilityCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setChecking(true);
    try {
      const params = new URLSearchParams({
        dayOfWeek: checkDay,
        startTime: checkStart,
        endTime: checkEnd,
        minCapacity: String(checkCap),
      });
      const res = await authFetch(`/api/classrooms/check-availability?${params}`);
      setCheckResults(await res.json());
    } catch {
      onToast('Availability check failed.', 'error');
    } finally {
      setChecking(false);
    }
  };

  const openAddModal = () => {
    setEditing(null);
    setRoomNumber('');
    setBuildingName('');
    setFloor('1st Floor');
    setCapacity(60);
    setRoomType('Regular Classroom');
    setEquipment('Projector, Whiteboard, AC');
    setStatus('Available');
    setModalOpen(true);
  };

  const openEditModal = (room: Classroom) => {
    setEditing(room);
    setRoomNumber(room.roomNumber);
    setBuildingName(room.buildingName);
    setFloor(room.floor);
    setCapacity(room.capacity);
    setRoomType(room.roomType);
    setEquipment(room.equipment);
    setStatus(room.status);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const url = editing ? `/api/classrooms/${editing.id}` : '/api/classrooms';
      const method = editing ? 'PUT' : 'POST';
      const res = await authFetch(url, {
        method,
        body: JSON.stringify({
          roomNumber,
          buildingName,
          floor,
          capacity: Number(capacity),
          roomType,
          equipment,
          status,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not save classroom');
      setModalOpen(false);
      onToast(editing ? 'Classroom updated.' : 'Classroom added.');
      await loadRooms();
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Save failed.', 'error');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await authFetch(`/api/classrooms/${id}`, { method: 'DELETE' });
      onToast('Classroom removed.');
      await loadRooms();
    } catch {
      onToast('Could not remove classroom.', 'error');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Classrooms & Smart Allocation
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Manage rooms, labs, capacities, and check real-time availability for any time slot.
          </p>
        </div>
        {role === 'admin' && (
          <button
            onClick={openAddModal}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add Classroom</span>
          </button>
        )}
      </div>

      {/* Real-time Availability Checker */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Check Slot Availability</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Find unoccupied classrooms matching minimum seating capacity for an ad-hoc lecture or seminar.
          </p>
        </div>
        <form onSubmit={runAvailabilityCheck} className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Day</label>
            <select
              value={checkDay}
              onChange={(e) => setCheckDay(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Start</label>
            <input
              type="time"
              value={checkStart}
              onChange={(e) => setCheckStart(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">End</label>
            <input
              type="time"
              value={checkEnd}
              onChange={(e) => setCheckEnd(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Min Capacity</label>
            <input
              type="number"
              min={1}
              value={checkCap}
              onChange={(e) => setCheckCap(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={checking}
            className="col-span-2 sm:col-span-1 px-4 py-2 bg-[#16A34A] hover:bg-emerald-700 text-white text-sm font-medium rounded-lg cursor-pointer whitespace-nowrap"
          >
            {checking ? 'Checking...' : 'Find Rooms'}
          </button>
        </form>

        {checkResults && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {checkResults.length === 0 ? (
              <p className="text-xs text-slate-500 col-span-full">
                No classrooms match the requested minimum capacity.
              </p>
            ) : (
              checkResults.map((r) => (
                <div
                  key={r.id}
                  className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
                    r.isAvailableForSlot
                      ? 'bg-[#F0FDF4] border-emerald-200'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  {r.isAvailableForSlot ? (
                    <CheckCircle2 className="w-4 h-4 text-[#16A34A] mt-0.5 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">
                      {r.roomNumber} · {r.capacity} seats
                    </p>
                    <p className="text-slate-600">{r.roomType} · {r.buildingName}</p>
                    <p className={`mt-0.5 ${r.isAvailableForSlot ? 'text-[#15803D]' : 'text-slate-500'}`}>
                      {r.availabilityNote}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Filters & Inventory Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search room number, building, or equipment..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
          >
            <option value="All">All Room Types</option>
            {ROOM_TYPES.map((rt) => (
              <option key={rt} value={rt}>{rt}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
          >
            <option value="All">All Statuses</option>
            <option value="Available">Available</option>
            <option value="Occupied">Occupied</option>
            <option value="Maintenance">Maintenance</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Room</th>
                <th className="py-3 px-4">Building / Floor</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4 text-right">Capacity</th>
                <th className="py-3 px-4 text-right">Hours / Wk</th>
                <th className="py-3 px-4">Status</th>
                {role === 'admin' && <th className="py-3 px-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Loading classrooms...
                  </td>
                </tr>
              ) : filteredRooms.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No classrooms match your current filters.
                  </td>
                </tr>
              ) : (
                filteredRooms.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <p className="font-mono font-semibold text-slate-900">{r.roomNumber}</p>
                      <p className="text-xs text-slate-500 max-w-xs truncate">{r.equipment}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {r.buildingName} · {r.floor}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{r.roomType}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {r.capacity}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#2563EB]">
                      {r.scheduledHours ?? 0}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-xs font-medium ${
                          r.status === 'Available'
                            ? 'text-[#16A34A]'
                            : r.status === 'Maintenance'
                              ? 'text-[#D97706]'
                              : 'text-[#2563EB]'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    {role === 'admin' && (
                      <td className="py-3 px-4 text-right space-x-3 whitespace-nowrap">
                        <button
                          onClick={() => openEditModal(r)}
                          className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => handleDelete(r.id)}
                          className="text-xs font-medium text-red-600 hover:underline inline-flex items-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-lg"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">
                {editing ? 'Edit Classroom' : 'Add Classroom'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Room Number</label>
                <input
                  required
                  value={roomNumber}
                  onChange={(e) => setRoomNumber(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  placeholder="304 or Lab 4"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Capacity</label>
                <input
                  required
                  type="number"
                  min={1}
                  value={capacity}
                  onChange={(e) => setCapacity(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Building Name</label>
                <input
                  required
                  value={buildingName}
                  onChange={(e) => setBuildingName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  placeholder="Turing Block"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Floor</label>
                <input
                  required
                  value={floor}
                  onChange={(e) => setFloor(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Room Type</label>
                <select
                  value={roomType}
                  onChange={(e) => setRoomType(e.target.value as Classroom['roomType'])}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {ROOM_TYPES.map((rt) => (
                    <option key={rt} value={rt}>{rt}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as Classroom['status'])}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Available">Available</option>
                  <option value="Occupied">Occupied</option>
                  <option value="Maintenance">Maintenance</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Available Equipment</label>
              <input
                value={equipment}
                onChange={(e) => setEquipment(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
              >
                {editing ? 'Update Room' : 'Add Room'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
