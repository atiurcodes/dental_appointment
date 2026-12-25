'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarCheck2, Lock, Mail, Stethoscope, UserCheck } from 'lucide-react';
import { apiFetch, ApiError, AuthUser, setToken } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await apiFetch<{ accessToken: string; user: AuthUser }>(
        '/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        },
      );
      setToken(data.accessToken);
      router.push('/');
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to sign in. Try again.',
      );
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(demoEmail: string, demoPass: string) {
    setEmail(demoEmail);
    setPassword(demoPass);
    setError(null);
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-[#f3f7f4]">
      <div className="w-full max-w-md bg-white border border-[#dce7e0] rounded-2xl shadow-sm p-6 sm:p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-xl bg-[#1b5e4a] text-white flex items-center justify-center">
            <CalendarCheck2 className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#13221c]">
              GreenLeaf Dental
            </h1>
            <p className="text-xs text-[#4e635a]">
              Clinic Diary &amp; Appointment Desk · Asia/Dhaka
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-[#13221c] mb-1">
              Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#4e635a] absolute left-3 top-3.5" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="reception@greenleaf.clinic"
                className="w-full h-11 pl-9 pr-3 rounded-lg border border-[#dce7e0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#1b5e4a]"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-[#13221c] mb-1">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#4e635a] absolute left-3 top-3.5" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-11 pl-9 pr-3 rounded-lg border border-[#dce7e0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#1b5e4a]"
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="text-sm text-[#991b1b] bg-[#fee2e2] border border-[#fecaca] rounded-lg px-3 py-2"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-lg bg-[#1b5e4a] hover:bg-[#134637] text-white font-medium text-sm transition disabled:opacity-60 cursor-pointer"
          >
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-[#dce7e0]">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#4e635a] mb-2.5">
            Demo Test Accounts (Synthetic)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() =>
                fillDemo('reception@greenleaf.clinic', 'ClinicDemo!2026')
              }
              className="flex items-center gap-2 p-2.5 rounded-lg border border-[#dce7e0] hover:bg-[#ebf2ed] text-left transition cursor-pointer"
            >
              <UserCheck className="w-4 h-4 text-[#1b5e4a] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#13221c]">
                  Receptionist
                </div>
                <div className="text-[11px] text-[#4e635a] truncate">
                  reception@greenleaf.clinic
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                fillDemo('tariq@greenleaf.clinic', 'DentistDemo!2026')
              }
              className="flex items-center gap-2 p-2.5 rounded-lg border border-[#dce7e0] hover:bg-[#ebf2ed] text-left transition cursor-pointer"
            >
              <Stethoscope className="w-4 h-4 text-[#1b5e4a] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#13221c]">
                  Dr. Tariq (Dentist)
                </div>
                <div className="text-[11px] text-[#4e635a] truncate">
                  tariq@greenleaf.clinic
                </div>
              </div>
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
