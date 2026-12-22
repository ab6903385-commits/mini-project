import React, { useState } from 'react';
import { CalendarDays, CheckCircle2, ShieldCheck, ArrowRight, Building2 } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase.ts';

const HERO_IMAGE = '/src/assets/images/campus_library_hero_1797934092419.jpg';

export const SignInScreen: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  const handleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message.replace(/^Firebase:\s*/i, '')
          : 'Unable to sign in with Google. Please try again.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-5xl bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch shadow-sm">
        {/* Left: Brand & Sign-In */}
        <div className="lg:col-span-7 p-8 sm:p-12 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5 text-slate-900 mb-10">
              <div className="w-9 h-9 rounded-lg bg-[#2563EB] flex items-center justify-center text-white shrink-0">
                <CalendarDays className="w-5 h-5" />
              </div>
              <span className="font-semibold text-xl tracking-tight">UniSchedule</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-semibold text-slate-900 tracking-tight leading-tight mb-4">
              Digital Timetable and Classroom Allocation System
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl mb-8">
              Automate weekly academic scheduling, prevent faculty and room collisions in real time, allocate labs by capacity, and publish downloadable schedules across departments.
            </p>

            <div className="space-y-3.5 mb-10">
              <div className="flex items-start gap-3 text-sm text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-[#16A34A] mt-0.5 shrink-0" />
                <span>Constraint-based timetable generation with lunch breaks and multi-slot labs</span>
              </div>
              <div className="flex items-start gap-3 text-sm text-slate-700">
                <Building2 className="w-4 h-4 text-[#2563EB] mt-0.5 shrink-0" />
                <span>Smart classroom allocation checking capacity, room type, and live occupancy</span>
              </div>
              <div className="flex items-start gap-3 text-sm text-slate-700">
                <ShieldCheck className="w-4 h-4 text-slate-600 mt-0.5 shrink-0" />
                <span>Role-based Admin, Faculty, and Student workspaces with PDF and Excel exports</span>
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-slate-100">
            <button
              onClick={handleSignIn}
              disabled={loading}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-6 py-3 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-blue-300 text-white font-medium text-sm rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>{loading ? 'Signing in...' : 'Sign in with Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {error && (
              <p className="mt-3 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2">
                {error}
              </p>
            )}

            <p className="mt-4 text-xs text-slate-500">
              Use your university or registered Google account to access your assigned dashboard.
            </p>
          </div>
        </div>

        {/* Right: Architectural Campus Visual */}
        <div className="lg:col-span-5 relative min-h-[260px] lg:min-h-full bg-slate-100">
          {!imgError ? (
            <img
              src={HERO_IMAGE}
              alt="Bright modern university academic hall with pale oak study tables"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-blue-50 via-slate-50 to-emerald-50 p-8 text-center">
              <Building2 className="w-12 h-12 text-[#2563EB] mb-3" />
              <p className="text-sm font-medium text-slate-700">Academic Operations Suite</p>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-900/70 via-slate-900/10 to-transparent flex flex-col justify-end p-7">
            <p className="text-xs font-medium text-blue-100 mb-1">Academic Year 2026–2027</p>
            <p className="text-sm text-white/95 leading-snug">
              Centralized scheduling across Computer Applications, IT, Management, and Mathematics.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
