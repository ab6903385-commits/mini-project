import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { auth, authFetch, logOut } from './lib/firebase.ts';
import { SignInScreen } from './components/SignInScreen.tsx';
import { Layout } from './components/Layout.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { TimetableGenerator } from './components/TimetableGenerator.tsx';
import { TimetableViewer } from './components/TimetableViewer.tsx';
import { ClassroomManager } from './components/ClassroomManager.tsx';
import { AcademicManager } from './components/AcademicManager.tsx';
import { FacultyDashboard, StudentDashboard } from './components/RoleDashboards.tsx';
import {
  ChangeRequestsPanel,
  NotificationsPanel,
} from './components/NotificationsAndRequests.tsx';
import { ReportsPanel } from './components/ReportsPanel.tsx';
import type { ActivePage, AppRole, AppUser } from './types.ts';

interface ToastState {
  message: string;
  kind: 'success' | 'error';
}

export default function App() {
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [linkedFacultyId, setLinkedFacultyId] = useState<number | null>(null);
  const [linkedBatchId, setLinkedBatchId] = useState<number | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [previewRole, setPreviewRole] = useState<AppRole>('admin');
  const [activePage, setActivePage] = useState<ActivePage>('dashboard');
  const [selectedTimetableId, setSelectedTimetableId] = useState<number | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((message: string, kind: 'success' | 'error' = 'success') => {
    setToast({ message, kind });
    setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
      if (!user) {
        setAppUser(null);
        setProfileError(null);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!fbUser) return;
    let active = true;
    setProfileLoading(true);
    setProfileError(null);

    authFetch('/api/me')
      .then(async (res) => {
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || 'Failed to verify account profile.');
        }
        return res.json();
      })
      .then((json) => {
        if (!active) return;
        setAppUser(json.user);
        setPreviewRole(json.user.role);
        setLinkedFacultyId(json.linkedFaculty?.id ?? null);
        setLinkedBatchId(json.linkedStudent?.batchId ?? null);
        return authFetch('/api/notifications').then((r) => r.json());
      })
      .then((notifs) => {
        if (active && Array.isArray(notifs)) {
          setUnreadCount(notifs.filter((n: { isRead?: boolean }) => !n.isRead).length);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setProfileError(err instanceof Error ? err.message : 'Unable to connect to server.');
        }
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });

    return () => {
      active = false;
    };
  }, [fbUser]);

  const handleNavigate = (page: ActivePage, timetableId?: number) => {
    if (timetableId !== undefined) setSelectedTimetableId(timetableId);
    setActivePage(page);
  };

  if (!authReady || profileLoading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-600">Loading UniSchedule...</p>
        </div>
      </div>
    );
  }

  if (!fbUser) {
    return <SignInScreen />;
  }

  if (profileError || !appUser) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-red-200 rounded-xl p-6 text-center space-y-4">
          <AlertCircle className="w-8 h-8 text-red-600 mx-auto" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">Unable to load account</h2>
            <p className="text-sm text-slate-600 mt-1">{profileError}</p>
          </div>
          <button
            onClick={() => logOut()}
            className="px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  const effectiveRole: AppRole = appUser.role === 'admin' ? previewRole : appUser.role;

  return (
    <Layout
      user={appUser}
      effectiveRole={effectiveRole}
      onChangePreviewRole={(r) => setPreviewRole(r)}
      activePage={activePage}
      onNavigate={(page) => handleNavigate(page)}
      unreadNotifications={unreadCount}
      onSignOut={() => logOut()}
    >
      {activePage === 'dashboard' && effectiveRole === 'admin' && (
        <AdminDashboard onNavigate={handleNavigate} />
      )}
      {activePage === 'dashboard' && effectiveRole === 'faculty' && (
        <FacultyDashboard linkedFacultyId={linkedFacultyId} onToast={showToast} />
      )}
      {activePage === 'dashboard' && effectiveRole === 'student' && (
        <StudentDashboard linkedBatchId={linkedBatchId} onToast={showToast} />
      )}

      {activePage === 'generate' && effectiveRole === 'admin' && (
        <TimetableGenerator onNavigate={handleNavigate} />
      )}
      {activePage === 'timetables' && (
        <TimetableViewer
          role={effectiveRole}
          initialTimetableId={selectedTimetableId}
          onToast={showToast}
        />
      )}
      {activePage === 'classrooms' && (
        <ClassroomManager role={effectiveRole} onToast={showToast} />
      )}
      {activePage === 'academics' && effectiveRole === 'admin' && (
        <AcademicManager onToast={showToast} />
      )}
      {activePage === 'requests' && (
        <ChangeRequestsPanel role={effectiveRole} onToast={showToast} />
      )}
      {activePage === 'notifications' && (
        <NotificationsPanel onUnreadChange={setUnreadCount} onToast={showToast} />
      )}
      {activePage === 'reports' && <ReportsPanel onToast={showToast} />}

      {/* Floating Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl border shadow-lg text-sm font-medium no-print ${
            toast.kind === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-white border-emerald-200 text-slate-900'
          }`}
        >
          {toast.kind === 'error' ? (
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </Layout>
  );
}
