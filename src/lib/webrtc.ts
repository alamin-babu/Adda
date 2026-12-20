import {
  computeSafetyCode,
  decryptJson,
  deriveSharedAesKey,
  encryptJson,
  type EncryptedBlob,
} from './crypto';
import type { SignalingChannel } from './signaling';
import type { CallMode, MessageReplyPreview, PeerConnectionState } from '@/types/talk';

const CHUNK_SIZE = 16 * 1024; // 16KB safe WebRTC DataChannel chunk size

let cachedIceServers: { servers: RTCIceServer[]; fetchedAt: number } | null = null;
const ICE_CACHE_TTL_MS = 10 * 60_000;

export async function prefetchIceServers(): Promise<RTCIceServer[]> {
  if (
    cachedIceServers &&
    Date.now() - cachedIceServers.fetchedAt < ICE_CACHE_TTL_MS
  ) {
    return cachedIceServers.servers;
  }
  try {
    const res = await fetch('/api/turn-credentials');
    if (res.ok) {
      const data = (await res.json()) as { iceServers?: RTCIceServer[] };
      if (data.iceServers && data.iceServers.length > 0) {
        cachedIceServers = {
          servers: data.iceServers,
          fetchedAt: Date.now(),
        };
        return data.iceServers;
      }
    }
  } catch {
    // Fallback to default STUN
  }
  return [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];
}

type DataPacket =
  | {
      kind: 'text';
      id: string;
      text: string;
      timestamp: number;
      replyTo?: MessageReplyPreview;
    }
  | { kind: 'typing'; isTyping: boolean }
  | { kind: 'media-state'; audioMuted: boolean; videoOff: boolean }
  | { kind: 'seen'; messageIds: string[]; seenAt: number }
  | {
      kind: 'reaction';
      messageId: string;
      emoji: string;
      senderId: string;
      active: boolean;
    }
  | {
      kind: 'photo-chunk';
      transferId: string;
      index: number;
      total: number;
      chunk: string;
      timestamp: number;
    };

interface ManagedPeer {
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  remotePeerId: string;
  info: PeerConnectionState;
  sharedKey: CryptoKey | null;
  pendingIce: RTCIceCandidateInit[];
  makingOffer: boolean;
  polite: boolean;
  relayConnected: boolean;
  relayFallbackTimer?: ReturnType<typeof setTimeout>;
  photoBuffers: Map<string, { chunks: string[]; received: number; total: number; timestamp: number }>;
}

export interface PeerMeta {
  name: string;
  emoji: string;
  color: string;
  photoUrl?: string;
  mode: CallMode;
}

export interface MeshManagerCallbacks {
  onPeersChanged: (peers: PeerConnectionState[]) => void;
  onMessageReceived: (
    fromPeerId: string,
    payload: {
      id: string;
      type: 'text' | 'photo';
      text?: string;
      photoDataUrl?: string;
      timestamp: number;
      replyTo?: MessageReplyPreview;
    }
  ) => void;
  onSeenReceived?: (
    fromPeerId: string,
    messageIds: string[],
    seenAt: number
  ) => void;
  onReactionReceived?: (
    fromPeerId: string,
    payload: {
      messageId: string;
      emoji: string;
      senderId: string;
      active: boolean;
    }
  ) => void;
  onPeerDropped?: (peerId: string, peerName: string) => void;
}

