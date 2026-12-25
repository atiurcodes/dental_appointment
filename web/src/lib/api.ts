export type Role = 'RECEPTIONIST' | 'DENTIST';
export type AppointmentStatus =
  | 'BOOKED'
  | 'CHECKED_IN'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW';

export interface AuthUser {
  id: number;
  email: string;
  role: Role;
  dentistId: number | null;
  displayName: string | null;
}

export interface WorkingHour {
  id: number;
  dentistId: number;
  weekday: number;
  startLocal: string;
  endLocal: string;
  breakStartLocal: string | null;
  breakEndLocal: string | null;
}

export interface Dentist {
  id: number;
  displayName: string;
  specialty: string;
  active: boolean;
  workingHours: WorkingHour[];
}

export interface Patient {
  id: number;
  fullName: string;
  phone: string;
  notes: string | null;
}

export interface Treatment {
  id: number;
  name: string;
  durationMinutes: number;
}

export interface Appointment {
  id: number;
  patientId: number;
  dentistId: number;
  treatmentId: number;
  startsAt: string;
  endsAt: string;
  durationMinutesSnapshot: number;
  status: AppointmentStatus;
  cancellationReason: string | null;
  patient: { id: number; fullName: string; phone?: string };
  dentist: { id: number; displayName: string };
  treatment: { id: number; name: string };
}

export interface FreeSlot {
  startLocal: string;
  endLocal: string;
  startsAt: string;
  endsAt: string;
}

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '') ??
  'http://localhost:4000';

const TOKEN_KEY = 'greenleaf_token';

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (typeof window === 'undefined') return;
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401 && typeof window !== 'undefined' && !path.startsWith('/auth/login')) {
    setToken(null);
    window.location.href = '/login';
    throw new ApiError(401, 'Session expired');
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = Array.isArray(body?.message)
      ? body.message.join(', ')
      : (body?.message ?? `Request failed (${res.status})`);
    throw new ApiError(res.status, msg, body?.code);
  }

  return body as T;
}
