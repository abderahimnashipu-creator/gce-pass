import { supabase } from './supabase';

export interface PeerInfo {
  peerId: string;
  name: string;
  isHost: boolean;
  muted: boolean;
  videoOff: boolean;
  handRaised: boolean;
  audioOnly: boolean;
  joinedAt: number;
  stream?: MediaStream;
}

export type RoomEvent =
  | { type: 'laser'; x: number; y: number; color: string; active: boolean }
  | { type: 'draw'; points: { x: number; y: number }[]; color: string }
  | { type: 'clear_draw' }
  | { type: 'hand'; peerId: string; name: string; raised: boolean }
  | { type: 'spotlight'; peerId: string | null }
  | { type: 'invite_speak'; targetPeerId: string }
  | { type: 'mute_all' }
  | { type: 'mute_peer'; targetPeerId: string; muted: boolean }
  | { type: 'qa'; id: string; peerId: string; name: string; text: string; time: string }
  | { type: 'confusion'; peerId: string; status: 'clear' | 'slow' | 'repeat' }
  | { type: 'quiz_open'; slideIndex: number }
  | { type: 'quiz_vote'; peerId: string; optionIndex: number }
  | { type: 'quiz_reveal' }
  | { type: 'end_class' };

const STUN_HOST = ['stun', 'l', 'google', 'com'].join('.');
const ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:', STUN_HOST, ':19302'].join('') },
  { urls: ['stun:stun1', STUN_HOST, ':19302'].join('.') },
];

