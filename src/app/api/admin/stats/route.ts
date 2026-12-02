import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: Request) {
  try {
    const { adminUserId } = await req.json();
    if (!adminUserId) return NextResponse.json({ error: 'Missing admin ID' }, { status: 401 });

    const { data: requester, error: authErr } = await supabaseAdmin
      .from('users')
      .select('role')
      .eq('id', adminUserId)
      .single();

    if (authErr || requester?.role !== 'admin') {
      return NextResponse.json({ error: 'Admin check failed' }, { status: 403 });
    }

    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const t24h = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
    const t48h = new Date(nowMs - 48 * 60 * 60 * 1000).toISOString();
    const t7d = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();

    await Promise.allSettled([
      supabaseAdmin.from('active_battles').delete().lt('expires_at', now),
      supabaseAdmin.from('battle_history_logs').delete().lt('created_at', t7d),
    ]);

    const [usersRes, paymentsRes, classesRes, liveGroupsRes, groups24hRes, groups7dRes] = await Promise.allSettled([
      supabaseAdmin.from('users').select('id, role, created_at, subscription_expires_at'),
      supabaseAdmin.from('payments').select('user_id, amount, status, created_at'),
      supabaseAdmin.from('class_sessions').select('*', { count: 'exact', head: true }).gt('expires_at', now),
      supabaseAdmin.from('active_battles').select('room_code', { count: 'exact', head: true }).gt('expires_at', now),
      supabaseAdmin.from('battle_history_logs').select('id', { count: 'exact', head: true }).gte('created_at', t24h),
      supabaseAdmin.from('battle_history_logs').select('id', { count: 'exact', head: true }).gte('created_at', t7d),
    ]);
        const users = usersRes.status === 'fulfilled' ? usersRes.value.data || [] : [];
    const payments = paymentsRes.status === 'fulfilled' ? paymentsRes.value.data || [] : [];
    const activeClasses = classesRes.status === 'fulfilled' ? classesRes.value.count || 0 : 0;
    const activeStudyGroups = liveGroupsRes.status === 'fulfilled' ? liveGroupsRes.value.count || 0 : 0;
    const studyGroups24h = groups24hRes.status === 'fulfilled' ? groups24hRes.value.count || 0 : 0;
    const studyGroups7d = groups7dRes.status === 'fulfilled' ? groups7dRes.value.count || 0 : 0;

    const paidList = payments.filter((p: any) => String(p.status).toUpperCase() === 'SUCCESSFUL');
    const payCountByUser: Record<string, number> = {};
    let totalRevenueXaf = 0, rev24h = 0, rev48h = 0, rev7d = 0, monthlyPlans = 0, annualPlans = 0;

    for (const p of paidList) {
      if (p.user_id) payCountByUser[p.user_id] = (payCountByUser[p.user_id] || 0) + 1;
      const amt = Number(p.amount || 0);
      totalRevenueXaf += amt;
      if (p.created_at >= t24h) rev24h += amt;
      if (p.created_at >= t48h) rev48h += amt;
      if (p.created_at >= t7d) rev7d += amt;
      if (amt >= 2000) annualPlans++;
      else if (amt > 0) monthlyPlans++;
    }

    const students = users.filter((u: any) => u.role !== 'admin');
    let activeTrials = 0, activePaid = 0, expiredUsers = 0, newLast24h = 0;

    for (const u of students) {
      if (u.created_at && u.created_at >= t24h) newLast24h++;
      const isExpired = !u.subscription_expires_at || u.subscription_expires_at <= now;
      const hasPaid = (payCountByUser[u.id] || 0) > 0;
      if (isExpired) expiredUsers++;
      else if (hasPaid) activePaid++;
      else activeTrials++;
    }

    const repeatRenewals = Object.values(payCountByUser).filter((c) => c >= 2).length;
    const conversionRate = students.length ? Math.round((Object.keys(payCountByUser).length / students.length) * 100) : 0;

    return NextResponse.json({
      totalUsers: students.length,
      newLast24h,
      activeTrials,
      activePaid,
      repeatRenewals,
      expiredUsers,
      conversionRate,
      totalRevenueXaf,
      rev24h,
      rev48h,
      rev7d,
      monthlyPlans,
      annualPlans,
      activeClasses,
      activeStudyGroups,
      studyGroups24h,
      studyGroups7d,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Failed to load stats' }, { status: 500 });
  }
}
