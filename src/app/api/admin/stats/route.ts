import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: Request) {
  try {
    const { phone } = await req.json();
    if (!phone) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const cleanPhone = String(phone).replace(/\D/g, '');
    const { data: requester, error: authErr } = await supabaseAdmin
      .from('users')
      .select('role')
      .eq('phone', cleanPhone)
      .single();

    if (authErr || requester?.role !== 'admin') {
      return NextResponse.json({ error: 'Admin check failed' }, { status: 403 });
    }

    const now = new Date().toISOString();
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const [usersRes, paymentsRes, classesRes] = await Promise.allSettled([
      supabaseAdmin.from('users').select('id, role, created_at, subscription_expires_at'),
      supabaseAdmin.from('payments').select('user_id, amount, status'),
      supabaseAdmin.from('class_sessions').select('*', { count: 'exact', head: true }).gt('expires_at', now),
    ]);

    const users = usersRes.status === 'fulfilled' ? usersRes.value.data || [] : [];
    const payments = paymentsRes.status === 'fulfilled' ? paymentsRes.value.data || [] : [];
    const activeClasses = classesRes.status === 'fulfilled' ? classesRes.value.count || 0 : 0;

    const paidList = payments.filter((p: any) => String(p.status).toUpperCase() === 'SUCCESSFUL');
    const payCountByUser: Record<string, number> = {};
    let totalRevenueXaf = 0, monthlyPlans = 0, annualPlans = 0;

    for (const p of paidList) {
      if (p.user_id) payCountByUser[p.user_id] = (payCountByUser[p.user_id] || 0) + 1;
      const amt = Number(p.amount || 0);
      totalRevenueXaf += amt;
      if (amt >= 2000) annualPlans++;
      else if (amt > 0) monthlyPlans++;
    }

    const students = users.filter((u: any) => u.role !== 'admin');
    let activeTrials = 0, activePaid = 0, expiredUsers = 0, newLast24h = 0;

    for (const u of students) {
      if (u.created_at && u.created_at >= yesterday) newLast24h++;
      const isExpired = !u.subscription_expires_at || u.subscription_expires_at <= now;
      const hasPaid = (payCountByUser[u.id] || 0) > 0;
      if (isExpired) expiredUsers++;
      else if (hasPaid) activePaid++;
      else activeTrials++;
    }

    const repeatRenewals = Object.values(payCountByUser).filter((c) => c >= 2).length;

    return NextResponse.json({
      totalUsers: students.length,
      newLast24h,
      activeTrials,
      activePaid,
      repeatRenewals,
      expiredUsers,
      totalRevenueXaf,
      monthlyPlans,
      annualPlans,
      activeClasses,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Failed to load stats' }, { status: 500 });
  }
}
