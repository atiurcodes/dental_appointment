'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  CalendarCheck2,
  Clock,
  LogOut,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch, AuthUser, getToken, setToken } from '@/lib/api';

interface ClinicShellProps {
  children: (user: AuthUser) => React.ReactNode;
}

export function ClinicShell({ children }: ClinicShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      router.replace('/login');
      return;
    }
    apiFetch<{ user: AuthUser }>('/auth/me')
      .then((res) => setUser(res.user))
      .catch(() => {
        setToken(null);
        router.replace('/login');
      })
      .finally(() => setLoading(false));
  }, [router]);

  function handleLogout() {
    setToken(null);
    router.replace('/login');
  }

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f3f7f4] text-sm text-[#4e635a]">
        Loading clinic workspace...
      </div>
    );
  }

  const navItems = [
    { href: '/', label: 'Day Board', icon: CalendarCheck2, show: true },
    {
      href: '/patients',
      label: 'Patients',
      icon: Users,
      show: user.role === 'RECEPTIONIST',
    },
    { href: '/hours', label: 'Working Hours', icon: Clock, show: true },
  ].filter((n) => n.show);

  return (
    <div className="min-h-screen flex flex-col bg-[#f3f7f4]">
      <header className="sticky top-0 z-30 bg-white border-b border-[#dce7e0]">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/" className="flex items-center gap-2 shrink-0">
              <div className="w-8 h-8 rounded-lg bg-[#1b5e4a] text-white flex items-center justify-center">
                <CalendarCheck2 className="w-4 h-4" />
              </div>
              <span className="font-bold text-sm sm:text-base text-[#13221c] tracking-tight">
                GreenLeaf
              </span>
            </Link>

            <nav className="flex items-center gap-1 ml-1 sm:ml-4 overflow-x-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-1.5 px-2.5 sm:px-3 h-9 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition ${
                      active
                        ? 'bg-[#e6f3ee] text-[#14533f]'
                        : 'text-[#4e635a] hover:bg-[#ebf2ed]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden md:inline-flex items-center px-2 py-1 rounded-md bg-[#ebf2ed] text-[#4e635a] text-[11px] font-medium">
              Asia/Dhaka
            </span>
            <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full bg-[#e6f3ee] text-[#14533f] text-xs font-semibold">
              {user.role === 'RECEPTIONIST'
                ? 'Receptionist'
                : user.displayName ?? 'Dentist'}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="flex items-center gap-1.5 px-2.5 h-9 rounded-lg border border-[#dce7e0] hover:bg-[#ebf2ed] text-xs font-medium text-[#13221c] cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-6 py-4">
        {children(user)}
      </div>
    </div>
  );
}
