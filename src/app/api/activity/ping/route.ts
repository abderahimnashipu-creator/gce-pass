import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    const department =
      typeof body?.department === 'string' ? body.department.trim().slice(0, 80) : null;

    if (!phone || !/^\d{9,15}$/.test(phone)) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const { data: user } = await supabaseAdmin
      .from('users')
      .select('phone_number')
      .eq('phone_number', phone)
      .maybeSingle();

    if (!user) {
      return NextResponse.json({ ok: false }, { status: 404 });
    }

    const { error } = await supabaseAdmin.rpc('log_study_heartbeat', {
      p_phone: phone,
      p_department: department || null,
    });

    if (error) {
      return NextResponse.json({ ok: false }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
