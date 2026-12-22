import React, { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { AppRole, ChangeRequestItem, NotificationItem } from '../types.ts';

interface NotificationsPanelProps {
  onUnreadChange: (count: number) => void;
  onToast: (message: string, kind?: 'success' | 'error') => void;
}

export const NotificationsPanel: React.FC<NotificationsPanelProps> = ({
  onUnreadChange,
  onToast,
}) => {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/notifications');
      const data: NotificationItem[] = await res.json();
      setItems(data);
      onUnreadChange(data.filter((n) => !n.isRead).length);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const markAllRead = async () => {
    await authFetch('/api/notifications/read-all', { method: 'POST' });
    onToast('All notifications marked as read.');
    await load();
  };

  const markOneRead = async (id: number) => {
    await authFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Notifications</h1>
          <p className="text-sm text-slate-600 mt-1">
            Timetable publications, classroom changes, faculty updates, and conflict alerts.
          </p>
        </div>
        <button
          onClick={markAllRead}
          className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
        >
          Mark All Read
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-400">Loading notifications...</div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No notifications yet.</div>
        ) : (
          items.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex items-start justify-between gap-4 ${
                n.isRead ? 'bg-white' : 'bg-[#EFF6FF]/40'
              }`}
            >
              <div>
                <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                <p className="text-xs text-slate-600 mt-1">{n.message}</p>
                <p className="text-[11px] text-slate-400 mt-1.5 capitalize tabular-nums">
                  {n.category} · {new Date(n.createdAt).toLocaleString()}
                </p>
              </div>
              {!n.isRead && (
                <button
                  onClick={() => markOneRead(n.id)}
                  className="text-xs font-medium text-[#2563EB] hover:underline whitespace-nowrap cursor-pointer"
                >
                  Mark read
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

interface ChangeRequestsPanelProps {
  role: AppRole;
  onToast: (message: string, kind?: 'success' | 'error') => void;
}

export const ChangeRequestsPanel: React.FC<ChangeRequestsPanelProps> = ({ role, onToast }) => {
  const [requests, setRequests] = useState<ChangeRequestItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/change-requests');
      setRequests(await res.json());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const resolve = async (id: number, status: 'Approved' | 'Rejected') => {
    try {
      const res = await authFetch(`/api/change-requests/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          adminNote: status === 'Approved' ? 'Approved by administration.' : 'Could not accommodate at this time.',
        }),
      });
      if (!res.ok) throw new Error('Update failed');
      onToast(`Request ${status.toLowerCase()}.`);
      await load();
    } catch {
      onToast('Could not update request.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
          Timetable Change Requests
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Review faculty timing changes, room swap requests, substitute notices, and conflict reports.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs font-medium text-slate-500">
              <th className="py-3 px-4">Type</th>
              <th className="py-3 px-4">Requested By</th>
              <th className="py-3 px-4">Day / Details</th>
              <th className="py-3 px-4">Status</th>
              {role === 'admin' && <th className="py-3 px-4 text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-400">Loading requests...</td>
              </tr>
            ) : requests.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-slate-500">
                  No change requests submitted yet.
                </td>
              </tr>
            ) : (
              requests.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                    {r.requestType}
                  </td>
                  <td className="py-3 px-4">
                    <p className="text-slate-900">{r.facultyName ?? r.requesterName ?? 'Faculty'}</p>
                    <p className="text-xs text-slate-500">{r.requesterEmail}</p>
                  </td>
                  <td className="py-3 px-4 max-w-md">
                    <p className="text-slate-800">{r.reason}</p>
                    {r.preferredDay && (
                      <p className="text-xs text-slate-500 mt-0.5">Day: {r.preferredDay}</p>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`text-xs font-semibold ${
                        r.status === 'Approved'
                          ? 'text-[#16A34A]'
                          : r.status === 'Rejected'
                            ? 'text-red-600'
                            : 'text-[#D97706]'
                      }`}
                    >
                      {r.status}
                    </span>
                  </td>
                  {role === 'admin' && (
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      {r.status === 'Pending' && (
                        <>
                          <button
                            onClick={() => resolve(r.id, 'Approved')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#15803D] bg-[#F0FDF4] border border-emerald-200 rounded-md cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            onClick={() => resolve(r.id, 'Rejected')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" /> Reject
                          </button>
                        </>
                      )}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
