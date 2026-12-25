const STUN_HOST = ['stun', 'l', 'google', 'com'].join('.');
const ICE_SERVERS = {
  iceServers: [{ urls: `stun:${STUN_HOST}:19302` }],
};



export class ClassroomWebRTC {
  private pcs = new Map<string, RTCPeerConnection>();
  private myId: string;
  private channel: any;
  private localStream = new MediaStream();
  private onRemoteStream: (peerId: string, stream: MediaStream) => void;
  private onRemoteLeave: (peerId: string) => void;

  constructor(
    myId: string,
    channel: any,
    onRemoteStream: (peerId: string, stream: MediaStream) => void,
    onRemoteLeave: (peerId: string) => void
  ) {
    this.myId = myId;
    this.channel = channel;
    this.onRemoteStream = onRemoteStream;
    this.onRemoteLeave = onRemoteLeave;
  }

  setTrack(kind: 'video' | 'audio', track: MediaStreamTrack | null) {
    this.localStream.getTracks().forEach((t) => {
      if (t.kind === kind) this.localStream.removeTrack(t);
    });
    if (track) this.localStream.addTrack(track);

    this.pcs.forEach(async (pc, peerId) => {
      const sender = pc.getSenders().find((s) => s.track?.kind === kind);
      if (sender) {
        await sender.replaceTrack(track);
      } else if (track) {
        pc.addTrack(track, this.localStream);
        await this.sendOffer(peerId, pc);
      }
    });
  }

  private getOrCreatePC(peerId: string): RTCPeerConnection {
    let pc = this.pcs.get(peerId);
    if (pc) return pc;
    pc = new RTCPeerConnection(ICE_SERVERS);
    this.pcs.set(peerId, pc);

    this.localStream.getTracks().forEach((t) => pc!.addTrack(t, this.localStream));

    pc.ontrack = (e) => {
      const stream = e.streams[0] || new MediaStream([e.track]);
      this.onRemoteStream(peerId, stream);
    };

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.channel?.send({
          type: 'broadcast',
          event: 'webrtc_signal',
          payload: { from: this.myId, to: peerId, candidate: e.candidate },
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc?.connectionState === 'failed' || pc?.connectionState === 'closed') {
        this.removePeer(peerId);
      }
    };
    return pc;
  }

  async connectToPeer(peerId: string) {
    if (peerId === this.myId || this.pcs.has(peerId)) return;
    if (this.myId < peerId) {
      const pc = this.getOrCreatePC(peerId);
      await this.sendOffer(peerId, pc);
    }
  }

  private async sendOffer(peerId: string, pc: RTCPeerConnection) {
    const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
    await pc.setLocalDescription(offer);
    this.channel?.send({
      type: 'broadcast',
      event: 'webrtc_signal',
      payload: { from: this.myId, to: peerId, sdp: pc.localDescription },
    });
  }

  async handleSignal(payload: any) {
    if (!payload || payload.to !== this.myId) return;
    const pc = this.getOrCreatePC(payload.from);
    if (payload.sdp) {
      await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      if (payload.sdp.type === 'offer') {
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.channel?.send({
          type: 'broadcast',
          event: 'webrtc_signal',
          payload: { from: this.myId, to: payload.from, sdp: pc.localDescription },
        });
      }
    } else if (payload.candidate) {
      await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
    }
  }

  removePeer(peerId: string) {
    this.pcs.get(peerId)?.close();
    this.pcs.delete(peerId);
    this.onRemoteLeave(peerId);
  }

  destroy() {
    this.pcs.forEach((pc) => pc.close());
    this.pcs.clear();
  }
}

