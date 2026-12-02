import { NextRequest, NextResponse } from 'next/server';
import { getServiceSupabase } from '@/lib/supabase';

const MAX_ACTIVE_ROOMS = 100;

async function verifyActiveUser(supabase: ReturnType<typeof getServiceSupabase>, userId: string) {
  const { data: user, error } = await supabase
    .from('users')
    .select('id, role, subscription_expires_at')
    .eq('id', userId)
    .single();

  if (error || !user) return null;
  const isActive =
    user.role === 'admin' ||
    (user.subscription_expires_at &&
      new Date(user.subscription_expires_at).getTime() > Date.now());
  return isActive ? user : null;
}

async function cleanupExpiredData(supabase: ReturnType<typeof getServiceSupabase>) {
  const nowIso = new Date().toISOString();
  const sevenDaysAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  await Promise.all([
    supabase.from('active_battles').delete().lt('expires_at', nowIso),
    supabase.from('battle_history_logs').delete().lt('created_at', sevenDaysAgoIso),
  ]);
}

function generateRoomCode(): string {
  const num = Math.floor(100 + Math.random() * 900);
  return `GCE-${num}`;
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, user_id } = body;

    if (!user_id || !action) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const supabase = getServiceSupabase();
    const validUser = await verifyActiveUser(supabase, user_id);
    if (!validUser) {
      return NextResponse.json({ error: 'Active subscription required' }, { status: 403 });
    }

    await cleanupExpiredData(supabase);

    // 1. Fetch Paper 1 catalog & open waiting rooms
    if (action === 'lobby_data') {
      const [levelsRes, deptsRes, subjectsRes, papersRes, roomsRes] = await Promise.all([
        supabase.from('levels').select('id, name, education_type').order('name'),
        supabase.from('departments').select('id, name, level_id').order('name'),
        supabase.from('subjects').select('id, name, code, department_id').order('name'),
        supabase
          .from('papers')
          .select('id, subject_id, year, paper_number')
          .eq('paper_number', 1)
          .order('year', { ascending: false }),
        supabase
          .from('active_battles')
          .select('room_code, host_name, subject_title, years_label, player_count, duration_minutes')
          .eq('is_public', true)
          .eq('status', 'waiting')
          .lt('player_count', 5)
          .order('created_at', { ascending: false })
          .limit(30),
      ]);

      const { count: totalActiveCount } = await supabase
        .from('active_battles')
        .select('room_code', { count: 'exact', head: true });

      return NextResponse.json({
        levels: levelsRes.data || [],
        departments: deptsRes.data || [],
        subjects: subjectsRes.data || [],
        papers: papersRes.data || [],
        openRooms: roomsRes.data || [],
        activeRoomCount: totalActiveCount || 0,
        maxRooms: MAX_ACTIVE_ROOMS,
      });
    }
        // 2. Host creates a new 5-player room & fetches 50 shuffled multi-year questions
    if (action === 'create') {
      const { host_name, subject_title, years_label, paper_ids, duration_minutes, is_public } = body;
      if (!host_name || !Array.isArray(paper_ids) || paper_ids.length === 0) {
        return NextResponse.json({ error: 'Select a subject and at least 1 year.' }, { status: 400 });
      }

      const { count } = await supabase
        .from('active_battles')
        .select('room_code', { count: 'exact', head: true });

      if ((count || 0) >= MAX_ACTIVE_ROOMS) {
        return NextResponse.json(
          { error: 'Evening Study Hall is full (100/100 live battles). Join an Open Room or try in 2 mins!' },
          { status: 429 }
        );
      }

      const { data: rawQuestions, error: qErr } = await supabase
        .from('questions')
        .select('*')
        .in('paper_id', paper_ids);

      if (qErr) throw qErr;
      if (!rawQuestions || rawQuestions.length === 0) {
        return NextResponse.json({ error: 'No questions found for selected years.' }, { status: 404 });
      }

      const deck = shuffleArray(rawQuestions).slice(0, 50);
      const safeDuration = [10, 15, 20].includes(Number(duration_minutes)) ? Number(duration_minutes) : 15;
      const expiresAt = new Date(Date.now() + (safeDuration + 10) * 60 * 1000).toISOString();

      let roomCode = generateRoomCode();
      for (let i = 0; i < 5; i++) {
        const { data: existing } = await supabase
          .from('active_battles')
          .select('room_code')
          .eq('room_code', roomCode)
          .maybeSingle();
        if (!existing) break;
        roomCode = generateRoomCode();
      }

      const { error: insErr } = await supabase.from('active_battles').insert({
        room_code: roomCode,
        host_name: String(host_name).trim().slice(0, 20),
        subject_title: String(subject_title).slice(0, 60),
        years_label: String(years_label).slice(0, 40),
        is_public: Boolean(is_public),
        player_count: 1,
        status: 'waiting',
        duration_minutes: safeDuration,
        expires_at: expiresAt,
      });

      if (insErr) throw insErr;
      return NextResponse.json({ room_code: roomCode, duration_minutes: safeDuration, questions: deck });
    }

    // 3. Validate room before joining / sync player count / start / finish (3-min cleanup)
    if (action === 'check_room') {
      const code = String(body.room_code || '').trim().toUpperCase();
      const { data: room } = await supabase
        .from('active_battles')
        .select('*')
        .eq('room_code', code)
        .maybeSingle();

      if (!room) return NextResponse.json({ error: 'Room not found or expired.' }, { status: 404 });
      if (room.status !== 'waiting') return NextResponse.json({ error: 'Battle already started!' }, { status: 400 });
      if (room.player_count >= 5) return NextResponse.json({ error: 'Room is already full (5/5).' }, { status: 400 });
      return NextResponse.json({ room });
    }

    if (action === 'sync_count') {
      const code = String(body.room_code || '').trim().toUpperCase();
      const count = Math.min(5, Math.max(1, Number(body.player_count) || 1));
      await supabase.from('active_battles').update({ player_count: count }).eq('room_code', code);
      return NextResponse.json({ ok: true });
    }

    if (action === 'start') {
      const code = String(body.room_code || '').trim().toUpperCase();
      const duration = Number(body.duration_minutes) || 15;
      const expiresAt = new Date(Date.now() + (duration + 3) * 60 * 1000).toISOString();
      await Promise.all([
        supabase
          .from('active_battles')
          .update({ status: 'playing', player_count: 5, expires_at: expiresAt })
          .eq('room_code', code),
        supabase.from('battle_history_logs').insert({}),
      ]);
      return NextResponse.json({ ok: true });
    }

    if (action === 'finish') {
      const code = String(body.room_code || '').trim().toUpperCase();
      const threeMinsFromNow = new Date(Date.now() + 3 * 60 * 1000).toISOString();
      await supabase
        .from('active_battles')
        .update({ status: 'finished', expires_at: threeMinsFromNow })
        .eq('room_code', code);
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
        }
        