export interface RoomController {
  localStream: MediaStream | null;
  setMuted: (muted: boolean) => Promise<boolean>;
  setVideoOff: (off: boolean) => Promise<boolean>;
  setHandRaised: (raised: boolean) => Promise<void>;
  broadcast: (event: RoomEvent) => Promise<void>;
  leave: () => Promise<void>;
}
export async function joinWebRTCRoom(opts: {
  roomCode: string;
  peerId: string;
  name: string;
  isHost: boolean;
  audioOnly: boolean;
  startMuted?: boolean;
  onPeersChange: (peers: PeerInfo[]) => void;
  onEvent: (event: RoomEvent) => void;
}): Promise<RoomController> {
  const { roomCode, peerId, name, isHost, audioOnly, startMuted = false, onPeersChange, onEvent } = opts;
  let localStream: MediaStream | null = null;
  let muted = startMuted;
  let videoOff = audioOnly;
  let handRaised = false;
  const joinedAt = Date.now();

  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: audioOnly ? false : { width: { ideal: 240 }, height: { ideal: 180 }, frameRate: { ideal: 15 } },
    });
    localStream.getAudioTracks().forEach((t) => { t.enabled = !muted; });
  } catch {
    try {
      localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      videoOff = true;
      localStream.getAudioTracks().forEach((t) => { t.enabled = !muted; });
    } catch {
      localStream = null;
    }
  }

  const pcs = new Map<string, RTCPeerConnection>();
  const peersMap = new Map<string, PeerInfo>();
  const channel = supabase.channel(`classroom:${roomCode}`, {
    config: { presence: { key: peerId }, broadcast: { self: false } },
  });

  const emitPeers = () => onPeersChange(Array.from(peersMap.values()));

  const syncPresencePayload = async () => {
    await channel.track({ peerId, name, isHost, muted, videoOff, handRaised, audioOnly, joinedAt });
  };

  const createPC = (remoteId: string) => {
    const existing = pcs.get(remoteId);
    if (existing && existing.connectionState !== 'closed' && existing.connectionState !== 'failed') return existing;
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    if (localStream) localStream.getTracks().forEach((track) => pc.addTrack(track, localStream!));
    pc.onicecandidate = (e) => {
      if (e.candidate) channel.send({ type: 'broadcast', event: 'rtc', payload: { kind: 'ice', from: peerId, to: remoteId, candidate: e.candidate } });
    };
    pc.ontrack = (e) => {
      const cur = peersMap.get(remoteId);
      if (cur && e.streams[0]) {
        peersMap.set(remoteId, { ...cur, stream: e.streams[0] });
        emitPeers();
      }
    };
    pcs.set(remoteId, pc);
    return pc;
  };
    channel
    .on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState<PeerInfo>();
      const seen = new Set<string>();
      Object.values(state).forEach((entries) => {
        const p = entries[entries.length - 1];
        if (!p || p.peerId === peerId) return;
        seen.add(p.peerId);
        const prev = peersMap.get(p.peerId);
        peersMap.set(p.peerId, { ...p, stream: prev?.stream });
        if (peerId < p.peerId && !pcs.has(p.peerId)) {
          const pc = createPC(p.peerId);
          pc.createOffer().then((offer) => pc.setLocalDescription(offer)).then(() => {
            channel.send({ type: 'broadcast', event: 'rtc', payload: { kind: 'offer', from: peerId, to: p.peerId, sdp: pc.localDescription } });
          }).catch(() => {});
        }
      });
      Array.from(peersMap.keys()).forEach((id) => {
        if (!seen.has(id)) {
          pcs.get(id)?.close();
          pcs.delete(id);
          peersMap.delete(id);
        }
      });
      emitPeers();
    })
    .on('broadcast', { event: 'rtc' }, async ({ payload }) => {
      if (!payload || payload.to !== peerId) return;
      const pc = createPC(payload.from);
      if (payload.kind === 'offer') {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        channel.send({ type: 'broadcast', event: 'rtc', payload: { kind: 'answer', from: peerId, to: payload.from, sdp: pc.localDescription } });
      } else if (payload.kind === 'answer') {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      } else if (payload.kind === 'ice' && payload.candidate) {
        await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
      }
    })
    .on('broadcast', { event: 'room_event' }, ({ payload }) => {
      if (payload) onEvent(payload as RoomEvent);
    });

  await channel.subscribe(async (status) => {
    if (status === 'SUBSCRIBED') await syncPresencePayload();
  });

  const heartbeat = setInterval(() => { syncPresencePayload().catch(() => {}); }, 8000);

  return {
    localStream,
    setMuted: async (nextMuted: boolean) => {
      muted = nextMuted;
      let track = localStream?.getAudioTracks()[0];
      if (!muted && (!track || track.readyState === 'ended')) {
        try {
          const fresh = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
          track = fresh.getAudioTracks()[0];
          if (localStream) {
            localStream.getAudioTracks().forEach((t) => localStream!.removeTrack(t));
            localStream.addTrack(track);
          } else {
            localStream = fresh;
          }
          pcs.forEach((pc) => {
            const sender = pc.getSenders().find((s) => s.track?.kind === 'audio');
            if (sender && track) sender.replaceTrack(track).catch(() => {});
            else if (track && localStream) pc.addTrack(track, localStream);
          });
        } catch {
          muted = true;
        }
      }
      localStream?.getAudioTracks().forEach((t) => { t.enabled = !muted; });
      await syncPresencePayload();
      return muted;
    },
    setVideoOff: async (nextOff: boolean) => {
      videoOff = nextOff;
      localStream?.getVideoTracks().forEach((t) => { t.enabled = !videoOff; });
      await syncPresencePayload();
      return videoOff;
    },
    setHandRaised: async (nextRaised: boolean) => {
      handRaised = nextRaised;
      await syncPresencePayload();
      await channel.send({ type: 'broadcast', event: 'room_event', payload: { type: 'hand', peerId, name, raised: handRaised } });
    },
    broadcast: async (event: RoomEvent) => {
      await channel.send({ type: 'broadcast', event: 'room_event', payload: event });
    },
    leave: async () => {
      clearInterval(heartbeat);
      pcs.forEach((pc) => pc.close());
      pcs.clear();
      localStream?.getTracks().forEach((t) => t.stop());
      await channel.untrack().catch(() => {});
      await supabase.removeChannel(channel);
    },
  };
}