export class MeshPeerManager {
  private peers = new Map<string, ManagedPeer>();
  private localStream: MediaStream | null = null;
  private unsubRelayData: (() => void) | null = null;
  private iceServers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];

  constructor(
    private selfPeerId: string,
    private ecdhKeyPair: CryptoKeyPair | null,
    private localPublicKeyJwk: JsonWebKey | undefined,
    private signaling: SignalingChannel,
    private callbacks: MeshManagerCallbacks,
    private selfMeta?: PeerMeta
  ) {
    this.unsubRelayData = this.signaling.on('e2ee-data', (payload) => {
      if (payload.toPeerId !== this.selfPeerId) return;
      const fromPeerId = payload.fromPeerId as string;
      const managed = this.peers.get(fromPeerId);
      if (!managed || !payload.envelope) return;
      if (!managed.relayConnected && managed.info.status === 'connecting') {
        managed.relayConnected = true;
        managed.info.status = 'connected';
        this.emitPeers();
      }
      void this.decodeAndHandleEnvelope(
        managed,
        payload.envelope as
          | { enc: true; blob: EncryptedBlob }
          | { enc: false; packet: DataPacket }
      );
    });
  }

  hasDirectP2pConnection(): boolean {
    for (const peer of this.peers.values()) {
      if (
        peer.pc.connectionState === 'connected' ||
        peer.dc?.readyState === 'open'
      ) {
        return true;
      }
    }
    return false;
  }

  setSelfMeta(meta: PeerMeta): void {
    this.selfMeta = meta;
  }

  async replaceVideoTrack(newTrack: MediaStreamTrack | null): Promise<void> {
    for (const peer of this.peers.values()) {
      const sender = peer.pc
        .getSenders()
        .find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(newTrack).catch(() => {});
      } else if (newTrack && this.localStream) {
        peer.pc.addTrack(newTrack, this.localStream);
      }
    }
  }

  async loadIceServers(): Promise<void> {
    this.iceServers = await prefetchIceServers();
  }

  setLocalStream(stream: MediaStream | null): void {
    this.localStream = stream;
    for (const peer of this.peers.values()) {
      const senders = peer.pc.getSenders();
      if (stream) {
        for (const track of stream.getTracks()) {
          const existing = senders.find((s) => s.track?.kind === track.kind);
          if (existing) {
            void existing.replaceTrack(track);
          } else {
            peer.pc.addTrack(track, stream);
          }
        }
      } else {
        for (const sender of senders) {
          if (sender.track) {
            peer.pc.removeTrack(sender);
          }
        }
      }
    }
  }

  private emitPeers(): void {
    this.callbacks.onPeersChanged(
      Array.from(this.peers.values()).map((p) => ({ ...p.info }))
    );
  }

  async connectToPeer(opts: {
    remotePeerId: string;
    name: string;
    emoji: string;
    color: string;
    photoUrl?: string;
    mode: CallMode;
    remotePublicKeyJwk?: JsonWebKey;
    initiator: boolean;
  }): Promise<void> {
    const existing = this.peers.get(opts.remotePeerId);
    if (existing) {
      if (opts.name && opts.name !== 'Peer') {
        existing.info.name = opts.name;
        existing.info.emoji = opts.emoji;
        existing.info.color = opts.color;
        existing.info.photoUrl = opts.photoUrl ?? existing.info.photoUrl;
        existing.info.mode = opts.mode;
        this.emitPeers();
      }
      return;
    }

    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const polite = this.selfPeerId > opts.remotePeerId;

    let sharedKey: CryptoKey | null = null;
    let safetyCode: string | undefined;
    if (
      opts.remotePublicKeyJwk &&
      this.ecdhKeyPair &&
      this.localPublicKeyJwk
    ) {
      try {
        sharedKey = await deriveSharedAesKey(
          this.ecdhKeyPair.privateKey,
          opts.remotePublicKeyJwk
        );
        safetyCode = await computeSafetyCode(
          this.localPublicKeyJwk,
          opts.remotePublicKeyJwk
        );
      } catch {
        // Ignore key derivation failure, DTLS still protects transport
      }
    }

    const managed: ManagedPeer = {
      pc,
      dc: null,
      remotePeerId: opts.remotePeerId,
      info: {
        peerId: opts.remotePeerId,
        name: opts.name,
        emoji: opts.emoji,
        color: opts.color,
        photoUrl: opts.photoUrl,
        mode: opts.mode,
        status: 'connecting',
        safetyCode,
      },
      sharedKey,
      pendingIce: [],
      makingOffer: false,
      polite,
      relayConnected: false,
      photoBuffers: new Map(),
    };

    // If WebRTC DataChannel hasn't opened within 1.8s (e.g. strict 4G/5G NAT without TURN),
    // activate E2EE signaling fallback so text chat still connects fast.
    managed.relayFallbackTimer = setTimeout(() => {
      if (
        this.peers.get(opts.remotePeerId) === managed &&
        managed.dc?.readyState !== 'open' &&
        managed.info.status === 'connecting'
      ) {
        managed.relayConnected = true;
        managed.info.status = 'connected';
        this.emitPeers();
      }
    }, 1800);

    this.peers.set(opts.remotePeerId, managed);
    this.emitPeers();

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    // Ensure offers always include audio/video m-lines so peers can reply with media
    // even when the initiator has no local mic/camera (e.g., Text mode or HTTP mobile).
    if (opts.initiator) {
      const hasAudio = Boolean(this.localStream?.getAudioTracks().length);
      const hasVideo = Boolean(this.localStream?.getVideoTracks().length);
      if (!hasAudio) {
        pc.addTransceiver('audio', { direction: 'recvonly' });
      }
      if (!hasVideo) {
        pc.addTransceiver('video', { direction: 'recvonly' });
      }
    }

    pc.ontrack = (event) => {
      const remoteStream =
        event.streams[0] ?? managed.info.remoteStream ?? new MediaStream();
      if (!remoteStream.getTracks().some((t) => t.id === event.track.id)) {
        remoteStream.addTrack(event.track);
      }
      managed.info.remoteStream = remoteStream;
      event.track.onunmute = () => this.emitPeers();
      event.track.onended = () => this.emitPeers();
      this.emitPeers();
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        void this.signaling.send('rtc-ice', {
          fromPeerId: this.selfPeerId,
          toPeerId: opts.remotePeerId,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      const prevStatus = managed.info.status;
      if (pc.connectionState === 'connected') {
        if (managed.relayFallbackTimer) {
          clearTimeout(managed.relayFallbackTimer);
          managed.relayFallbackTimer = undefined;
        }
        managed.info.status = 'connected';
      } else if (
        pc.connectionState === 'disconnected' ||
        pc.connectionState === 'failed' ||
        pc.connectionState === 'closed'
      ) {
        if (!managed.relayConnected) {
          managed.info.status = 'disconnected';
          if (prevStatus === 'connected') {
            this.callbacks.onPeerDropped?.(managed.remotePeerId, managed.info.name);
          }
        }
      }
      this.emitPeers();
    };

    pc.onnegotiationneeded = async () => {
      if (managed.makingOffer || pc.signalingState !== 'stable') return;
      if (!opts.initiator && !managed.dc) return;
      try {
        managed.makingOffer = true;
        const offer = await pc.createOffer();
        if (pc.signalingState !== 'stable') return;
        await pc.setLocalDescription(offer);
        await this.signaling.send('rtc-offer', {
          fromPeerId: this.selfPeerId,
          toPeerId: opts.remotePeerId,
          sdp: pc.localDescription?.toJSON(),
          publicKeyJwk: this.localPublicKeyJwk,
          meta: this.selfMeta,
        });
      } catch {
        // Ignore race errors
      } finally {
        managed.makingOffer = false;
      }
    };

    pc.ondatachannel = (event) => {
      this.attachDataChannel(managed, event.channel);
    };

    if (opts.initiator) {
      const dc = pc.createDataChannel('talk-data', { ordered: true });
      this.attachDataChannel(managed, dc);
    }
  }

  private attachDataChannel(managed: ManagedPeer, dc: RTCDataChannel): void {
    managed.dc = dc;
    dc.onopen = () => {
      if (managed.relayFallbackTimer) {
        clearTimeout(managed.relayFallbackTimer);
        managed.relayFallbackTimer = undefined;
      }
      managed.info.status = 'connected';
      this.emitPeers();
    };
    dc.onclose = () => {
      if (!managed.relayConnected) {
        managed.info.status = 'disconnected';
        this.emitPeers();
      }
    };
    dc.onmessage = async (event) => {
      try {
        const raw = JSON.parse(event.data as string) as
          | { enc: true; blob: EncryptedBlob }
          | { enc: false; packet: DataPacket };
        await this.decodeAndHandleEnvelope(managed, raw);
      } catch {
        // Ignore malformed packets
      }
    };
  }

  private async decodeAndHandleEnvelope(
    managed: ManagedPeer,
    raw: { enc: true; blob: EncryptedBlob } | { enc: false; packet: DataPacket }
  ): Promise<void> {
    try {
      let packet: DataPacket;
      if (raw.enc && managed.sharedKey) {
        packet = await decryptJson<DataPacket>(managed.sharedKey, raw.blob);
      } else if (!raw.enc) {
        packet = raw.packet;
      } else {
        return;
      }

      if (packet.kind === 'text') {
        this.callbacks.onMessageReceived(managed.remotePeerId, {
          id: packet.id,
          type: 'text',
          text: packet.text,
          timestamp: packet.timestamp,
          replyTo: packet.replyTo,
        });
      } else if (packet.kind === 'seen') {
        this.callbacks.onSeenReceived?.(
          managed.remotePeerId,
          packet.messageIds,
          packet.seenAt
        );
      } else if (packet.kind === 'reaction') {
        this.callbacks.onReactionReceived?.(managed.remotePeerId, {
          messageId: packet.messageId,
          emoji: packet.emoji,
          senderId: packet.senderId,
          active: packet.active,
        });
      } else if (packet.kind === 'typing') {
        managed.info.isTyping = packet.isTyping;
        this.emitPeers();
      } else if (packet.kind === 'media-state') {
        managed.info.audioMuted = packet.audioMuted;
        managed.info.videoOff = packet.videoOff;
        this.emitPeers();
      } else if (packet.kind === 'photo-chunk') {
        let buf = managed.photoBuffers.get(packet.transferId);
        if (!buf) {
          buf = {
            chunks: new Array<string>(packet.total),
            received: 0,
            total: packet.total,
            timestamp: packet.timestamp,
          };
          managed.photoBuffers.set(packet.transferId, buf);
        }
        if (!buf.chunks[packet.index]) {
          buf.chunks[packet.index] = packet.chunk;
          buf.received += 1;
        }
        if (buf.received === buf.total) {
          const photoDataUrl = buf.chunks.join('');
          managed.photoBuffers.delete(packet.transferId);
          this.callbacks.onMessageReceived(managed.remotePeerId, {
            id: packet.transferId,
            type: 'photo',
            photoDataUrl,
            timestamp: buf.timestamp,
          });
        }
      }
    } catch {
      // Ignore malformed or undecryptable packets
    }
  }

  async handleOffer(payload: {
    fromPeerId: string;
    toPeerId: string;
    sdp: RTCSessionDescriptionInit;
    publicKeyJwk?: JsonWebKey;
    meta?: {
      name: string;
      emoji: string;
      color: string;
      photoUrl?: string;
      mode: CallMode;
    };
  }): Promise<void> {
    if (payload.toPeerId !== this.selfPeerId) return;

    if (!this.peers.has(payload.fromPeerId)) {
      await this.connectToPeer({
        remotePeerId: payload.fromPeerId,
        name: payload.meta?.name ?? 'Peer',
        emoji: payload.meta?.emoji ?? '👤',
        color: payload.meta?.color ?? '#6366f1',
        photoUrl: payload.meta?.photoUrl,
        mode: payload.meta?.mode ?? 'text',
        remotePublicKeyJwk: payload.publicKeyJwk,
        initiator: false,
      });
    }

    const managed = this.peers.get(payload.fromPeerId);
    if (!managed) return;

    if (
      payload.publicKeyJwk &&
      !managed.sharedKey &&
      this.ecdhKeyPair &&
      this.localPublicKeyJwk
    ) {
      try {
        managed.sharedKey = await deriveSharedAesKey(
          this.ecdhKeyPair.privateKey,
          payload.publicKeyJwk
        );
        managed.info.safetyCode = await computeSafetyCode(
          this.localPublicKeyJwk,
          payload.publicKeyJwk
        );
        this.emitPeers();
      } catch {
        // Ignore
      }
    }

    const offerCollision =
      managed.makingOffer || managed.pc.signalingState !== 'stable';
    if (offerCollision && !managed.polite) {
      return;
    }

    try {
      if (offerCollision && managed.pc.signalingState === 'have-local-offer') {
        await managed.pc.setLocalDescription({ type: 'rollback' });
      }
      await managed.pc.setRemoteDescription(
        new RTCSessionDescription(payload.sdp)
      );
      for (const ice of managed.pendingIce) {
        await managed.pc.addIceCandidate(new RTCIceCandidate(ice));
      }
      managed.pendingIce = [];

      if (managed.pc.signalingState !== 'have-remote-offer') {
        return;
      }
      const answer = await managed.pc.createAnswer();
      if (managed.pc.signalingState !== 'have-remote-offer') {
        return;
      }
      await managed.pc.setLocalDescription(answer);
      await this.signaling.send('rtc-answer', {
        fromPeerId: this.selfPeerId,
        toPeerId: payload.fromPeerId,
        sdp: managed.pc.localDescription?.toJSON(),
        publicKeyJwk: this.localPublicKeyJwk,
      });
    } catch {
      // Ignore transient signaling state races
    }
  }

  async handleAnswer(payload: {
    fromPeerId: string;
    toPeerId: string;
    sdp: RTCSessionDescriptionInit;
    publicKeyJwk?: JsonWebKey;
  }): Promise<void> {
    if (payload.toPeerId !== this.selfPeerId) return;
    const managed = this.peers.get(payload.fromPeerId);
    if (!managed) return;

    if (
      payload.publicKeyJwk &&
      !managed.sharedKey &&
      this.ecdhKeyPair &&
      this.localPublicKeyJwk
    ) {
      try {
        managed.sharedKey = await deriveSharedAesKey(
          this.ecdhKeyPair.privateKey,
          payload.publicKeyJwk
        );
        managed.info.safetyCode = await computeSafetyCode(
          this.localPublicKeyJwk,
          payload.publicKeyJwk
        );
        this.emitPeers();
      } catch {
        // Ignore
      }
    }

    if (managed.pc.signalingState !== 'stable') {
      await managed.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      for (const ice of managed.pendingIce) {
        await managed.pc.addIceCandidate(new RTCIceCandidate(ice));
      }
      managed.pendingIce = [];
    }
  }

  async handleIce(payload: {
    fromPeerId: string;
    toPeerId: string;
    candidate: RTCIceCandidateInit;
  }): Promise<void> {
    if (payload.toPeerId !== this.selfPeerId) return;
    const managed = this.peers.get(payload.fromPeerId);
    if (!managed) return;

    if (managed.pc.remoteDescription) {
      try {
        await managed.pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
      } catch {
        // Ignore stale candidates
      }
    } else {
      managed.pendingIce.push(payload.candidate);
    }
  }

  private async sendPacketToPeer(
    managed: ManagedPeer,
    packet: DataPacket
  ): Promise<void> {
    const envelope = managed.sharedKey
      ? { enc: true as const, blob: await encryptJson(managed.sharedKey, packet) }
      : { enc: false as const, packet };

    if (managed.dc && managed.dc.readyState === 'open') {
      managed.dc.send(JSON.stringify(envelope));
      return;
    }

    if (managed.relayConnected && packet.kind !== 'photo-chunk') {
      await this.signaling.send('e2ee-data', {
        fromPeerId: this.selfPeerId,
        toPeerId: managed.remotePeerId,
        envelope,
      });
    }
  }

  async broadcastText(
    id: string,
    text: string,
    timestamp: number,
    replyTo?: MessageReplyPreview
  ): Promise<void> {
    for (const peer of this.peers.values()) {
      await this.sendPacketToPeer(peer, {
        kind: 'text',
        id,
        text,
        timestamp,
        replyTo,
      });
    }
  }

  async broadcastSeen(messageIds: string[], seenAt: number): Promise<void> {
    if (messageIds.length === 0) return;
    for (const peer of this.peers.values()) {
      await this.sendPacketToPeer(peer, {
        kind: 'seen',
        messageIds,
        seenAt,
      });
    }
  }

  async broadcastReaction(
    messageId: string,
    emoji: string,
    senderId: string,
    active: boolean
  ): Promise<void> {
    for (const peer of this.peers.values()) {
      await this.sendPacketToPeer(peer, {
        kind: 'reaction',
        messageId,
        emoji,
        senderId,
        active,
      });
    }
  }

  async broadcastTyping(isTyping: boolean): Promise<void> {
    for (const peer of this.peers.values()) {
      await this.sendPacketToPeer(peer, { kind: 'typing', isTyping });
    }
  }

  async broadcastMediaState(audioMuted: boolean, videoOff: boolean): Promise<void> {
    for (const peer of this.peers.values()) {
      await this.sendPacketToPeer(peer, {
        kind: 'media-state',
        audioMuted,
        videoOff,
      });
    }
  }

  async broadcastPhoto(
    transferId: string,
    dataUrl: string,
    timestamp: number
  ): Promise<void> {
    const total = Math.ceil(dataUrl.length / CHUNK_SIZE);
    for (const peer of this.peers.values()) {
      for (let i = 0; i < total; i++) {
        const chunk = dataUrl.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
        await this.sendPacketToPeer(peer, {
          kind: 'photo-chunk',
          transferId,
          index: i,
          total,
          chunk,
          timestamp,
        });
      }
    }
  }

  removePeer(peerId: string): void {
    const managed = this.peers.get(peerId);
    if (managed) {
      if (managed.relayFallbackTimer) {
        clearTimeout(managed.relayFallbackTimer);
        managed.relayFallbackTimer = undefined;
      }
      managed.dc?.close();
      managed.pc.close();
      this.peers.delete(peerId);
      this.emitPeers();
    }
  }

  destroyAll(): void {
    this.unsubRelayData?.();
    this.unsubRelayData = null;
    for (const peer of this.peers.values()) {
      if (peer.relayFallbackTimer) {
        clearTimeout(peer.relayFallbackTimer);
        peer.relayFallbackTimer = undefined;
      }
      peer.dc?.close();
      peer.pc.close();
    }
    this.peers.clear();
    this.emitPeers();
  }
}
