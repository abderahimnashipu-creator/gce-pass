'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { isSubscriptionActive } from '@/lib/offlineCache';
import { recordStudyGroupResult } from '@/lib/masteryTracker';
import AntiPiracyWrapper from '@/components/AntiPiracyWrapper';
import {
  ArrowLeft,
  Users,
  Trophy,
  Flag,
  Clock,
  Share2,
  CheckCircle2,
  XCircle,
  Sparkles,
} from 'lucide-react';

interface Player {
  id: string;
  name: string;
  score: number;
  surrendered?: boolean;
  joinedAt: number;
}

interface TurnFeedback {
  playerName: string;
  selectedOption: string;
  correctOption: string;
  isCorrect: boolean;
  explanation: string;
}

function saveMissedQuestionToBank(q: any, subjectTitle: string, selectedAnswer?: string) {
  try {
    const key = 'gce_pass_mistake_bank_v1';
    const raw = localStorage.getItem(key);
    const list = raw ? JSON.parse(raw) : [];
    if (Array.isArray(list) && !list.some((item: any) => item.id === q.id)) {
      list.push({
        id: q.id,
        subjectName: subjectTitle,
        question_text: q.question_text,
        options: {
          A: q.option_a || '',
          B: q.option_b || '',
          C: q.option_c || '',
          D: q.option_d || '',
        },
        selected_answer: selectedAnswer || '',
        static_correct_answer: q.static_correct_answer,
        static_explanation: q.static_explanation || '',
        diagram_url: q.diagram_url ?? null,
        savedAt: Date.now(),
      });
      localStorage.setItem(key, JSON.stringify(list.slice(-300)));
    }
  } catch {}
}
export default function GroupBattlePage() {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [playerName, setPlayerName] = useState('');
  const [lobbyTab, setLobbyTab] = useState<'host' | 'join'>('host');
  const [phase, setPhase] = useState<'lobby' | 'waiting' | 'playing' | 'finished'>('lobby');

  const [eduTypes, setEduTypes] = useState<any[]>([]);
  const [levels, setLevels] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [papers, setPapers] = useState<any[]>([]);
  const [openRooms, setOpenRooms] = useState<any[]>([]);
  const [activeRoomCount, setActiveRoomCount] = useState(0);

  const [selectedEdu, setSelectedEdu] = useState('');
  const [selectedLevel, setSelectedLevel] = useState('');
  const [selectedDept, setSelectedDept] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('');
  const [selectedPaperIds, setSelectedPaperIds] = useState<string[]>([]);
  const [durationMinutes, setDurationMinutes] = useState<number>(15);
  const [isPublicRoom, setIsPublicRoom] = useState(true);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [roomCode, setRoomCode] = useState('');
  const [isHost, setIsHost] = useState(false);
  const [subjectTitle, setSubjectTitle] = useState('');
  const [yearsLabel, setYearsLabel] = useState('');
  const [players, setPlayers] = useState<Player[]>([]);
  const [deck, setDeck] = useState<any[]>([]);
  const [qIndex, setQIndex] = useState(0);
  const [turnIndex, setTurnIndex] = useState(0);
  const [matchSecondsLeft, setMatchSecondsLeft] = useState(900);
  const [turnSecondsLeft, setTurnSecondsLeft] = useState(30);
  const [feedback, setFeedback] = useState<TurnFeedback | null>(null);
  const [revealSecondsLeft, setRevealSecondsLeft] = useState(0);
  const [showSurrenderConfirm, setShowSurrenderConfirm] = useState(false);

  const channelRef = useRef<any>(null);
  const feedbackRef = useRef<TurnFeedback | null>(null);
  const stateRef = useRef({
    players: [] as Player[],
    deck: [] as any[],
    qIndex: 0,
    turnIndex: 0,
    isHost: false,
    roomCode: '',
    phase: 'lobby' as 'lobby' | 'waiting' | 'playing' | 'finished',
    subjectTitle: '',
    userId: '',
  });
      useEffect(() => {
    feedbackRef.current = feedback;
  }, [feedback]);

  useEffect(() => {
    stateRef.current = {
      players,
      deck,
      qIndex,
      turnIndex,
      isHost,
      roomCode,
      phase,
      subjectTitle,
      userId: user?.id || '',
    };
  }, [players, deck, qIndex, turnIndex, isHost, roomCode, phase, subjectTitle, user]);

  const fetchLobbyData = useCallback(async (userId: string) => {
    try {
      const res = await fetch('/api/group-battle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'lobby_data', user_id: userId }),
      });
      const data = await res.json();
      if (res.ok) {
        setEduTypes(data.eduTypes || []);
        setLevels(data.levels || []);
        setDepartments(data.departments || []);
        setSubjects(data.subjects || []);
        setPapers(data.papers || []);
        setOpenRooms(data.openRooms || []);
        setActiveRoomCount(data.activeRoomCount || 0);
      }
    } catch {}
  }, []);

  useEffect(() => {
    const raw = localStorage.getItem('gce_user');
    if (!raw) { router.replace('/'); return; }
    const parsed = JSON.parse(raw);
    if (parsed.role !== 'admin' && !isSubscriptionActive(parsed.subscription_expires_at)) {
      router.replace('/dashboard');
      return;
    }
    setUser(parsed);
    const savedNick = localStorage.getItem('gce_battle_nickname');
    if (savedNick) setPlayerName(savedNick);
    fetchLobbyData(parsed.id);
  }, [router, fetchLobbyData]);

  useEffect(() => {
    return () => {
      if (channelRef.current) supabase.removeChannel(channelRef.current);
    };
  }, []);
                    useEffect(() => {
    if (phase !== 'playing') return;

    window.history.pushState({ battleLock: true }, '', window.location.href);

    const handlePopState = () => {
      window.history.pushState({ battleLock: true }, '', window.location.href);
      setShowSurrenderConfirm(true);
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        setShowSurrenderConfirm(true);
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [phase]);

  const endBattle = useCallback(async (finalPlayers: Player[]) => {
    if (stateRef.current.phase === 'finished') return;
    setPlayers(finalPlayers);
    setPhase('finished');
    setShowSurrenderConfirm(false);
    if (stateRef.current.isHost && stateRef.current.roomCode && stateRef.current.userId) {
      await fetch('/api/group-battle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'finish',
          user_id: stateRef.current.userId,
          room_code: stateRef.current.roomCode,
        }),
      }).catch(() => {});
    }
  }, []);

  function getNextActiveTurn(currentIdx: number, list: Player[]): number {
    if (list.length === 0) return 0;
    for (let step = 1; step <= list.length; step++) {
      const candidate = (currentIdx + step) % list.length;
      if (!list[candidate].surrendered) return candidate;
    }
    return currentIdx;
  }
    function connectToRoomChannel(
    code: string, myId: string, myName: string, hostFlag: boolean,
    initialDeck: any[], durationMins: number, subj: string, yrs: string
  ) {
    if (channelRef.current) supabase.removeChannel(channelRef.current);

    const ch = supabase.channel(`gce-battle-${code}`, {
      config: { presence: { key: myId }, broadcast: { self: true } },
    });

    ch.on('presence', { event: 'sync' }, () => {
      if (stateRef.current.phase !== 'waiting') return;
      const presenceState = ch.presenceState();
      const joined: Player[] = [];
      Object.values(presenceState).forEach((entries: any) => {
        if (Array.isArray(entries) && entries[0]) {
          joined.push({
            id: entries[0].id,
            name: entries[0].name,
            score: 0,
            joinedAt: entries[0].joinedAt || Date.now(),
          });
        }
      });
      joined.sort((a, b) => a.joinedAt - b.joinedAt);
      const capped = joined.slice(0, 5);
      setPlayers(capped);

      if (hostFlag && stateRef.current.userId) {
        fetch('/api/group-battle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'sync_count',
            user_id: stateRef.current.userId,
            room_code: code,
            player_count: capped.length,
          }),
        }).catch(() => {});
      }
    });

    ch.on('broadcast', { event: 'game_start' }, ({ payload }) => {
      setDeck(payload.deck);
      setPlayers(payload.players);
      setSubjectTitle(payload.subjectTitle);
      setYearsLabel(payload.yearsLabel);
      setMatchSecondsLeft(payload.durationMinutes * 60);
      setTurnSecondsLeft(30);
      setQIndex(0);
      setTurnIndex(0);
      setFeedback(null);
      setRevealSecondsLeft(0);
      setPhase('playing');
    });

    ch.on('broadcast', { event: 'turn_result' }, ({ payload }) => {
      setPlayers(payload.players);
      setFeedback(payload.feedback);
      setRevealSecondsLeft(15);
      setTimeout(() => {
        setFeedback(null);
        setRevealSecondsLeft(0);
        if (payload.finished) {
          endBattle(payload.players);
        } else {
          setQIndex(payload.nextQIndex);
          setTurnIndex(payload.nextTurnIndex);
          setTurnSecondsLeft(30);
        }
      }, 12000);
    });
          ch.on('broadcast', { event: 'player_surrender' }, ({ payload }) => {
      setPlayers(payload.players);
      const activeLeft = payload.players.filter((p: Player) => !p.surrendered);
      if (activeLeft.length <= 1) {
        endBattle(payload.players);
      } else if (payload.wasActiveTurn) {
        setTurnIndex(payload.nextTurnIndex);
        setTurnSecondsLeft(30);
      }
    });
    ch.on('presence', { event: 'leave' }, ({ key }) => {
      const s = stateRef.current;
      if (s.phase !== 'playing' || !key) return;
      const leavingIdx = s.players.findIndex((p) => p.id === key && !p.surrendered);
      if (leavingIdx === -1) return;

      const updated = s.players.map((p, idx) =>
        idx === leavingIdx ? { ...p, surrendered: true } : p
      );
      setPlayers(updated);

      const activeLeft = updated.filter((p) => !p.surrendered);
      if (activeLeft.length <= 1) {
        endBattle(updated);
      } else if (leavingIdx === s.turnIndex) {
        setTurnIndex(getNextActiveTurn(s.turnIndex, updated));
        setTurnSecondsLeft(30);
      }
    });
      
    ch.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await ch.track({ id: myId, name: myName, joinedAt: Date.now() });
      }
    });

    channelRef.current = ch;
    setRoomCode(code);
    setIsHost(hostFlag);
    setSubjectTitle(subj);
    setYearsLabel(yrs);
    if (initialDeck.length > 0) setDeck(initialDeck);
    setMatchSecondsLeft(durationMins * 60);
    setPhase('waiting');
  }

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    const cleanName = playerName.trim();
    if (cleanName.length < 2) {
      setError('Enter your name or nickname at the top first!');
      return;
    }
    if (!selectedSubject || selectedPaperIds.length === 0) {
      setError('Select a subject and tap at least 1 year.');
      return;
    }
    setLoading(true);
    setError(null);
    localStorage.setItem('gce_battle_nickname', cleanName);

    const subjObj = subjects.find((s) => s.id === selectedSubject);
    const chosenPapers = papers.filter((p) => selectedPaperIds.includes(p.id));
    const yrsText = chosenPapers
      .map((p) => p.year)
      .sort((a: number, b: number) => a - b)
      .join(', ');
    const title = subjObj ? `${subjObj.name} (${subjObj.code})` : 'GCE Subject';

    try {
      const res = await fetch('/api/group-battle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          user_id: user.id,
          host_name: cleanName,
          subject_title: title,
          years_label: yrsText,
          paper_ids: selectedPaperIds,
          duration_minutes: durationMinutes,
          is_public: isPublicRoom,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not create study room.');
      } else {
        connectToRoomChannel(
          data.room_code, user.id, cleanName, true,
          data.questions, data.duration_minutes, title, yrsText
        );
      }
    } catch {
      setError('Network error. Check your connection.');
    } finally {
      setLoading(false);
    }
  }
    async function handleJoinRoom(codeToJoin: string) {
    if (!user) return;
    const cleanName = playerName.trim();
    const cleanCode = codeToJoin.trim().toUpperCase();
    if (cleanName.length < 2) {
      setError('Enter your name or nickname at the top first!');
      return;
    }
    if (!cleanCode) {
      setError('Enter a Room Code (e.g. GCE-482).');
      return;
    }
    setLoading(true);
    setError(null);
    localStorage.setItem('gce_battle_nickname', cleanName);

    try {
      const res = await fetch('/api/group-battle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'check_room',
          user_id: user.id,
          room_code: cleanCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to join room.');
      } else {
        connectToRoomChannel(
          data.room.room_code, user.id, cleanName, false,
          [], data.room.duration_minutes, data.room.subject_title, data.room.years_label
        );
      }
    } catch {
      setError('Network error. Check your connection.');
    } finally {
      setLoading(false);
    }
  }

  async function handleStartBattle() {
    const minRequired = user?.role === 'admin' ? 1 : 5;
    if (!isHost || players.length < minRequired || !channelRef.current || !user) return;
    setLoading(true);
    await fetch('/api/group-battle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'start',
        user_id: user.id,
        room_code: roomCode,
        duration_minutes: durationMinutes,
      }),
    }).catch(() => {});

    await channelRef.current.send({
      type: 'broadcast',
      event: 'game_start',
      payload: {
        deck,
        players: players.map((p) => ({ ...p, score: 0, surrendered: false })),
        subjectTitle,
        yearsLabel,
        durationMinutes,
      },
    });
    setLoading(false);
  }
    const submitAnswer = useCallback(async (chosenOption: string) => {
    const s = stateRef.current;
    if (s.phase !== 'playing' || !channelRef.current || feedbackRef.current) return;
    const activePlayer = s.players[s.turnIndex];
    const currentQ = s.deck[s.qIndex];
    if (!activePlayer || !currentQ) return;

    const correctOpt = String(currentQ.static_correct_answer || '').trim().toUpperCase();
    const isCorrect = chosenOption === correctOpt;

    if (!isCorrect && activePlayer.id === s.userId && chosenOption !== 'TIMEOUT') {
      saveMissedQuestionToBank(currentQ, s.subjectTitle, chosenOption);
    }

    const updatedPlayers = s.players.map((p, idx) =>
      idx === s.turnIndex ? { ...p, score: p.score + (isCorrect ? 10 : 0) } : p
    );

    const nextQIndex = s.qIndex + 1;
    const finished = nextQIndex >= s.deck.length;
    const nextTurnIndex = getNextActiveTurn(s.turnIndex, updatedPlayers);

    await channelRef.current.send({
      type: 'broadcast',
      event: 'turn_result',
      payload: {
        players: updatedPlayers,
        nextQIndex,
        nextTurnIndex,
        finished,
        feedback: {
          playerName: activePlayer.name,
          selectedOption: chosenOption === 'TIMEOUT' ? 'Time Up' : chosenOption,
          correctOption: correctOpt,
          isCorrect,
          explanation: currentQ.static_explanation || '',
        },
      },
    });
  }, []);

  async function handleSurrender() {
    if (!channelRef.current || !user) return;
    const wasActive = players[turnIndex]?.id === user.id;
    const updated = players.map((p) => (p.id === user.id ? { ...p, surrendered: true } : p));
    const nextTurn = getNextActiveTurn(turnIndex, updated);
    await channelRef.current.send({
      type: 'broadcast',
      event: 'player_surrender',
      payload: { players: updated, wasActiveTurn: wasActive, nextTurnIndex: nextTurn },
    });
    if (channelRef.current) supabase.removeChannel(channelRef.current);
    router.push('/dashboard');
  }

  useEffect(() => {
    if (phase !== 'playing') return;
    const timer = setInterval(() => {
      setMatchSecondsLeft((prev) => {
        if (prev <= 1) { endBattle(stateRef.current.players); return 0; }
        return prev - 1;
      });
      if (feedbackRef.current) {
        setRevealSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0));
        return;
      }
      setTurnSecondsLeft((prev) => {
        if (prev <= 1) {
          const s = stateRef.current;
          const activePlayer = s.players[s.turnIndex];
          if (activePlayer && activePlayer.id === s.userId) {
            submitAnswer('TIMEOUT');
          }
          return 30;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [phase, endBattle, submitAnswer]);
        function shareWhatsAppInvite() {
    const siteUrl = typeof window !== 'undefined' ? window.location.origin : 'https://vercel.app';
    const text = encodeURIComponent(
      `🏆 Join my GCE Study Group on GCE Pass Cameroon!\n\n📚 Subject: ${subjectTitle} (${yearsLabel})\n🔑 Room Code: ${roomCode}\n👥 Need 5 players (${players.length}/5 joined)\n\nOpen Study Group here:\n${siteUrl}/group-battle`
    );
    window.location.href = `whatsapp://send?text=${text}`;
  }

  function shareWhatsAppPodium(ranked: Player[]) {
    const siteUrl = typeof window !== 'undefined' ? window.location.origin : 'https://vercel.app';
    const champion = ranked[0]?.name || 'Champion';
    const lines = ranked
      .map((p, i) => `${i === 0 ? '🏆' : `#${i + 1}`} ${p.name}: ${p.score} pts`)
      .join('\n');
    const text = encodeURIComponent(
      `🏆 GCE Study Group Results — ${subjectTitle}!\n\nChampion: ${champion} 👑\n\n${lines}\n\nJoin next session on GCE Pass:\n${siteUrl}/group-battle`
    );
    window.location.href = `whatsapp://send?text=${text}`;
  }

    const recordedFinishRef = useRef(false);
  useEffect(() => {
    if (phase === 'finished' && !recordedFinishRef.current && user && players.length > 0) {
      recordedFinishRef.current = true;
      const sorted = [...players].sort((a, b) => b.score - a.score);
      const me = players.find((p) => p.id === user.id);
      const topScore = sorted[0]?.score ?? 0;
      const won = Boolean(me && !me.surrendered && me.score === topScore && topScore > 0);
      recordStudyGroupResult(won);
    }
    if (phase === 'lobby') {
      recordedFinishRef.current = false;
    }
  }, [phase, user, players]);

  if (!user) return null;

  const filteredLevels = levels.filter((l) => l.education_type_id === selectedEdu);
  const filteredDepts = departments.filter((d) => d.level_id === selectedLevel);
  const filteredSubjects = subjects.filter((s) => s.department_id === selectedDept);
  const subjectPapers = papers.filter((p) => p.subject_id === selectedSubject);

  const activePlayer = players[turnIndex];
  const isMyTurn = Boolean(activePlayer && activePlayer.id === user.id && !activePlayer.surrendered);
  const currentQuestion = deck[qIndex];
  const sortedLeaderboard = [...players].sort((a, b) => b.score - a.score);
  const mins = String(Math.floor(matchSecondsLeft / 60)).padStart(2, '0');
  const secs = String(matchSecondsLeft % 60).padStart(2, '0');

  return (
    <AntiPiracyWrapper phoneNumber={user.phone_number}>
      <main className="min-h-screen bg-slate-950 text-white px-4 py-6 max-w-2xl mx-auto space-y-5">
        {phase !== 'playing' && (
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => router.push('/dashboard')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-300 hover:text-white"
            >
              <ArrowLeft className="w-4 h-4" /> Dashboard
            </button>
            <span className="text-[11px] font-bold text-teal-400">
              Live Rooms: {activeRoomCount}/100
            </span>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-red-950/70 border border-red-700/70 px-4 py-3 text-xs font-semibold text-red-200">
            {error}
          </div>
        )}
                {phase === 'lobby' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
              <div className="flex items-center gap-2 text-teal-400 font-extrabold text-base">
                <Trophy className="w-5 h-5" /> 5-Player Evening Study Group
              </div>
              <div className="rounded-xl bg-teal-950/40 border border-teal-800/50 p-3 text-xs text-slate-200 space-y-1">
                <div className="font-extrabold text-teal-300">📌 Study Hall Rules:</div>
                <p>5 students per hall • 30s per turn • 15s answer &amp; explanation reveal • Any question you miss is automatically saved to <strong>My Mistake Bank</strong> for revision.</p>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Your Display Name</label>
                <input
                  type="text"
                  maxLength={20}
                  placeholder="Enter your name or nickname..."
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  className="w-full rounded-xl bg-slate-800 border border-slate-700 px-3 py-2.5 text-sm font-bold text-white focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-900 p-1.5 border border-slate-800">
              <button
                type="button"
                onClick={() => { setLobbyTab('host'); setError(null); }}
                className={`py-2.5 text-xs font-extrabold rounded-lg transition ${
                  lobbyTab === 'host' ? 'bg-teal-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                🎯 Host Study Group
              </button>
              <button
                type="button"
                onClick={() => { setLobbyTab('join'); setError(null); }}
                className={`py-2.5 text-xs font-extrabold rounded-lg transition ${
                  lobbyTab === 'join' ? 'bg-teal-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                🔑 Join Friend&apos;s Room
              </button>
            </div>
                              {lobbyTab === 'host' ? (
              <form onSubmit={handleCreateRoom} className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3.5">
                <h2 className="text-sm font-extrabold text-white">Pick Subject &amp; Years to Host</h2>
                <select value={selectedEdu} onChange={(e) => { setSelectedEdu(e.target.value); setSelectedLevel(''); setSelectedDept(''); setSelectedSubject(''); setSelectedPaperIds([]); }} className="w-full rounded-xl bg-slate-800 border border-slate-700 px-3 py-2.5 text-xs text-white">
                  <option value="">🎓 Select Education Type</option>
                  {eduTypes.map((ed) => <option key={ed.id} value={ed.id}>{ed.name}</option>)}
                </select>
                {selectedEdu && (
                  <select value={selectedLevel} onChange={(e) => { setSelectedLevel(e.target.value); setSelectedDept(''); setSelectedSubject(''); setSelectedPaperIds([]); }} className="w-full rounded-xl bg-slate-800 border border-slate-700 px-3 py-2.5 text-xs text-white">
                    <option value="">📊 Select Level</option>
                    {filteredLevels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                )}
                {selectedLevel && (
                  <select value={selectedDept} onChange={(e) => { setSelectedDept(e.target.value); setSelectedSubject(''); setSelectedPaperIds([]); }} className="w-full rounded-xl bg-slate-800 border border-slate-700 px-3 py-2.5 text-xs text-white">
                    <option value="">🏛️ Select Department</option>
                    {filteredDepts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                )}
                {selectedDept && (
                  <select value={selectedSubject} onChange={(e) => { setSelectedSubject(e.target.value); setSelectedPaperIds([]); }} className="w-full rounded-xl bg-slate-800 border border-slate-700 px-3 py-2.5 text-xs text-white">
                    <option value="">📚 Select Subject</option>
                    {filteredSubjects.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}
                  </select>
                )}
                {selectedSubject && (
                  <div className="space-y-2 rounded-xl bg-slate-950 border border-slate-800 p-3">
                    <div className="text-xs font-bold text-teal-300">📅 Tap Years to Mix &amp; Shuffle (Up to 50 Questions):</div>
                    {subjectPapers.length === 0 ? (
                      <div className="text-xs text-slate-400">No Paper 1 exams uploaded for this subject yet.</div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {subjectPapers.map((p) => {
                          const checked = selectedPaperIds.includes(p.id);
                          return (
                            <button key={p.id} type="button" onClick={() => setSelectedPaperIds((prev) => checked ? prev.filter((id) => id !== p.id) : [...prev, p.id])} className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${checked ? 'bg-teal-600 border-teal-400 text-white' : 'bg-slate-800 border-slate-700 text-slate-300'}`}>
                              {checked ? '✓ ' : ''}{p.year}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">Match Timer</label>
                    <select value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))} className="w-full rounded-xl bg-slate-800 border border-slate-700 px-3 py-2.5 text-xs text-white">
                      <option value={10}>10 Minutes</option>
                      <option value={15}>15 Minutes</option>
                      <option value={20}>20 Minutes</option>
                      <option value={30}>30 Minutes</option>
                      <option value={40}>40 Minutes</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">Room Visibility</label>
                    <select value={isPublicRoom ? 'open' : 'private'} onChange={(e) => setIsPublicRoom(e.target.value === 'open')} className="w-full rounded-xl bg-slate-800 border border-slate-700 px-3 py-2.5 text-xs text-white">
                      <option value="open">🌐 Open (Anyone Can Join)</option>
                      <option value="private">🔒 Private (Code Only)</option>
                    </select>
                  </div>
                </div>
                <button type="submit" disabled={loading} className="w-full py-3 rounded-xl bg-teal-600 hover:bg-teal-500 font-extrabold text-sm text-white disabled:opacity-50">
                  {loading ? 'Creating Room...' : 'Create 5-Player Room & Get Code'}
                </button>
              </form>
            ) : (
              <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
                <h2 className="text-sm font-extrabold text-white">Enter Friend&apos;s Room Code</h2>
                <div className="flex gap-2">
                  <input type="text" placeholder="GCE-482" value={joinCodeInput} onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())} className="flex-1 rounded-xl bg-slate-800 border border-slate-700 px-3 py-2.5 text-sm font-bold uppercase text-white focus:outline-none" />
                  <button type="button" disabled={loading} onClick={() => handleJoinRoom(joinCodeInput)} className="rounded-xl bg-teal-600 hover:bg-teal-500 px-4 py-2.5 text-xs font-extrabold text-white disabled:opacity-50">Join Room</button>
                </div>
                {openRooms.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-800">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Open Study Rooms ({openRooms.length})</div>
                    {openRooms.map((r) => (
                      <div key={r.room_code} className="flex items-center justify-between gap-2 rounded-xl bg-slate-950 border border-slate-800 p-3">
                        <div>
                          <div className="text-xs font-bold text-white">{r.subject_title}</div>
                          <div className="text-[11px] text-slate-400">Host: {r.host_name} • {r.years_label} • {r.player_count}/5 players • {r.duration_minutes}m</div>
                        </div>
                        <button type="button" disabled={loading} onClick={() => handleJoinRoom(r.room_code)} className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-bold text-white">Join</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
                              {phase === 'waiting' && (
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-5">
            <div className="text-center space-y-1">
              <div className="text-xs uppercase tracking-wider text-teal-400 font-bold">Share This Room Code</div>
              <div className="text-3xl font-black tracking-widest text-white">{roomCode}</div>
              <div className="text-xs text-slate-400">{subjectTitle} • {yearsLabel} • {durationMinutes} mins</div>
            </div>

            <button
              type="button"
              onClick={shareWhatsAppInvite}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-green-600 hover:bg-green-500 text-xs font-extrabold text-white"
            >
              <Share2 className="w-4 h-4" /> Invite Friends on WhatsApp ({players.length}/5)
            </button>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                <span className="flex items-center gap-1"><Users className="w-4 h-4 text-teal-400" /> Players Joined</span>
                <span>{players.length} / 5 Required</span>
              </div>
              {[0, 1, 2, 3, 4].map((slot) => {
                const p = players[slot];
                return (
                  <div
                    key={slot}
                    className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 border text-xs font-bold ${
                      p ? 'bg-slate-800 border-teal-500/40 text-white' : 'bg-slate-950 border-slate-800 text-slate-500'
                    }`}
                  >
                    <span>{p ? `${slot + 1}. ${p.name}` : `${slot + 1}. Waiting for student...`}</span>
                    {p && <span className="text-teal-400">Ready</span>}
                  </div>
                );
              })}
            </div>

            {isHost ? (
              <button
                type="button"
                disabled={(user?.role === 'admin' ? players.length < 1 : players.length !== 5) || loading}
                onClick={handleStartBattle}
                className="w-full py-3 rounded-xl bg-teal-600 hover:bg-teal-500 font-extrabold text-sm text-white disabled:opacity-40"
              >
                {players.length === 5 || user?.role === 'admin'
                  ? `🔥 Start ${deck.length}-Question Study Group${players.length < 5 ? ' (Admin Solo Test)' : '!'}`
                  : `Waiting for ${5 - players.length} more player(s)...`}
              </button>
            ) : (
              <div className="text-center text-xs text-amber-300 bg-amber-950/40 border border-amber-700/40 p-3 rounded-xl">
                Waiting for Host to start once 5/5 players join...
              </div>
            )}
          </div>
        )}
                {phase === 'playing' && currentQuestion && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-2xl bg-slate-900 border border-slate-800 p-3">
              <div className="flex items-center gap-3 text-xs font-extrabold">
                <span className="flex items-center gap-1 text-amber-300">
                  <Clock className="w-4 h-4" /> {mins}:{secs}
                </span>
                <span className="text-slate-300">Q{qIndex + 1}/{deck.length}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowSurrenderConfirm(true)}
                className="flex items-center gap-1 rounded-xl bg-red-600/20 border border-red-500/50 px-3 py-1.5 text-xs font-extrabold text-red-300"
              >
                <Flag className="w-3.5 h-3.5" /> Surrender
              </button>
            </div>

            {showSurrenderConfirm && (
              <div className="rounded-2xl bg-red-950/90 border border-red-700 p-4 space-y-3">
                <div className="text-xs font-bold text-white">
                  ⚠️ Stay inside the Study Hall! Leaving, refreshing, or minimizing counts as Surrender and you cannot rejoin this match.
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={handleSurrender} className="flex-1 py-2 rounded-xl bg-red-600 text-xs font-extrabold text-white">
                    Yes, Surrender
                  </button>
                  <button type="button" onClick={() => setShowSurrenderConfirm(false)} className="flex-1 py-2 rounded-xl bg-slate-800 text-xs font-bold text-white">
                    Stay in Hall
                  </button>
                </div>
              </div>
            )}

            <div className="flex gap-2 overflow-x-auto pb-1">
              {sortedLeaderboard.map((p, idx) => (
                <div
                  key={p.id}
                  className={`shrink-0 rounded-xl px-3 py-2 border text-xs ${
                    p.id === activePlayer?.id ? 'bg-teal-950/80 border-teal-400 text-white' : 'bg-slate-900 border-slate-800 text-slate-300'
                  }`}
                >
                  <div className="font-extrabold">#{idx + 1} {p.name} {p.surrendered ? '🏳️' : ''}</div>
                  <div className="text-teal-400 font-bold">{p.score} pts</div>
                </div>
              ))}
            </div>
                        <div className={`rounded-2xl p-4 border space-y-4 ${isMyTurn ? 'bg-slate-900 border-teal-500 shadow-lg shadow-teal-950/50' : 'bg-slate-900 border-slate-800'}`}>
              <div className="flex items-center justify-between">
                <span className={`text-xs font-extrabold px-2.5 py-1 rounded-full ${isMyTurn ? 'bg-teal-600 text-white' : 'bg-slate-800 text-amber-300'}`}>
                  {isMyTurn ? '🔥 YOUR TURN!' : `⏳ ${activePlayer?.name}'s Turn`}
                </span>
                <span className="text-xs font-extrabold text-slate-300">
                  {feedback ? `Next in ${revealSecondsLeft}s` : `${turnSecondsLeft}s`}
                </span>
              </div>

              <p className="text-sm font-semibold leading-relaxed text-white">{currentQuestion.question_text}</p>

              <div className="space-y-2">
                {(['A', 'B', 'C', 'D'] as const).map((letter) => {
                  const text = currentQuestion[`option_${letter.toLowerCase()}`];
                  if (!text) return null;
                  const isCorrectOpt = feedback && letter === feedback.correctOption;
                  const isWrongChosen = feedback && !feedback.isCorrect && letter === feedback.selectedOption;
                  const btnStyle = isCorrectOpt
                    ? 'bg-emerald-950/90 border-emerald-400 text-emerald-100'
                    : isWrongChosen
                    ? 'bg-red-950/90 border-red-400 text-red-100'
                    : isMyTurn && !feedback
                    ? 'bg-slate-800 hover:bg-teal-900/50 border-slate-700 hover:border-teal-400 text-white'
                    : 'bg-slate-950 border-slate-800 text-slate-400 opacity-75';
                  return (
                    <button
                      key={letter}
                      type="button"
                      disabled={!isMyTurn || Boolean(feedback)}
                      onClick={() => submitAnswer(letter)}
                      className={`w-full text-left rounded-xl p-3 border text-xs font-medium transition ${btnStyle}`}
                    >
                      <span className="font-extrabold text-teal-400 mr-2">{letter}.</span>
                      {text}
                    </button>
                  );
                })}
              </div>

              {feedback && (
                <div className={`rounded-xl p-3 border text-xs space-y-1 ${feedback.isCorrect ? 'bg-emerald-950/80 border-emerald-500 text-emerald-200' : 'bg-red-950/80 border-red-500 text-red-200'}`}>
                  <div className="flex items-center justify-between gap-2 font-extrabold">
                    <div className="flex items-center gap-1.5">
                      {feedback.isCorrect ? (
                        <><CheckCircle2 className="w-4 h-4 text-emerald-400" /> {feedback.playerName} got +10 pts!</>
                      ) : (
                        <><XCircle className="w-4 h-4 text-red-400" /> {feedback.playerName} chose {feedback.selectedOption} (Answer: {feedback.correctOption})</>
                      )}
                    </div>
                    <span className="text-[11px] opacity-80">{revealSecondsLeft}s</span>
                  </div>
                  {feedback.explanation && <p className="text-slate-200">{feedback.explanation}</p>}
                </div>
              )}
            </div>
          </div>
        )}

        {phase === 'finished' && (
          <div className="rounded-2xl bg-slate-900 border border-amber-500/40 p-5 space-y-5">
            <div className="text-center space-y-1">
              <Sparkles className="w-7 h-7 text-amber-400 mx-auto" />
              <h2 className="text-xl font-black text-white">Study Group Finished!</h2>
              <p className="text-xs text-slate-400">{subjectTitle} • Room closes in 3 mins</p>
            </div>

            <div className="space-y-2.5">
              {sortedLeaderboard.map((p, idx) => (
                <div
                  key={p.id}
                  className={`flex items-center justify-between rounded-xl px-4 py-3 border ${
                    idx === 0 ? 'bg-amber-950/40 border-amber-400 text-white' : 'bg-slate-950 border-slate-800 text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2 font-extrabold text-sm">
                    <span>{idx === 0 ? '🏆' : `#${idx + 1}`}</span>
                    <span>{p.name}</span>
                    {idx === 0 && (
                      <span className="inline-flex items-center gap-1 text-[10px] bg-amber-400 text-slate-950 px-2 py-0.5 rounded-full font-black">
                        <Trophy className="w-3 h-3" /> CHAMPION
                      </span>
                    )}
                    {p.surrendered && <span className="text-[10px] text-red-400">(Surrendered)</span>}
                  </div>
                  <span className="font-black text-teal-400 text-sm">{p.score} pts</span>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => shareWhatsAppPodium(sortedLeaderboard)}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-green-600 hover:bg-green-500 text-xs font-extrabold text-white"
            >
              <Share2 className="w-4 h-4" /> Share 🏆 Podium on WhatsApp
            </button>
          </div>
        )}
      </main>
    </AntiPiracyWrapper>
  );
                      }
