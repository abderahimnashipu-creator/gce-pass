import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getServiceSupabase } from '@/lib/supabase';

const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 10 * 60 * 1000; // 10 minutes
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function getRateLimitKey(req: Request, phone: string): string {
  const forwarded = req.headers.get('x-forwarded-for') || '';
  const ip = forwarded.split(',')[0]?.trim() || 'unknown';
  return `${phone}:${ip}`;
}

function checkRateLimit(key: string): { blocked: boolean; minsLeft: number } {
  const now = Date.now();
  if (loginAttempts.size > 500) {
    loginAttempts.forEach((v, k) => {
      if (now > v.resetAt) loginAttempts.delete(k);
    });
  }
  const entry = loginAttempts.get(key);
  if (!entry) return { blocked: false, minsLeft: 0 };
  if (now > entry.resetAt) {
    loginAttempts.delete(key);
    return { blocked: false, minsLeft: 0 };
  }
  if (entry.count >= MAX_ATTEMPTS) {
    return { blocked: true, minsLeft: Math.ceil((entry.resetAt - now) / 60000) };
  }
  return { blocked: false, minsLeft: 0 };
}

function recordFailedAttempt(key: string): number {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(key, { count: 1, resetAt: now + LOCKOUT_MS });
    return MAX_ATTEMPTS - 1;
  }
  entry.count += 1;
  entry.resetAt = now + LOCKOUT_MS;
  return Math.max(0, MAX_ATTEMPTS - entry.count);
}

function normalizeCameroonPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 9 && digits.startsWith('6')) return '237' + digits;
  if (digits.length === 12 && digits.startsWith('2376')) return digits;
  return null;
}

export async function POST(req: Request) {
  try {
    const { phone, pin, deviceId } = await req.json();

    const normalizedPhone = normalizeCameroonPhone(phone || '');
    if (!normalizedPhone || !pin) {
      return NextResponse.json(
        { error: 'Phone number and password are required.' },
        { status: 400 }
      );
    }

    const rateKey = getRateLimitKey(req, normalizedPhone);
    const { blocked, minsLeft } = checkRateLimit(rateKey);
    if (blocked) {
      return NextResponse.json(
        { error: `Too many wrong password attempts. Try again in ${minsLeft} min.` },
        { status: 429 }
      );
    }

    const supabase = getServiceSupabase();
    const { data: user, error } = await supabase
      .from('users')
      .select('*')
      .eq('phone_number', normalizedPhone)
      .maybeSingle();

    if (error || !user) {
      return NextResponse.json(
        { error: 'Account not found. Please sign up first.' },
        { status: 404 }
      );
    }

    const validPin = await bcrypt.compare(pin, user.pin_hash);
    if (!validPin) {
      const left = recordFailedAttempt(rateKey);
      const msg =
        left > 0
          ? `Incorrect password. ${left} attempt${left === 1 ? '' : 's'} left.`
          : 'Too many wrong password attempts. Locked for 10 minutes.';
      return NextResponse.json({ error: msg }, { status: left > 0 ? 401 : 429 });
    }

    loginAttempts.delete(rateKey);

    const devices: string[] = Array.isArray(user.registered_device_ids)
      ? user.registered_device_ids
      : [];

    if (deviceId && !devices.includes(deviceId)) {
      if (devices.length >= 2) {
        return NextResponse.json(
          { error: 'Device limit reached (max 2 devices per account). Use one of your registered phones.' },
          { status: 403 }
        );
      }
      await supabase
        .from('users')
        .update({ registered_device_ids: [...devices, deviceId] })
        .eq('id', user.id);
    }

    return NextResponse.json({
      user: {
        id: user.id,
        phone_number: user.phone_number,
        role: user.role,
        subscription_plan: user.subscription_plan,
        subscription_expires_at: user.subscription_expires_at,
      },
    });
  } catch {
    return NextResponse.json({ error: 'Login failed.' }, { status: 500 });
  }
}
