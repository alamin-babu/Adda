'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Clock,
  Copy,
  Flag,
  HeartHandshake,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  Moon,
  Palette,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  RefreshCw,
  Share2,
  ShieldCheck,
  Shuffle,
  Sun,
  User,
  UserCheck,
  UserPlus,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BackgroundVectors,
  BACKGROUND_PRESETS,
  type BackgroundPreset,
  type ThemeMode,
} from '@/components/BackgroundVectors';
import { ChatPanel } from '@/components/ChatPanel';
import { FriendsView } from '@/components/FriendsView';
import { ProfileModal } from '@/components/ProfileModal';
import { ReportModal } from '@/components/ReportModal';
import { TalkLogo, type LogoAnimState } from '@/components/TalkLogo';
import { UserAvatar } from '@/components/UserAvatar';
import { VideoGrid } from '@/components/VideoGrid';
import { soundEngine } from '@/lib/sound';
import {
  exportPublicKeyJwk,
  generateEcdhKeyPair,
  generateId,
  generateRoomCode,
  isSubtleCryptoAvailable,
  stripExifAndCompressImage,
} from '@/lib/crypto';
import {
  derivePairChannelId,
  loadLocalFriends,
  removeLocalFriend,
  upsertLocalFriend,
} from '@/lib/friends';
import {
  createSignalingChannel,
  sendOneShotSignal,
  type SignalingChannel,
} from '@/lib/signaling';
import { MeshPeerManager, prefetchIceServers } from '@/lib/webrtc';
import type {
  ActiveTab,
  CallMode,
  ChatMessage,
  FriendContact,
  IncomingFriendRequest,
  JoinRequest,
  MessageReplyPreview,
  PeerConnectionState,
  RoomParticipantInfo,
  UserProfile,
} from '@/types/talk';

interface MediaUpgradeRequest {
  requestId: string;
  fromPeerId: string;
  fromName: string;
  fromColor: string;
  kind: 'audio' | 'video';
}

const SAVED_ALIAS_STORAGE_KEY = 'adda_saved_alias_v1';
const STATIC_ROOM_STORAGE_KEY = 'adda_room_code_v1';
const PEER_ID_STORAGE_KEY = 'adda_peer_id_v1';
const TAB_HEARTBEAT_KEY = 'adda_tab_hb_v1';
const BLOCKED_PEERS_STORAGE_KEY = 'adda_blocked_v1';

interface SavedAlias {
  nickname: string;
  avatarColor: string;
  avatarPhotoDataUrl?: string;
}

export default function HomePage() {
  const [hasSavedAlias, setHasSavedAlias] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('stranger');
  const [callMode, setCallMode] = useState<CallMode>('text');
  const [outgoingMediaReq, setOutgoingMediaReq] = useState<
    'audio' | 'video' | null
  >(null);
  const [incomingMediaReq, setIncomingMediaReq] =
    useState<MediaUpgradeRequest | null>(null);
  const [copiedRoomId, setCopiedRoomId] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Sound, Theme, Background & Modern Call State
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [bgPreset, setBgPreset] = useState<BackgroundPreset>('botanical');
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [soundMuted, setSoundMuted] = useState(false);
  const [transientLogoState, setTransientLogoState] =
    useState<LogoAnimState | null>(null);
  const [callSeconds, setCallSeconds] = useState(0);
  const [onlineCount, setOnlineCount] = useState(0);
  const [searchSeconds, setSearchSeconds] = useState(0);
  const [mobileCallView, setMobileCallView] = useState<'stage' | 'chat'>(
    'stage'
  );
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);

  // Media state
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [audioMuted, setAudioMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(false);

  // Connection & chat state
  const [peers, setPeers] = useState<PeerConnectionState[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);

  // Stranger matchmaking state
  const [strangerStatus, setStrangerStatus] = useState<
    'idle' | 'searching' | 'connected' | 'ended'
  >('idle');
  const [endedPeerName, setEndedPeerName] = useState<string | null>(null);

  const [roomInput, setRoomInput] = useState('');
  const [invitedRoomCode, setInvitedRoomCode] = useState<string | null>(null);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [isRoomHost, setIsRoomHost] = useState(false);
  const [hostOnline, setHostOnline] = useState(false);
  const [roomRequestStatus, setRoomRequestStatus] = useState<
    'idle' | 'ringing' | 'in-room' | 'declined'
  >('idle');
  const [incomingRequests, setIncomingRequests] = useState<JoinRequest[]>([]);
  const [endedTab, setEndedTab] = useState<'stranger' | 'room' | null>(null);
  const [endCountdown, setEndCountdown] = useState<number | null>(null);

  // Friends, Keep-in-Touch & Live Presence
  const [friends, setFriends] = useState<FriendContact[]>([]);
  const [onlineFriendIds, setOnlineFriendIds] = useState<Set<string>>(
    () => new Set()
  );
  const [incomingFriendReqs, setIncomingFriendReqs] = useState<
    IncomingFriendRequest[]
  >([]);
  const [sessionPeerInfo, setSessionPeerInfo] = useState<{
    peerId: string;
    name: string;
    color: string;
    photoUrl?: string;
    publicKeyJwk?: JsonWebKey;
  } | null>(null);
  const [friendReqSentTo, setFriendReqSentTo] = useState<Set<string>>(
    () => new Set()
  );
  const [blockedPeerIds, setBlockedPeerIds] = useState<string[]>([]);
  const [reportModalTarget, setReportModalTarget] = useState<{
    peerId: string;
    peerName: string;
  } | null>(null);

  // Refs for async callbacks
  const signalingRef = useRef<SignalingChannel | null>(null);
  const personalInboxSigRef = useRef<SignalingChannel | null>(null);
  const meshRef = useRef<MeshPeerManager | null>(null);
  const ecdhRef = useRef<{
    pair: CryptoKeyPair | null;
    pubJwk: JsonWebKey | undefined;
  } | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const activeParticipantsRef = useRef<Map<string, RoomParticipantInfo>>(
    new Map()
  );
  const ringRetryTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const transientTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasConnectedRef = useRef(false);
  const profileRef = useRef<UserProfile | null>(null);
  const peersRef = useRef<PeerConnectionState[]>([]);
  const mobileCallViewRef = useRef<'stage' | 'chat'>('stage');
  const callModeRef = useRef<CallMode>('text');
  const friendsRef = useRef<FriendContact[]>([]);
  const sessionPeerInfoRef = useRef<{
    peerId: string;
    name: string;
    color: string;
    photoUrl?: string;
    publicKeyJwk?: JsonWebKey;
  } | null>(null);
  const friendReqSentToRef = useRef<Set<string>>(new Set());
  const blockedPeerIdsRef = useRef<string[]>([]);
  const activeTargetFriendPeerIdRef = useRef<string | null>(null);
  const onlineExpiryRef = useRef<Map<string, number>>(new Map());
  const isNewVisitorRef = useRef(false);
  const metricsBufferRef = useRef({
    messages: 0,
    photos: 0,
    strangerMatches: 0,
    roomCalls: 0,
  });

  profileRef.current = profile;
  peersRef.current = peers;
  mobileCallViewRef.current = mobileCallView;
  callModeRef.current = callMode;
  friendsRef.current = friends;
  sessionPeerInfoRef.current = sessionPeerInfo;
  friendReqSentToRef.current = friendReqSentTo;
  blockedPeerIdsRef.current = blockedPeerIds;

  // Ephemeral RAM-only messages; restores optional browser-saved Name/Photo, static Room Code,
  // and persistent Friend bridge ID (isolated automatically if a second same-origin tab is open).
  useEffect(() => {
    let savedAlias: SavedAlias | null = null;
    try {
      const raw = localStorage.getItem(SAVED_ALIAS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SavedAlias>;
        if (parsed && typeof parsed.nickname === 'string' && parsed.nickname.trim()) {
          savedAlias = {
            nickname: parsed.nickname.trim().slice(0, 24),
            avatarColor:
              typeof parsed.avatarColor === 'string' ? parsed.avatarColor : '#4f46e5',
            avatarPhotoDataUrl:
              typeof parsed.avatarPhotoDataUrl === 'string'
                ? parsed.avatarPhotoDataUrl
                : undefined,
          };
        }
      }
    } catch {
      // Ignore storage error
    }

    let staticRoomId = '';
    try {
      const savedRoom = localStorage.getItem(STATIC_ROOM_STORAGE_KEY)?.trim().toUpperCase();
      if (savedRoom && savedRoom.startsWith('ADDA-')) {
        staticRoomId = savedRoom;
      } else if (savedRoom && savedRoom.startsWith('TALK-')) {
        staticRoomId = `ADDA-${savedRoom.slice(5)}`;
        localStorage.setItem(STATIC_ROOM_STORAGE_KEY, staticRoomId);
      }
    } catch {
      // Ignore storage error
    }
    if (!staticRoomId) {
      staticRoomId = generateRoomCode();
      try {
        localStorage.setItem(STATIC_ROOM_STORAGE_KEY, staticRoomId);
      } catch {
        // Ignore storage error
      }
    }

    let persistentPeerId = '';
    try {
      const tabPeer = sessionStorage.getItem(PEER_ID_STORAGE_KEY);
      if (tabPeer) {
        persistentPeerId = tabPeer;
      } else {
        const lastHb = Number(localStorage.getItem(TAB_HEARTBEAT_KEY) || '0');
        if (!lastHb || Date.now() - lastHb > 4500) {
          persistentPeerId = localStorage.getItem(PEER_ID_STORAGE_KEY) || '';
        }
      }
    } catch {
      // Ignore storage error
    }
    if (!persistentPeerId) {
      persistentPeerId = generateId();
      try {
        if (!localStorage.getItem(PEER_ID_STORAGE_KEY)) {
          localStorage.setItem(PEER_ID_STORAGE_KEY, persistentPeerId);
          isNewVisitorRef.current = true;
        }
      } catch {
        // Ignore storage error
      }
    }
    try {
      sessionStorage.setItem(PEER_ID_STORAGE_KEY, persistentPeerId);
    } catch {
      // Ignore storage error
    }

    setFriends(loadLocalFriends());
    try {
      const rawBlocked = localStorage.getItem(BLOCKED_PEERS_STORAGE_KEY);
      if (rawBlocked) {
        const parsed = JSON.parse(rawBlocked) as unknown;
        if (Array.isArray(parsed)) {
          setBlockedPeerIds(
            parsed.filter((id): id is string => typeof id === 'string')
          );
        }
      }
    } catch {
      // Ignore storage error
    }

    const num = Math.floor(1000 + Math.random() * 9000);
    const anonProfile: UserProfile = {
      id: persistentPeerId,
      mode: 'guest',
      nickname: savedAlias?.nickname ?? `Guest-${num}`,
      avatarEmoji: '👤',
      avatarColor: savedAlias?.avatarColor ?? '#4f46e5',
      avatarPhotoDataUrl: savedAlias?.avatarPhotoDataUrl,
      personalRoomId: staticRoomId,
      createdAt: Date.now(),
    };

    if (!isSubtleCryptoAvailable()) {
      setStatusBanner(
        'Switch to a secure (https://) link to use your mic and camera.'
      );
    }
    setHasSavedAlias(Boolean(savedAlias));
    setProfile(anonProfile);
    setSoundMuted(soundEngine.isMuted());

    try {
      const savedTheme = localStorage.getItem('adda_theme_v2');
      if (savedTheme === 'light' || savedTheme === 'dark') {
        setTheme(savedTheme);
        document.documentElement.dataset.theme = savedTheme;
      } else {
        document.documentElement.dataset.theme = 'dark';
      }
      const savedBg = localStorage.getItem('adda_bg_v2');
      if (BACKGROUND_PRESETS.some((p) => p.id === savedBg)) {
        setBgPreset(savedBg as BackgroundPreset);
      }
    } catch {
      // Ignore storage error
    }

    try {
      const params = new URLSearchParams(window.location.search);
      const roomParam = params.get('room');
      if (roomParam) {
        const cleanCode = roomParam.trim().toUpperCase();
        setActiveTab('room');
        setRoomInput(cleanCode);
        setInvitedRoomCode(cleanCode);
      }
    } catch {
      // Ignore URL parse errors
    }
  }, []);

  const triggerTransientLogo = useCallback((state: LogoAnimState) => {
    if (transientTimerRef.current) {
      clearTimeout(transientTimerRef.current);
    }
    setTransientLogoState(state);
    transientTimerRef.current = setTimeout(() => {
      setTransientLogoState(null);
    }, 950);
  }, []);

  const toggleSoundMute = useCallback(() => {
    const next = !soundMuted;
    soundEngine.setMuted(next);
    setSoundMuted(next);
    if (!next) {
      soundEngine.unlock();
    }
  }, [soundMuted]);

  const applyTheme = useCallback((next: ThemeMode) => {
    soundEngine.playToggle(next === 'light');
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('adda_theme_v2', next);
    } catch {
      // Ignore
    }
  }, []);

  const toggleTheme = useCallback(() => {
    applyTheme(theme === 'dark' ? 'light' : 'dark');
  }, [theme, applyTheme]);

  const selectBgPreset = useCallback((preset: BackgroundPreset) => {
    soundEngine.playTap();
    setBgPreset(preset);
    try {
      localStorage.setItem('adda_bg_v2', preset);
    } catch {
      // Ignore
    }
  }, []);

  const flushMetrics = useCallback(async () => {
    const prof = profileRef.current;
    if (!prof) return;
    const buf = metricsBufferRef.current;
    const isNewUser = isNewVisitorRef.current;
    isNewVisitorRef.current = false;
    const payload = {
      sessionKey: prof.id,
      userMode: prof.mode,
      newUser: isNewUser,
      messages: buf.messages,
      photos: buf.photos,
      strangerMatches: buf.strangerMatches,
      roomCalls: buf.roomCalls,
    };
    metricsBufferRef.current = {
      messages: 0,
      photos: 0,
      strangerMatches: 0,
      roomCalls: 0,
    };
    try {
      const res = await fetch('/api/metrics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = (await res.json()) as { onlineUsers?: number };
        if (typeof data.onlineUsers === 'number') {
          setOnlineCount(data.onlineUsers);
        }
      }
    } catch {
      metricsBufferRef.current.messages += payload.messages;
      metricsBufferRef.current.photos += payload.photos;
      metricsBufferRef.current.strangerMatches += payload.strangerMatches;
      metricsBufferRef.current.roomCalls += payload.roomCalls;
    }
  }, []);

  useEffect(() => {
    if (!profile) return;
    void prefetchIceServers();
    void flushMetrics();
    const timer = setInterval(() => void flushMetrics(), 30_000);
    return () => clearInterval(timer);
  }, [profile, flushMetrics]);

  const ensureEcdh = useCallback(async () => {
    if (!ecdhRef.current) {
      const pair = await generateEcdhKeyPair();
      const pubJwk = pair ? await exportPublicKeyJwk(pair.publicKey) : undefined;
      ecdhRef.current = { pair, pubJwk };
    }
    return ecdhRef.current;
  }, []);

  const appendMessage = useCallback((msg: ChatMessage) => {
    setMessages((prev) => [...prev, msg]);
  }, []);

  const saveFriendContact = useCallback((contact: FriendContact) => {
    const next = upsertLocalFriend(contact);
    setFriends(next);
  }, []);

  const removeFriendContact = useCallback((friendId: string) => {
    const next = removeLocalFriend(friendId);
    setFriends(next);
    onlineExpiryRef.current.delete(friendId);
    setOnlineFriendIds((prev) => {
      if (!prev.has(friendId)) return prev;
      const copy = new Set(prev);
      copy.delete(friendId);
      return copy;
    });
  }, []);

  const handleSaveAlias = useCallback(
    (updates: {
      nickname: string;
      avatarColor: string;
      avatarPhotoDataUrl?: string;
    }) => {
      soundEngine.playSuccessTick();
      setHasSavedAlias(true);
      try {
        localStorage.setItem(SAVED_ALIAS_STORAGE_KEY, JSON.stringify(updates));
      } catch {
        // Ignore storage error
      }
      setProfile((prev) => {
        if (!prev) return prev;
        const next: UserProfile = {
          ...prev,
          nickname: updates.nickname,
          avatarColor: updates.avatarColor,
          avatarPhotoDataUrl: updates.avatarPhotoDataUrl,
        };
        meshRef.current?.setSelfMeta({
          name: next.nickname,
          emoji: next.avatarEmoji,
          color: next.avatarColor,
          photoUrl: next.avatarPhotoDataUrl,
          mode: callModeRef.current,
        });
        return next;
      });
    },
    []
  );

  const handleResetAlias = useCallback(() => {
    soundEngine.playTap();
    setHasSavedAlias(false);
    try {
      localStorage.removeItem(SAVED_ALIAS_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
    const nextRoomCode = generateRoomCode();
    try {
      localStorage.setItem(STATIC_ROOM_STORAGE_KEY, nextRoomCode);
    } catch {
      // Ignore storage error
    }
    const num = Math.floor(1000 + Math.random() * 9000);
    setProfile((prev) => {
      if (!prev) return prev;
      const next: UserProfile = {
        ...prev,
        nickname: `Guest-${num}`,
        avatarColor: '#4f46e5',
        avatarPhotoDataUrl: undefined,
        personalRoomId: nextRoomCode,
      };
      meshRef.current?.setSelfMeta({
        name: next.nickname,
        emoji: next.avatarEmoji,
        color: next.avatarColor,
        photoUrl: undefined,
        mode: callModeRef.current,
      });
      return next;
    });
  }, []);

  const handleRotateRoomCode = useCallback(() => {
    const nextCode = generateRoomCode();
    soundEngine.playTap();
    try {
      localStorage.setItem(STATIC_ROOM_STORAGE_KEY, nextCode);
    } catch {
      // Ignore storage error
    }
    setProfile((prev) =>
      prev ? { ...prev, personalRoomId: nextCode } : prev
    );
    setCopiedRoomId(false);
    setStatusBanner(`New private room code ready: ${nextCode}`);
  }, []);

  const stopMedia = useCallback(() => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      setScreenStream(null);
      setIsScreenSharing(false);
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      setLocalStream(null);
    }
    setAudioMuted(false);
    setVideoOff(false);
  }, []);

  const unlockAudioContext = useCallback(() => {
    soundEngine.unlock();
  }, []);

  const acquireMedia = useCallback(
    async (mode: CallMode): Promise<MediaStream | null> => {
      stopMedia();
      if (mode === 'text') return null;
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setStatusBanner(
          'Switch to a secure (https://) link to use your mic and camera.'
        );
        return null;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: mode === 'video',
        });
        localStreamRef.current = stream;
        setLocalStream(stream);
        return stream;
      } catch {
        setStatusBanner(
          'Mic or camera permission was blocked — continuing in text chat.'
        );
        return null;
      }
    },
    [stopMedia]
  );

  const cleanupConnection = useCallback(
    async (keepMedia = false) => {
      soundEngine.stopLoop();
      if (ringRetryTimerRef.current) {
        clearInterval(ringRetryTimerRef.current);
        ringRetryTimerRef.current = null;
      }
      activeParticipantsRef.current.clear();
      setHostOnline(false);
      wasConnectedRef.current = false;
      setCallSeconds(0);

      meshRef.current?.destroyAll();
      meshRef.current = null;
      if (signalingRef.current) {
        await signalingRef.current.close();
        signalingRef.current = null;
      }
      if (!keepMedia) {
        stopMedia();
      }
      activeTargetFriendPeerIdRef.current = null;
      setPeers([]);
      setIncomingRequests([]);
      setOutgoingMediaReq(null);
      setIncomingMediaReq(null);
      setEndedPeerName(null);
      setEndedTab(null);
      setEndCountdown(null);
      setSessionPeerInfo(null);
      setFriendReqSentTo(new Set());
      setSearchSeconds(0);
      setUnreadChatCount(0);
      setMobileCallView('stage');
      setCallMode('text');
    },
    [stopMedia]
  );

  const dismissEndedSession = useCallback(async () => {
    await cleanupConnection();
    setMessages([]);
    setStrangerStatus('idle');
    setActiveRoomId(null);
    setIsRoomHost(false);
    setRoomRequestStatus('idle');
  }, [cleanupConnection]);

  const enterEndedHold = useCallback(
    async (tab: 'stranger' | 'room', label: string) => {
      soundEngine.stopLoop();
      if (ringRetryTimerRef.current) {
        clearInterval(ringRetryTimerRef.current);
        ringRetryTimerRef.current = null;
      }
      activeParticipantsRef.current.clear();
      setHostOnline(false);
      wasConnectedRef.current = false;
      setCallSeconds(0);

      meshRef.current?.destroyAll();
      meshRef.current = null;
      if (signalingRef.current) {
        await signalingRef.current.close();
        signalingRef.current = null;
      }
      stopMedia();
      setPeers([]);
      setOutgoingMediaReq(null);
      setIncomingMediaReq(null);
      setCallMode('text');
      setMobileCallView('chat');
      setActiveRoomId(null);
      setIsRoomHost(false);
      setRoomRequestStatus('idle');
      if (tab === 'stranger') {
        setStrangerStatus('ended');
      }
      setEndedTab(tab);
      setEndedPeerName(label);
      setEndCountdown(10);
    },
    [stopMedia]
  );

  useEffect(() => {
    if (endCountdown === null) return;
    if (endCountdown <= 0) {
      void dismissEndedSession();
      return;
    }
    const timer = setTimeout(() => {
      setEndCountdown((c) => (c !== null ? c - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [endCountdown, dismissEndedSession]);

  // Search elapsed timer (for calm rotating micro-copy & 6s invite fallback)
  useEffect(() => {
    if (strangerStatus !== 'searching') {
      return;
    }
    const timer = setInterval(() => {
      setSearchSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [strangerStatus]);

  // Sound loops & connected chime + call duration timer
  const anyPeerConnected = peers.some((p) => p.status === 'connected');

  useEffect(() => {
    if (anyPeerConnected && !wasConnectedRef.current) {
      wasConnectedRef.current = true;
      soundEngine.playConnected();
    } else if (!anyPeerConnected && wasConnectedRef.current) {
      wasConnectedRef.current = false;
    }
  }, [anyPeerConnected]);

  useEffect(() => {
    if (!anyPeerConnected) {
      return;
    }
    const timer = setInterval(() => {
      setCallSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [anyPeerConnected]);

  useEffect(() => {
    if (incomingRequests.length > 0 || Boolean(incomingMediaReq)) {
      soundEngine.startRingingLoop();
    } else if (
      strangerStatus === 'searching' ||
      roomRequestStatus === 'ringing' ||
      Boolean(outgoingMediaReq)
    ) {
      soundEngine.startCallingLoop();
    } else {
      soundEngine.stopLoop();
    }
  }, [
    incomingRequests.length,
    roomRequestStatus,
    strangerStatus,
    incomingMediaReq,
    outgoingMediaReq,
  ]);

  // Flash document title on incoming call or friend requests
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (incomingRequests.length > 0) {
      document.title = `📞 Incoming Call (${incomingRequests.length}) — Adda`;
    } else if (incomingFriendReqs.length > 0) {
      document.title = `🤝 Keep in Touch Request — Adda`;
    } else if (incomingMediaReq) {
      document.title = `🎙️ ${incomingMediaReq.kind === 'video' ? 'Video' : 'Audio'} Request — Adda`;
    } else {
      document.title = 'Adda (আড্ডা) — Private Instant Chat & Calls';
    }
  }, [incomingRequests.length, incomingFriendReqs.length, incomingMediaReq]);

  // Keep primary tab heartbeat so returning visits retain Friend identity
  // while opening a second same-origin tab still gets an isolated ID
  useEffect(() => {
    if (!profile) return;
    const beat = () => {
      if (document.visibilityState !== 'hidden') {
        try {
          localStorage.setItem(TAB_HEARTBEAT_KEY, String(Date.now()));
        } catch {
          // Ignore
        }
      }
    };
    beat();
    const timer = setInterval(beat, 2000);
    const clearOnUnload = () => {
      try {
        localStorage.removeItem(TAB_HEARTBEAT_KEY);
      } catch {
        // Ignore
      }
    };
    window.addEventListener('beforeunload', clearOnUnload);
    return () => {
      clearInterval(timer);
      window.removeEventListener('beforeunload', clearOnUnload);
    };
  }, [profile]);

  // Always-on User Channel: receives Keep-in-Touch requests, live Friend Online pings,
  // and 1-tap Pairwise Friend Calls
  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    let userSig: SignalingChannel | null = null;

    const refreshOnlineSet = () => {
      const now = Date.now();
      const next = new Set<string>();
      for (const [pid, exp] of onlineExpiryRef.current.entries()) {
        if (exp > now) {
          next.add(pid);
        } else {
          onlineExpiryRef.current.delete(pid);
        }
      }
      setOnlineFriendIds((prev) => {
        if (prev.size === next.size && Array.from(prev).every((x) => next.has(x))) {
          return prev;
        }
        return next;
      });
    };

    const pingAllFriends = async () => {
      const list = friendsRef.current;
      if (!list.length) return;
      const ecdh = await ensureEcdh();
      for (const f of list) {
        void sendOneShotSignal(`user-${f.peerId}`, profile.id, 'friend-ping', {
          fromPeerId: profile.id,
          fromName: profile.nickname,
          fromColor: profile.avatarColor,
          fromPhotoUrl: profile.avatarPhotoDataUrl,
          pairChannelId: f.pairChannelId,
          publicKeyJwk: ecdh.pubJwk,
        });
      }
    };

    const startUserChannel = async () => {
      const sig = await createSignalingChannel(`user-${profile.id}`, profile.id);
      if (cancelled) {
        await sig.close();
        return;
      }
      userSig = sig;

      sig.on('friend-req', async (payload) => {
        if (cancelled) return;
        const fromPeerId = payload.fromPeerId as string;
        const fromName = (payload.fromName as string) || 'Friend';
        const fromColor = (payload.fromColor as string) || '#4f46e5';
        const fromPhotoUrl = payload.fromPhotoUrl as string | undefined;
        const pairChannelId =
          (payload.pairChannelId as string) ||
          derivePairChannelId(profile.id, fromPeerId);
        const publicKeyJwk = payload.publicKeyJwk as JsonWebKey | undefined;
        if (!fromPeerId || fromPeerId === profile.id) return;

        const alreadyFriend = friendsRef.current.some(
          (f) => f.peerId === fromPeerId
        );
        const weAlreadyAsked = friendReqSentToRef.current.has(fromPeerId);

        if (alreadyFriend || weAlreadyAsked) {
          saveFriendContact({
            id: fromPeerId,
            peerId: fromPeerId,
            pairChannelId,
            name: fromName,
            avatarColor: fromColor,
            photoUrl: fromPhotoUrl,
            publicKeyJwk,
            addedAt: Date.now(),
            lastTalkedAt: Date.now(),
          });
          onlineExpiryRef.current.set(fromPeerId, Date.now() + 28_000);
          refreshOnlineSet();
          const ecdh = await ensureEcdh();
          await sendOneShotSignal(`user-${fromPeerId}`, profile.id, 'friend-accept', {
            fromPeerId: profile.id,
            fromName: profile.nickname,
            fromColor: profile.avatarColor,
            fromPhotoUrl: profile.avatarPhotoDataUrl,
            pairChannelId,
            publicKeyJwk: ecdh.pubJwk,
          });
          soundEngine.playSuccessTick();
          setStatusBanner(`You and ${fromName} are now Friends!`);
          return;
        }

        const req: IncomingFriendRequest = {
          requestId: (payload.requestId as string) || generateId(),
          fromPeerId,
          fromName,
          fromColor,
          fromPhotoUrl,
          pairChannelId,
          publicKeyJwk,
          timestamp: Date.now(),
        };
        soundEngine.playMsgReceived();
        setIncomingFriendReqs((prev) =>
          prev.some((r) => r.fromPeerId === fromPeerId) ? prev : [...prev, req]
        );
      });

      sig.on('friend-accept', (payload) => {
        if (cancelled) return;
        const fromPeerId = payload.fromPeerId as string;
        if (!fromPeerId || fromPeerId === profile.id) return;
        const fromName = (payload.fromName as string) || 'Friend';
        const fromColor = (payload.fromColor as string) || '#4f46e5';
        const fromPhotoUrl = payload.fromPhotoUrl as string | undefined;
        const pairChannelId =
          (payload.pairChannelId as string) ||
          derivePairChannelId(profile.id, fromPeerId);
        saveFriendContact({
          id: fromPeerId,
          peerId: fromPeerId,
          pairChannelId,
          name: fromName,
          avatarColor: fromColor,
          photoUrl: fromPhotoUrl,
          publicKeyJwk: payload.publicKeyJwk as JsonWebKey | undefined,
          addedAt: Date.now(),
          lastTalkedAt: Date.now(),
        });
        onlineExpiryRef.current.set(fromPeerId, Date.now() + 28_000);
        refreshOnlineSet();
        soundEngine.playSuccessTick();
        setStatusBanner(`${fromName} accepted! Added to your Friends tab.`);
      });

      sig.on('friend-decline', (payload) => {
        if (cancelled) return;
        const fromPeerId = payload.fromPeerId as string;
        const fromName = (payload.fromName as string) || 'They';
        setFriendReqSentTo((prev) => {
          if (!prev.has(fromPeerId)) return prev;
          const next = new Set(prev);
          next.delete(fromPeerId);
          return next;
        });
        setStatusBanner(`${fromName} passed on saving contacts this time.`);
      });

      sig.on('friend-ping', (payload) => {
        if (cancelled) return;
        const fromPeerId = payload.fromPeerId as string;
        const pairChannelId = payload.pairChannelId as string;
        const matched = friendsRef.current.find(
          (f) => f.peerId === fromPeerId && f.pairChannelId === pairChannelId
        );
        if (!matched) return;
        onlineExpiryRef.current.set(fromPeerId, Date.now() + 28_000);
        refreshOnlineSet();
        void sendOneShotSignal(`user-${fromPeerId}`, profile.id, 'friend-pong', {
          fromPeerId: profile.id,
          fromName: profile.nickname,
          fromColor: profile.avatarColor,
          fromPhotoUrl: profile.avatarPhotoDataUrl,
          pairChannelId,
        });
      });

      sig.on('friend-pong', (payload) => {
        if (cancelled) return;
        const fromPeerId = payload.fromPeerId as string;
        const pairChannelId = payload.pairChannelId as string;
        const matched = friendsRef.current.find(
          (f) => f.peerId === fromPeerId && f.pairChannelId === pairChannelId
        );
        if (!matched) return;
        onlineExpiryRef.current.set(fromPeerId, Date.now() + 28_000);
        refreshOnlineSet();
      });

      sig.on('join-request', (payload) => {
        if (cancelled) return;
        const fromPeerId = payload.fromPeerId as string;
        if (blockedPeerIdsRef.current.includes(fromPeerId)) return;
        const roomId = payload.roomId as string;
        const matched = friendsRef.current.find(
          (f) => f.peerId === fromPeerId && f.pairChannelId === roomId
        );
        if (!matched) return;
        const req: JoinRequest = {
          requestId: payload.requestId as string,
          fromPeerId,
          fromName: matched.name || (payload.fromName as string),
          fromEmoji: (payload.fromEmoji as string) || '👤',
          fromColor: matched.avatarColor || (payload.fromColor as string) || '#4f46e5',
          fromPhotoUrl: (payload.fromPhotoUrl as string | undefined) ?? matched.photoUrl,
          mode: (payload.mode as CallMode) || 'text',
          roomId,
          isFriendCall: true,
          publicKeyJwk: payload.publicKeyJwk as JsonWebKey | undefined,
          timestamp: Date.now(),
        };
        setIncomingRequests((prev) =>
          prev.some((r) => r.fromPeerId === req.fromPeerId) ? prev : [...prev, req]
        );
      });

      sig.on('join-cancel', (payload) => {
        if (cancelled) return;
        const fromId = payload.fromPeerId as string;
        setIncomingRequests((prev) => prev.filter((r) => r.fromPeerId !== fromId));
      });

      void pingAllFriends();
    };

    void startUserChannel();
    const hb = setInterval(() => {
      refreshOnlineSet();
      void pingAllFriends();
    }, 10_000);

    return () => {
      cancelled = true;
      clearInterval(hb);
      if (userSig) {
        void userSig.close();
      }
    };
  }, [profile, ensureEcdh, saveFriendContact]);

  // Always-on personal room inbox so anyone who knows your Room ID can call you anytime
  useEffect(() => {
    if (!profile) return;
    if (activeRoomId === profile.personalRoomId) {
      return;
    }

    let cancelled = false;
    let inboxSig: SignalingChannel | null = null;

    const startInbox = async () => {
      const sig = await createSignalingChannel(
        `room-${profile.personalRoomId}`,
        profile.id
      );
      if (cancelled) {
        await sig.close();
        return;
      }
      inboxSig = sig;
      personalInboxSigRef.current = sig;

      sig.on('join-request', (payload) => {
        if (cancelled) return;
        const req: JoinRequest = {
          requestId: payload.requestId as string,
          fromPeerId: payload.fromPeerId as string,
          fromName: payload.fromName as string,
          fromEmoji: payload.fromEmoji as string,
          fromColor: payload.fromColor as string,
          fromPhotoUrl: payload.fromPhotoUrl as string | undefined,
          mode: payload.mode as CallMode,
          roomId: profile.personalRoomId,
          publicKeyJwk: payload.publicKeyJwk as JsonWebKey | undefined,
          timestamp: Date.now(),
        };
        setIncomingRequests((prev) =>
          prev.some((r) => r.fromPeerId === req.fromPeerId) ? prev : [...prev, req]
        );
      });

      sig.on('join-cancel', (payload) => {
        if (cancelled) return;
        const fromId = payload.fromPeerId as string;
        setIncomingRequests((prev) => prev.filter((r) => r.fromPeerId !== fromId));
      });

      await sig.trackPresence({
        peerId: profile.id,
        role: 'host',
        name: profile.nickname,
      });
    };

    void startInbox();

    return () => {
      cancelled = true;
      if (inboxSig && personalInboxSigRef.current === inboxSig) {
        personalInboxSigRef.current = null;
        void inboxSig.close();
      }
    };
  }, [profile, activeRoomId]);

  useEffect(() => {
    return () => {
      void cleanupConnection();
    };
  }, [cleanupConnection]);

  const startNewSession = useCallback(() => {
    const sid = generateId();
    setSessionId(sid);
    setMessages([]);
    return sid;
  }, []);

  const createMeshForChannel = useCallback(
    async (
      sig: SignalingChannel,
      selfId: string,
      sid: string,
      stream: MediaStream | null
    ) => {
      const ecdh = await ensureEcdh();
      const prof = profileRef.current;
      const mesh = new MeshPeerManager(
        selfId,
        ecdh.pair,
        ecdh.pubJwk,
        sig,
        {
          onPeersChanged: (updated) => {
            setPeers(updated);
          },
          onMessageReceived: (fromPeerId, payload) => {
            const sender = peersRef.current.find((p) => p.peerId === fromPeerId);
            soundEngine.playMsgReceived();
            triggerTransientLogo('msg-received');
            if (
              callModeRef.current !== 'text' &&
              mobileCallViewRef.current === 'stage'
            ) {
              setUnreadChatCount((c) => c + 1);
            }
            appendMessage({
              id: payload.id,
              sessionId: sid,
              senderId: fromPeerId,
              senderName: sender?.name ?? 'Friend',
              senderEmoji: sender?.emoji ?? '👤',
              type: payload.type,
              text: payload.text,
              photoDataUrl: payload.photoDataUrl,
              timestamp: payload.timestamp,
              encrypted: true,
              replyTo: payload.replyTo,
            });
            if (
              typeof document === 'undefined' ||
              document.visibilityState === 'visible'
            ) {
              void mesh.broadcastSeen([payload.id], Date.now());
            }
          },
          onSeenReceived: (_fromPeerId, messageIds, seenAt) => {
            const idSet = new Set(messageIds);
            setMessages((prev) =>
              prev.map((m) =>
                idSet.has(m.id) && !m.seenAt ? { ...m, seenAt } : m
              )
            );
          },
          onReactionReceived: (_fromPeerId, { messageId, emoji, senderId, active }) => {
            soundEngine.playReaction(active);
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== messageId) return m;
                const current = { ...(m.reactions ?? {}) };
                const list = new Set(current[emoji] ?? []);
                if (active) {
                  list.add(senderId);
                } else {
                  list.delete(senderId);
                }
                if (list.size > 0) {
                  current[emoji] = Array.from(list);
                } else {
                  delete current[emoji];
                }
                return { ...m, reactions: current };
              })
            );
          },
          onPeerDropped: (_peerId, peerName) => {
            soundEngine.playDrop();
            triggerTransientLogo('dropped');
            appendMessage({
              id: generateId(),
              sessionId: sid,
              senderId: 'system',
              senderName: 'System',
              senderEmoji: '👋',
              type: 'system',
              text: `${peerName || 'They'} left the chat.`,
              timestamp: Date.now(),
            });
          },
        },
        prof
          ? {
              name: prof.nickname,
              emoji: prof.avatarEmoji,
              color: prof.avatarColor,
              photoUrl: prof.avatarPhotoDataUrl,
              mode: callMode,
            }
          : undefined
      );
      await mesh.loadIceServers();
      mesh.setLocalStream(stream);
      meshRef.current = mesh;

      sig.on('rtc-offer', (p) => {
        void mesh.handleOffer(
          p as unknown as Parameters<MeshPeerManager['handleOffer']>[0]
        );
      });
      sig.on('rtc-answer', (p) => {
        void mesh.handleAnswer(
          p as unknown as Parameters<MeshPeerManager['handleAnswer']>[0]
        );
      });
      sig.on('rtc-ice', (p) => {
        void mesh.handleIce(
          p as unknown as Parameters<MeshPeerManager['handleIce']>[0]
        );
      });

      sig.on('media-request', (payload) => {
        if (payload.fromPeerId === selfId) return;
        setIncomingMediaReq({
          requestId: payload.requestId as string,
          fromPeerId: payload.fromPeerId as string,
          fromName: (payload.fromName as string) ?? 'Peer',
          fromColor: (payload.fromColor as string) ?? '#4f46e5',
          kind: payload.kind as 'audio' | 'video',
        });
      });

      sig.on('media-allow', async (payload) => {
        if (payload.toPeerId !== selfId) return;
        const kind = payload.kind as 'audio' | 'video';
        setOutgoingMediaReq(null);
        setCallMode(kind);
        const nextStream = await acquireMedia(kind);
        mesh.setLocalStream(nextStream);
        soundEngine.playMediaUpgrade();
        appendMessage({
          id: generateId(),
          sessionId: sid,
          senderId: 'system',
          senderName: 'System',
          senderEmoji: kind === 'video' ? '📹' : '🎙️',
          type: 'system',
          text:
            kind === 'video'
              ? 'Video call started.'
              : 'Voice call started.',
          timestamp: Date.now(),
        });
      });

      sig.on('media-decline', (payload) => {
        if (payload.toPeerId !== selfId) return;
        setOutgoingMediaReq(null);
        soundEngine.playDecline();
        setStatusBanner('Your friend kept it in text chat for now.');
      });

      sig.on('media-cancel', (payload) => {
        if (payload.fromPeerId === selfId) return;
        setIncomingMediaReq((prev) =>
          prev?.fromPeerId === payload.fromPeerId ? null : prev
        );
      });

      return mesh;
    },
    [acquireMedia, appendMessage, callMode, ensureEcdh, triggerTransientLogo]
  );

  // --- MODE A: DISCOVER (1-ON-1 MATCHMAKING) ---
  const startStrangerSearch = async () => {
    if (!profile) return;
    unlockAudioContext();
    setStatusBanner(null);
    await cleanupConnection();
    setStrangerStatus('searching');

    const sid = startNewSession();
    const stream = await acquireMedia(callMode);
    const ecdh = await ensureEcdh();
    const sig = await createSignalingChannel('stranger-lobby', profile.id);
    signalingRef.current = sig;

    const mesh = await createMeshForChannel(sig, profile.id, sid, stream);
    let matchedPeerId: string | null = null;

    const connectStranger = async (remote: {
      peerId: string;
      name: string;
      emoji: string;
      color: string;
      photoUrl?: string;
      mode: CallMode;
      publicKeyJwk?: JsonWebKey;
    }) => {
      if (matchedPeerId) return;
      matchedPeerId = remote.peerId;
      metricsBufferRef.current.strangerMatches += 1;
      setSessionPeerInfo({
        peerId: remote.peerId,
        name: remote.name,
        color: remote.color,
        photoUrl: remote.photoUrl,
        publicKeyJwk: remote.publicKeyJwk,
      });
      setStrangerStatus('connected');
      await sig.trackPresence({
        peerId: profile.id,
        status: 'busy',
      });
      const initiator = profile.id < remote.peerId;
      await mesh.connectToPeer({
        remotePeerId: remote.peerId,
        name: remote.name,
        emoji: remote.emoji,
        color: remote.color,
        photoUrl: remote.photoUrl,
        mode: remote.mode,
        remotePublicKeyJwk: remote.publicKeyJwk,
        initiator,
      });
      appendMessage({
        id: generateId(),
        sessionId: sid,
        senderId: 'system',
        senderName: 'System',
        senderEmoji: '✨',
        type: 'system',
        text: `You're connected with ${remote.name}.`,
        timestamp: Date.now(),
      });
    };

    sig.on('stranger-pair', (payload) => {
      const fromId = payload.fromPeerId as string;
      if (
        payload.toPeerId !== profile.id ||
        matchedPeerId ||
        blockedPeerIdsRef.current.includes(fromId)
      ) {
        return;
      }
      void connectStranger({
        peerId: fromId,
        name: payload.name as string,
        emoji: payload.emoji as string,
        color: payload.color as string,
        photoUrl: payload.photoUrl as string | undefined,
        mode: payload.mode as CallMode,
        publicKeyJwk: payload.publicKeyJwk as JsonWebKey | undefined,
      });
    });

    sig.on('stranger-leave', (payload) => {
      if (matchedPeerId && payload.fromPeerId === matchedPeerId) {
        const leftId = matchedPeerId;
        const wasConnected =
          wasConnectedRef.current ||
          peersRef.current.some((p) => p.peerId === leftId && p.status === 'connected');
        const leftName =
          peersRef.current.find((p) => p.peerId === leftId)?.name ?? 'They';
        mesh.removePeer(leftId);
        matchedPeerId = null;
        if (!wasConnected) {
          void dismissEndedSession();
          setStatusBanner('Match canceled before connecting. Try again!');
          return;
        }
        soundEngine.playDrop();
        triggerTransientLogo('dropped');
        void enterEndedHold('stranger', leftName);
      }
    });

    sig.onPresenceSync((entries) => {
      if (matchedPeerId) return;
      const candidates = entries
        .filter(
          (e) =>
            e.peerId !== profile.id &&
            e.status === 'waiting' &&
            !blockedPeerIdsRef.current.includes(e.peerId)
        )
        .sort((a, b) => a.peerId.localeCompare(b.peerId));

      if (candidates.length > 0) {
        const target = candidates[0];
        if (profile.id < target.peerId) {
          void sig.send('stranger-pair', {
            fromPeerId: profile.id,
            toPeerId: target.peerId,
            name: profile.nickname,
            emoji: profile.avatarEmoji,
            color: profile.avatarColor,
            photoUrl: profile.avatarPhotoDataUrl,
            mode: callMode,
            publicKeyJwk: ecdh.pubJwk,
          });
          void connectStranger({
            peerId: target.peerId,
            name: (target.name as string) ?? 'Peer',
            emoji: (target.emoji as string) ?? '👤',
            color: (target.color as string) ?? '#4f46e5',
            photoUrl: target.photoUrl as string | undefined,
            mode: (target.mode as CallMode) ?? 'text',
            publicKeyJwk: target.publicKeyJwk as JsonWebKey | undefined,
          });
        }
      }
    });

    await sig.trackPresence({
      peerId: profile.id,
      name: profile.nickname,
      emoji: profile.avatarEmoji,
      color: profile.avatarColor,
      photoUrl: profile.avatarPhotoDataUrl,
      mode: callMode,
      publicKeyJwk: ecdh.pubJwk,
      status: 'waiting',
    });
  };

  const stopStranger = async (forceImmediate = false) => {
    soundEngine.playCallEnd();
    triggerTransientLogo('ended');
    if (signalingRef.current && profile) {
      await signalingRef.current.send('stranger-leave', {
        fromPeerId: profile.id,
      });
    }
    const hadSession =
      wasConnectedRef.current ||
      peersRef.current.some((p) => p.status === 'connected') ||
      messages.some((m) => m.type !== 'system');
    if (!forceImmediate && strangerStatus !== 'ended' && hadSession) {
      await enterEndedHold('stranger', 'You');
      return;
    }
    await dismissEndedSession();
  };

  // --- MODE B: ROOMS & CALL REQUESTS ---
  const hostRoom = async (roomIdToHost: string) => {
    if (!profile) return;
    unlockAudioContext();
    const normalized = roomIdToHost.trim().toUpperCase();
    if (!normalized) return;

    setStatusBanner(null);
    await cleanupConnection();
    setIsRoomHost(true);
    setActiveRoomId(normalized);
    setRoomRequestStatus('in-room');

    const sid = startNewSession();
    metricsBufferRef.current.roomCalls += 1;
    const stream = await acquireMedia(callMode);
    const ecdh = await ensureEcdh();
    const sig = await createSignalingChannel(`room-${normalized}`, profile.id);
    signalingRef.current = sig;

    const mesh = await createMeshForChannel(sig, profile.id, sid, stream);
    activeParticipantsRef.current.clear();
    activeParticipantsRef.current.set(profile.id, {
      peerId: profile.id,
      name: profile.nickname,
      emoji: profile.avatarEmoji,
      color: profile.avatarColor,
      photoUrl: profile.avatarPhotoDataUrl,
      mode: callMode,
      publicKeyJwk: ecdh.pubJwk,
    });

    sig.on('join-request', (payload) => {
      const req: JoinRequest = {
        requestId: payload.requestId as string,
        fromPeerId: payload.fromPeerId as string,
        fromName: payload.fromName as string,
        fromEmoji: payload.fromEmoji as string,
        fromColor: payload.fromColor as string,
        fromPhotoUrl: payload.fromPhotoUrl as string | undefined,
        mode: payload.mode as CallMode,
        roomId: normalized,
        publicKeyJwk: payload.publicKeyJwk as JsonWebKey | undefined,
        timestamp: Date.now(),
      };
      setIncomingRequests((prev) =>
        prev.some((r) => r.fromPeerId === req.fromPeerId) ? prev : [...prev, req]
      );
    });

    sig.on('join-cancel', (payload) => {
      const fromId = payload.fromPeerId as string;
      setIncomingRequests((prev) => prev.filter((r) => r.fromPeerId !== fromId));
    });

    sig.on('room-peer-joined', (payload) => {
      const p = payload.participant as RoomParticipantInfo;
      if (!p || p.peerId === profile.id) return;
      activeParticipantsRef.current.set(p.peerId, p);
    });

    sig.on('room-leave', (payload) => {
      const leftId = payload.fromPeerId as string;
      activeParticipantsRef.current.delete(leftId);
      mesh.removePeer(leftId);
      soundEngine.playDrop();
      triggerTransientLogo('dropped');
      appendMessage({
        id: generateId(),
        sessionId: sid,
        senderId: 'system',
        senderName: 'System',
        senderEmoji: '👋',
        type: 'system',
        text: `${(payload.name as string) ?? 'Participant'} left the room.`,
        timestamp: Date.now(),
      });
    });

    await sig.trackPresence({
      peerId: profile.id,
      role: 'host',
      name: profile.nickname,
    });

    appendMessage({
      id: generateId(),
      sessionId: sid,
      senderId: 'system',
      senderName: 'System',
      senderEmoji: '🏠',
      type: 'system',
      text: `Hosting Room ${normalized}. Share this ID so others can call in.`,
      timestamp: Date.now(),
    });
  };

  const acceptJoinRequest = async (req: JoinRequest) => {
    if (!profile) return;
    unlockAudioContext();
    setIncomingRequests((prev) => prev.filter((r) => r.requestId !== req.requestId));

    let sig = signalingRef.current;
    let mesh = meshRef.current;
    let sid = sessionId;

    // If user wasn't actively hosting yet (accepted from anywhere via personal inbox),
    // promote the personal inbox signaling channel and open the room automatically!
    if (!sig || !mesh || !sid) {
      setStatusBanner(null);
      setActiveTab('room');
      setIsRoomHost(true);
      setActiveRoomId(req.roomId);
      setRoomRequestStatus('in-room');

      sid = startNewSession();
      metricsBufferRef.current.roomCalls += 1;
      const stream = await acquireMedia(callMode);
      const ecdh = await ensureEcdh();

      if (req.roomId === profile.personalRoomId && personalInboxSigRef.current) {
        sig = personalInboxSigRef.current;
        personalInboxSigRef.current = null;
      } else {
        sig = await createSignalingChannel(`room-${req.roomId}`, profile.id);
      }
      signalingRef.current = sig;
      mesh = await createMeshForChannel(sig, profile.id, sid, stream);

      activeParticipantsRef.current.clear();
      activeParticipantsRef.current.set(profile.id, {
        peerId: profile.id,
        name: profile.nickname,
        emoji: profile.avatarEmoji,
        color: profile.avatarColor,
        photoUrl: profile.avatarPhotoDataUrl,
        mode: callMode,
        publicKeyJwk: ecdh.pubJwk,
      });

      const activeSid = sid;
      sig.on('room-peer-joined', (payload) => {
        const p = payload.participant as RoomParticipantInfo;
        if (!p || p.peerId === profile.id) return;
        activeParticipantsRef.current.set(p.peerId, p);
      });

      sig.on('room-leave', (payload) => {
        const leftId = payload.fromPeerId as string;
        activeParticipantsRef.current.delete(leftId);
        mesh?.removePeer(leftId);
        soundEngine.playDrop();
        triggerTransientLogo('dropped');
        appendMessage({
          id: generateId(),
          sessionId: activeSid,
          senderId: 'system',
          senderName: 'System',
          senderEmoji: '👋',
          type: 'system',
          text: `${(payload.name as string) ?? 'Participant'} left the room.`,
          timestamp: Date.now(),
        });
      });
    }

    const newParticipant: RoomParticipantInfo = {
      peerId: req.fromPeerId,
      name: req.fromName,
      emoji: req.fromEmoji,
      color: req.fromColor,
      photoUrl: req.fromPhotoUrl,
      mode: req.mode,
      publicKeyJwk: req.publicKeyJwk,
    };

    setSessionPeerInfo({
      peerId: req.fromPeerId,
      name: req.fromName,
      color: req.fromColor,
      photoUrl: req.fromPhotoUrl,
      publicKeyJwk: req.publicKeyJwk,
    });

    const existingList = Array.from(activeParticipantsRef.current.values());
    activeParticipantsRef.current.set(req.fromPeerId, newParticipant);

    await sig.send('join-accept', {
      requestId: req.requestId,
      toPeerId: req.fromPeerId,
      participants: existingList,
    });

    // Notify existing room participants so 3+ person mesh calls connect cleanly
    await sig.send('room-peer-joined', {
      participant: newParticipant,
    });

    await mesh.connectToPeer({
      remotePeerId: req.fromPeerId,
      name: req.fromName,
      emoji: req.fromEmoji,
      color: req.fromColor,
      photoUrl: req.fromPhotoUrl,
      mode: req.mode,
      remotePublicKeyJwk: req.publicKeyJwk,
      initiator: profile.id < req.fromPeerId,
    });

    appendMessage({
      id: generateId(),
      sessionId: sid,
      senderId: 'system',
      senderName: 'System',
      senderEmoji: '✅',
      type: 'system',
      text: `${req.fromEmoji} ${req.fromName} joined the room.`,
      timestamp: Date.now(),
    });
  };

  const declineJoinRequest = async (req: JoinRequest) => {
    soundEngine.playDecline();
    setIncomingRequests((prev) => prev.filter((r) => r.requestId !== req.requestId));
    if (
      profile &&
      (req.isFriendCall || req.roomId !== profile.personalRoomId)
    ) {
      await sendOneShotSignal(`room-${req.roomId}`, profile.id, 'join-decline', {
        requestId: req.requestId,
        toPeerId: req.fromPeerId,
      });
      return;
    }
    const sig = signalingRef.current ?? personalInboxSigRef.current;
    await sig?.send('join-decline', {
      requestId: req.requestId,
      toPeerId: req.fromPeerId,
    });
  };

  const parseRoomCodeInput = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    try {
      if (trimmed.includes('room=')) {
        const url = new URL(trimmed.startsWith('http') ? trimmed : `https://adda.app/${trimmed.replace(/^\/+/, '')}`);
        const param = url.searchParams.get('room');
        if (param) return param.trim().toUpperCase();
      }
    } catch {
      // Fallback to raw uppercased string
    }
    return trimmed.toUpperCase();
  };

  const requestJoinRoom = async (overrideCode?: string) => {
    if (!profile) return;
    unlockAudioContext();
    const normalized = parseRoomCodeInput(overrideCode ?? roomInput);
    if (!normalized) return;
    setRoomInput(normalized);
    setInvitedRoomCode(null);

    setStatusBanner(null);
    await cleanupConnection();
    setIsRoomHost(false);
    setActiveRoomId(normalized);
    setRoomRequestStatus('ringing');

    const sid = startNewSession();
    metricsBufferRef.current.roomCalls += 1;
    const stream = await acquireMedia(callMode);
    const ecdh = await ensureEcdh();
    const sig = await createSignalingChannel(`room-${normalized}`, profile.id);
    signalingRef.current = sig;

    const mesh = await createMeshForChannel(sig, profile.id, sid, stream);
    const requestId = generateId();
    let accepted = false;

    sig.onPresenceSync((entries) => {
      const hasHost = entries.some(
        (e) => e.peerId !== profile.id && e.role === 'host'
      );
      setHostOnline(hasHost);
    });

    sig.on('join-accept', async (payload) => {
      if (payload.toPeerId !== profile.id || accepted) return;
      accepted = true;
      if (ringRetryTimerRef.current) {
        clearInterval(ringRetryTimerRef.current);
        ringRetryTimerRef.current = null;
      }
      setRoomRequestStatus('in-room');
      const participants = (payload.participants ?? []) as RoomParticipantInfo[];
      const firstOther = participants.find((p) => p.peerId !== profile.id);
      if (firstOther) {
        setSessionPeerInfo({
          peerId: firstOther.peerId,
          name: firstOther.name,
          color: firstOther.color,
          photoUrl: firstOther.photoUrl,
          publicKeyJwk: firstOther.publicKeyJwk,
        });
      }
      for (const p of participants) {
        if (p.peerId === profile.id) continue;
        await mesh.connectToPeer({
          remotePeerId: p.peerId,
          name: p.name,
          emoji: p.emoji,
          color: p.color,
          photoUrl: p.photoUrl,
          mode: p.mode,
          remotePublicKeyJwk: p.publicKeyJwk,
          initiator: profile.id < p.peerId,
        });
      }
      appendMessage({
        id: generateId(),
        sessionId: sid,
        senderId: 'system',
        senderName: 'System',
        senderEmoji: '🎉',
        type: 'system',
        text: `Joined Room ${normalized} (${participants.length} ${
          participants.length === 1 ? 'participant' : 'participants'
        }).`,
        timestamp: Date.now(),
      });
    });

    sig.on('room-peer-joined', async (payload) => {
      const p = payload.participant as RoomParticipantInfo;
      if (!p || p.peerId === profile.id || !accepted) return;
      await mesh.connectToPeer({
        remotePeerId: p.peerId,
        name: p.name,
        emoji: p.emoji,
        color: p.color,
        photoUrl: p.photoUrl,
        mode: p.mode,
        remotePublicKeyJwk: p.publicKeyJwk,
        initiator: profile.id < p.peerId,
      });
    });

    sig.on('join-decline', async (payload) => {
      if (payload.toPeerId !== profile.id) return;
      soundEngine.playDecline();
      triggerTransientLogo('ended');
      setRoomRequestStatus('declined');
      await cleanupConnection();
      setActiveRoomId(null);
    });

    sig.on('room-leave', (payload) => {
      const leftId = payload.fromPeerId as string;
      mesh.removePeer(leftId);
      if (payload.isHostClosing) {
        soundEngine.playCallEnd();
        triggerTransientLogo('ended');
        setStatusBanner('Host closed the room.');
        void enterEndedHold('room', (payload.name as string) ?? 'Host');
        return;
      }
      soundEngine.playDrop();
      triggerTransientLogo('dropped');
      appendMessage({
        id: generateId(),
        sessionId: sid,
        senderId: 'system',
        senderName: 'System',
        senderEmoji: '👋',
        type: 'system',
        text: `${(payload.name as string) ?? 'Participant'} left the room.`,
        timestamp: Date.now(),
      });
    });

    const sendJoinReq = () =>
      sig.send('join-request', {
        requestId,
        fromPeerId: profile.id,
        fromName: profile.nickname,
        fromEmoji: profile.avatarEmoji,
        fromColor: profile.avatarColor,
        fromPhotoUrl: profile.avatarPhotoDataUrl,
        mode: callMode,
        publicKeyJwk: ecdh.pubJwk,
      });

    await sendJoinReq();
    ringRetryTimerRef.current = setInterval(() => {
      if (!accepted) {
        void sendJoinReq();
      }
    }, 3500);
  };

  const leaveRoom = async (forceImmediate = false) => {
    soundEngine.playCallEnd();
    triggerTransientLogo('ended');
    const wasRinging = roomRequestStatus === 'ringing';
    const hadSession =
      !wasRinging &&
      (wasConnectedRef.current ||
        peersRef.current.some((p) => p.status === 'connected') ||
        messages.some((m) => m.type !== 'system'));
    if (signalingRef.current && profile) {
      if (wasRinging) {
        await signalingRef.current.send('join-cancel', {
          fromPeerId: profile.id,
        });
        if (activeTargetFriendPeerIdRef.current) {
          await sendOneShotSignal(
            `user-${activeTargetFriendPeerIdRef.current}`,
            profile.id,
            'join-cancel',
            { fromPeerId: profile.id }
          );
        }
      } else {
        await signalingRef.current.send('room-leave', {
          fromPeerId: profile.id,
          name: profile.nickname,
          isHostClosing: isRoomHost,
        });
      }
    }
    if (!forceImmediate && endedTab !== 'room' && hadSession) {
      await enterEndedHold('room', 'You');
      return;
    }
    await dismissEndedSession();
  };

  // --- MODE C: KEEP IN TOUCH / FRIENDS ---
  const sendFriendInvite = async (target?: {
    peerId: string;
    name: string;
    color: string;
    photoUrl?: string;
    publicKeyJwk?: JsonWebKey;
  }) => {
    const peer = target ?? sessionPeerInfoRef.current;
    if (!profile || !peer) return;
    unlockAudioContext();

    if (friendsRef.current.some((f) => f.peerId === peer.peerId)) {
      return;
    }

    const existingIncoming = incomingFriendReqs.find(
      (r) => r.fromPeerId === peer.peerId
    );
    if (existingIncoming) {
      await acceptFriendRequest(existingIncoming);
      return;
    }

    // Give a brief grace window if currently counting down post-chat close
    setEndCountdown((c) => (c !== null ? Math.max(c, 15) : null));
    setFriendReqSentTo((prev) => {
      const next = new Set(prev);
      next.add(peer.peerId);
      return next;
    });

    const pairChannelId = derivePairChannelId(profile.id, peer.peerId);
    const ecdh = await ensureEcdh();
    await sendOneShotSignal(`user-${peer.peerId}`, profile.id, 'friend-req', {
      requestId: generateId(),
      fromPeerId: profile.id,
      fromName: profile.nickname,
      fromColor: profile.avatarColor,
      fromPhotoUrl: profile.avatarPhotoDataUrl,
      pairChannelId,
      publicKeyJwk: ecdh.pubJwk,
    });
    soundEngine.playTap();
    setStatusBanner(
      `Sent a Keep in Touch request to ${peer.name}.`
    );
  };

  const acceptFriendRequest = async (req: IncomingFriendRequest) => {
    if (!profile) return;
    unlockAudioContext();
    setIncomingFriendReqs((prev) =>
      prev.filter((r) => r.requestId !== req.requestId)
    );
    saveFriendContact({
      id: req.fromPeerId,
      peerId: req.fromPeerId,
      pairChannelId: req.pairChannelId,
      name: req.fromName,
      avatarColor: req.fromColor,
      photoUrl: req.fromPhotoUrl,
      publicKeyJwk: req.publicKeyJwk,
      addedAt: Date.now(),
      lastTalkedAt: Date.now(),
    });
    onlineExpiryRef.current.set(req.fromPeerId, Date.now() + 28_000);
    setOnlineFriendIds((prev) => {
      const next = new Set(prev);
      next.add(req.fromPeerId);
      return next;
    });

    const ecdh = await ensureEcdh();
    await sendOneShotSignal(
      `user-${req.fromPeerId}`,
      profile.id,
      'friend-accept',
      {
        fromPeerId: profile.id,
        fromName: profile.nickname,
        fromColor: profile.avatarColor,
        fromPhotoUrl: profile.avatarPhotoDataUrl,
        pairChannelId: req.pairChannelId,
        publicKeyJwk: ecdh.pubJwk,
      }
    );

    if (
      sessionId &&
      sessionPeerInfoRef.current?.peerId === req.fromPeerId
    ) {
      appendMessage({
        id: generateId(),
        sessionId,
        senderId: 'system',
        senderName: 'System',
        senderEmoji: '🤝',
        type: 'system',
        text: `You and ${req.fromName} added each other to Friends!`,
        timestamp: Date.now(),
      });
    }

    soundEngine.playSuccessTick();
    setStatusBanner(`${req.fromName} added to your Friends tab.`);
  };

  const declineFriendRequest = async (req: IncomingFriendRequest) => {
    soundEngine.playDecline();
    setIncomingFriendReqs((prev) =>
      prev.filter((r) => r.requestId !== req.requestId)
    );
    if (!profile) return;
    await sendOneShotSignal(
      `user-${req.fromPeerId}`,
      profile.id,
      'friend-decline',
      {
        fromPeerId: profile.id,
        fromName: profile.nickname,
      }
    );
  };

  const callFriend = async (friend: FriendContact) => {
    if (!profile) return;
    unlockAudioContext();
    setStatusBanner(null);
    await cleanupConnection();

    activeTargetFriendPeerIdRef.current = friend.peerId;
    setActiveTab('room');
    setIsRoomHost(false);
    setActiveRoomId(friend.pairChannelId);
    setRoomRequestStatus('ringing');
    setHostOnline(onlineFriendIds.has(friend.peerId));
    setSessionPeerInfo({
      peerId: friend.peerId,
      name: friend.name,
      color: friend.avatarColor,
      photoUrl: friend.photoUrl,
      publicKeyJwk: friend.publicKeyJwk,
    });

    saveFriendContact({ ...friend, lastTalkedAt: Date.now() });

    const sid = startNewSession();
    metricsBufferRef.current.roomCalls += 1;
    const stream = await acquireMedia(callMode);
    const ecdh = await ensureEcdh();
    const sig = await createSignalingChannel(
      `room-${friend.pairChannelId}`,
      profile.id
    );
    signalingRef.current = sig;

    const mesh = await createMeshForChannel(sig, profile.id, sid, stream);
    const requestId = generateId();
    let accepted = false;

    sig.on('join-accept', async (payload) => {
      if (payload.toPeerId !== profile.id || accepted) return;
      accepted = true;
      if (ringRetryTimerRef.current) {
        clearInterval(ringRetryTimerRef.current);
        ringRetryTimerRef.current = null;
      }
      setRoomRequestStatus('in-room');
      const participants = (payload.participants ?? []) as RoomParticipantInfo[];
      for (const p of participants) {
        if (p.peerId === profile.id) continue;
        await mesh.connectToPeer({
          remotePeerId: p.peerId,
          name: friend.name || p.name,
          emoji: p.emoji,
          color: friend.avatarColor || p.color,
          photoUrl: friend.photoUrl ?? p.photoUrl,
          mode: p.mode,
          remotePublicKeyJwk: p.publicKeyJwk,
          initiator: profile.id < p.peerId,
        });
      }
      appendMessage({
        id: generateId(),
        sessionId: sid,
        senderId: 'system',
        senderName: 'System',
        senderEmoji: '🤝',
        type: 'system',
        text: `Connected with ${friend.name}.`,
        timestamp: Date.now(),
      });
    });

    sig.on('join-decline', async (payload) => {
      if (payload.toPeerId !== profile.id) return;
      soundEngine.playDecline();
      triggerTransientLogo('ended');
      setRoomRequestStatus('declined');
      await cleanupConnection();
      setActiveRoomId(null);
      setStatusBanner(`${friend.name} isn't available right now.`);
    });

    sig.on('room-leave', (payload) => {
      const leftId = payload.fromPeerId as string;
      mesh.removePeer(leftId);
      if (payload.isHostClosing) {
        soundEngine.playCallEnd();
        triggerTransientLogo('ended');
        void enterEndedHold('room', friend.name);
        return;
      }
      soundEngine.playDrop();
      triggerTransientLogo('dropped');
      appendMessage({
        id: generateId(),
        sessionId: sid,
        senderId: 'system',
        senderName: 'System',
        senderEmoji: '👋',
        type: 'system',
        text: `${friend.name} left the chat.`,
        timestamp: Date.now(),
      });
    });

    const ringFriend = () =>
      sendOneShotSignal(`user-${friend.peerId}`, profile.id, 'join-request', {
        requestId,
        fromPeerId: profile.id,
        fromName: profile.nickname,
        fromEmoji: profile.avatarEmoji,
        fromColor: profile.avatarColor,
        fromPhotoUrl: profile.avatarPhotoDataUrl,
        mode: callMode,
        roomId: friend.pairChannelId,
        isFriendCall: true,
        publicKeyJwk: ecdh.pubJwk,
      });

    await ringFriend();
    ringRetryTimerRef.current = setInterval(() => {
      if (!accepted) {
        void ringFriend();
      }
    }, 2500);
  };

  const requestMediaUpgrade = async (kind: 'audio' | 'video') => {
    if (!profile || !signalingRef.current || outgoingMediaReq) return;
    unlockAudioContext();
    if (meshRef.current && !meshRef.current.hasDirectP2pConnection()) {
      soundEngine.playDecline();
      setStatusBanner(
        'Voice/video unavailable on this network (strict firewall/NAT). Continuing in private text chat.'
      );
      return;
    }
    setStatusBanner(null);
    setOutgoingMediaReq(kind);
    await signalingRef.current.send('media-request', {
      requestId: generateId(),
      fromPeerId: profile.id,
      fromName: profile.nickname,
      fromColor: profile.avatarColor,
      kind,
    });
  };

  const cancelMediaUpgrade = async () => {
    if (!profile || !signalingRef.current) return;
    setOutgoingMediaReq(null);
    await signalingRef.current.send('media-cancel', {
      fromPeerId: profile.id,
    });
  };

  const allowMediaUpgrade = async (req: MediaUpgradeRequest) => {
    if (!signalingRef.current || !meshRef.current || !sessionId) return;
    unlockAudioContext();
    setIncomingMediaReq(null);
    setCallMode(req.kind);
    const stream = await acquireMedia(req.kind);
    meshRef.current.setLocalStream(stream);
    await signalingRef.current.send('media-allow', {
      requestId: req.requestId,
      toPeerId: req.fromPeerId,
      kind: req.kind,
    });
    soundEngine.playMediaUpgrade();
    appendMessage({
      id: generateId(),
      sessionId,
      senderId: 'system',
      senderName: 'System',
      senderEmoji: req.kind === 'video' ? '📹' : '🎙️',
      type: 'system',
      text:
        req.kind === 'video'
          ? 'Video call started.'
          : 'Voice call started.',
      timestamp: Date.now(),
    });
  };

  const declineMediaUpgrade = async (req: MediaUpgradeRequest) => {
    setIncomingMediaReq(null);
    soundEngine.playDecline();
    await signalingRef.current?.send('media-decline', {
      requestId: req.requestId,
      toPeerId: req.fromPeerId,
    });
  };

  const downgradeToText = useCallback(() => {
    soundEngine.playToggle(false);
    stopMedia();
    setCallMode('text');
    meshRef.current?.setLocalStream(null);
  }, [stopMedia]);

  useEffect(() => {
    if (callMode === 'text') return;
    const timer = setTimeout(() => {
      if (meshRef.current && !meshRef.current.hasDirectP2pConnection()) {
        downgradeToText();
        setStatusBanner(
          'Voice/video could not connect on this network. Switched back to private text chat.'
        );
      }
    }, 10_000);
    return () => clearTimeout(timer);
  }, [callMode, downgradeToText]);

  // --- MEDIA TOGGLES ---
  const toggleAudio = () => {
    if (!localStreamRef.current) return;
    const next = !audioMuted;
    soundEngine.playToggle(!next);
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setAudioMuted(next);
    void meshRef.current?.broadcastMediaState(next, videoOff);
  };

  const toggleVideo = () => {
    if (!localStreamRef.current) return;
    const next = !videoOff;
    soundEngine.playToggle(!next);
    localStreamRef.current.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
    setVideoOff(next);
    void meshRef.current?.broadcastMediaState(audioMuted, next);
  };

  const toggleScreenShare = async () => {
    if (!meshRef.current) return;
    if (isScreenSharing) {
      soundEngine.playToggle(false);
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      setScreenStream(null);
      setIsScreenSharing(false);
      const camTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
      await meshRef.current.replaceVideoTrack(camTrack);
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      setStatusBanner('Screen sharing is not supported in this browser.');
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;
      soundEngine.playToggle(true);
      screenStreamRef.current = displayStream;
      setScreenStream(displayStream);
      setIsScreenSharing(true);
      await meshRef.current.replaceVideoTrack(screenTrack);

      screenTrack.onended = () => {
        screenStreamRef.current = null;
        setScreenStream(null);
        setIsScreenSharing(false);
        const camTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
        void meshRef.current?.replaceVideoTrack(camTrack);
      };
    } catch {
      // User cancelled screen share picker
    }
  };

  // --- CHAT & PHOTO SENDING ---
  const handleSendText = async (
    text: string,
    replyTo?: MessageReplyPreview
  ) => {
    if (!profile || !sessionId || !meshRef.current) return;
    const id = generateId();
    const timestamp = Date.now();
    await meshRef.current.broadcastText(id, text, timestamp, replyTo);
    soundEngine.playMsgSent();
    triggerTransientLogo('msg-sent');
    metricsBufferRef.current.messages += 1;
    appendMessage({
      id,
      sessionId,
      senderId: profile.id,
      senderName: profile.nickname,
      senderEmoji: profile.avatarEmoji,
      type: 'text',
      text,
      timestamp,
      encrypted: true,
      replyTo,
    });
  };

  const handleReact = async (messageId: string, emoji: string) => {
    if (!profile || !meshRef.current) return;
    let nextActive = true;
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId) return m;
        const current = { ...(m.reactions ?? {}) };
        const list = new Set(current[emoji] ?? []);
        if (list.has(profile.id)) {
          list.delete(profile.id);
          nextActive = false;
        } else {
          list.add(profile.id);
          nextActive = true;
        }
        if (list.size > 0) {
          current[emoji] = Array.from(list);
        } else {
          delete current[emoji];
        }
        return { ...m, reactions: current };
      })
    );
    soundEngine.playReaction(nextActive);
    await meshRef.current.broadcastReaction(
      messageId,
      emoji,
      profile.id,
      nextActive
    );
  };

  const handleSendPhoto = async (file: File) => {
    if (!profile || !sessionId || !meshRef.current) return;
    try {
      const cleanDataUrl = await stripExifAndCompressImage(file);
      const id = generateId();
      const timestamp = Date.now();
      await meshRef.current.broadcastPhoto(id, cleanDataUrl, timestamp);
      soundEngine.playMsgSent();
      triggerTransientLogo('msg-sent');
      metricsBufferRef.current.photos += 1;
      appendMessage({
        id,
        sessionId,
        senderId: profile.id,
        senderName: profile.nickname,
        senderEmoji: profile.avatarEmoji,
        type: 'photo',
        photoDataUrl: cleanDataUrl,
        timestamp,
        encrypted: true,
      });
    } catch {
      setStatusBanner('Could not process image. Please try a valid photo file.');
    }
  };

  const handleCopyRoomId = () => {
    if (!profile) return;
    soundEngine.playSuccessTick();
    void navigator.clipboard.writeText(profile.personalRoomId);
    setCopiedRoomId(true);
    setTimeout(() => setCopiedRoomId(false), 1800);
  };

  const handleShareOrCopyInvite = async (customCode?: string) => {
    if (!profile || typeof window === 'undefined') return;
    soundEngine.playSuccessTick();
    const code = customCode ?? activeRoomId ?? profile.personalRoomId;
    const url = `${window.location.origin}/?room=${encodeURIComponent(code)}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'Join me on Adda (আড্ডা)',
          text: `Tap to join my private Adda room (${code}):`,
          url,
        });
        return;
      } catch {
        // Fallback to clipboard if share cancelled or unsupported
      }
    }
    void navigator.clipboard.writeText(url);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 1800);
  };

  const openProfile = () => {
    soundEngine.playTap();
    setProfileModalOpen(true);
  };

  const blockPeerId = useCallback((peerId: string) => {
    if (!peerId) return;
    setBlockedPeerIds((prev) => {
      if (prev.includes(peerId)) return prev;
      const next = [...prev, peerId].slice(-200);
      blockedPeerIdsRef.current = next;
      try {
        localStorage.setItem(BLOCKED_PEERS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, []);

  const handleBlockOnly = async (peerId: string, peerName: string) => {
    soundEngine.playTap();
    blockPeerId(peerId);
    setReportModalTarget(null);
    if (activeTab === 'stranger') {
      await stopStranger(true);
    } else {
      await leaveRoom(true);
    }
    setStatusBanner(`Blocked ${peerName}. You won’t be matched with them again.`);
  };

  const handleSubmitReport = async (params: {
    peerId: string;
    peerName: string;
    reason: string;
    details: string;
    alsoBlock: boolean;
    includeEvidence: boolean;
  }) => {
    const evidence = params.includeEvidence
      ? messages
          .filter((m) => m.type === 'text' && (m.text ?? '').trim().length > 0)
          .slice(-20)
          .map((m) => ({
            sender: m.senderId === profile?.id ? 'Reporter' : 'Reported',
            text: m.text ?? '',
            timestamp: m.timestamp,
          }))
      : [];

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);
    let ok = false;
    try {
      const res = await fetch('/api/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          reporterPeerId: profile?.id ?? 'anonymous',
          reportedPeerId: params.peerId,
          reason: params.reason,
          details: params.details,
          evidence,
        }),
      });
      ok = res.ok;
    } catch {
      ok = false;
    } finally {
      clearTimeout(timeoutId);
    }

    if (!ok) {
      setStatusBanner('Could not reach report server. Please try again.');
      return;
    }

    if (params.alsoBlock) {
      blockPeerId(params.peerId);
    }
    setReportModalTarget(null);
    if (activeTab === 'stranger') {
      void stopStranger(true);
    } else {
      void leaveRoom(true);
    }
    setStatusBanner(
      params.alsoBlock
        ? `Report submitted and ${params.peerName} blocked.`
        : 'Report submitted for safety review.'
    );
  };

  const switchTab = (tab: ActiveTab) => {
    soundEngine.playTap();
    setActiveTab(tab);
  };

  if (!profile) {
    return (
      <div
        className={`h-[100dvh] bg-preset-${bgPreset} text-adda-muted flex items-center justify-center text-xs`}
      >
        Starting Adda (আড্ডা)...
      </div>
    );
  }

  const isConnected = peers.some((p) => p.status === 'connected');
  const isSessionActive =
    (activeTab === 'stranger' && strangerStatus !== 'idle') ||
    (activeTab === 'room' && (activeRoomId !== null || endedTab === 'room'));

  const baseLogoState: LogoAnimState =
    incomingRequests.length > 0 ||
    roomRequestStatus === 'ringing' ||
    Boolean(incomingMediaReq)
      ? 'ringing'
      : strangerStatus === 'searching' || Boolean(outgoingMediaReq)
        ? 'calling'
        : isConnected
          ? 'connected'
          : 'idle';

  const activeLogoState: LogoAnimState = transientLogoState ?? baseLogoState;

  const formatCallDuration = (secs: number) => {
    const mins = Math.floor(secs / 60)
      .toString()
      .padStart(2, '0');
    const rem = (secs % 60).toString().padStart(2, '0');
    return `${mins}:${rem}`;
  };

  const userMsgCount = messages.filter((m) => m.type !== 'system').length;
  void userMsgCount;
  const targetPeerId = sessionPeerInfo?.peerId ?? peers[0]?.peerId ?? null;
  const targetPeerName =
    sessionPeerInfo?.name ?? peers[0]?.name ?? endedPeerName ?? 'this user';
  const activeIncomingFriendReq = targetPeerId
    ? incomingFriendReqs.find((r) => r.fromPeerId === targetPeerId)
    : undefined;
  const activeFriendStatus: 'none' | 'asked' | 'incoming' | 'mutual' = targetPeerId
    ? friends.some((f) => f.peerId === targetPeerId)
      ? 'mutual'
      : activeIncomingFriendReq
        ? 'incoming'
        : friendReqSentTo.has(targetPeerId)
          ? 'asked'
          : 'none'
    : 'none';

  const searchHints = [
    'Finding someone to chat with...',
    'Setting up your private space...',
    'Still looking — hang tight',
  ];
  const activeSearchHint =
    searchHints[Math.floor(searchSeconds / 5.6) % searchHints.length];

  const stateAuraClass =
    activeLogoState === 'connected'
      ? 'bg-adda-connected'
      : activeLogoState === 'calling' || activeLogoState === 'ringing'
        ? 'bg-adda-calling'
        : '';

  return (
    <div
      className={`relative h-[100dvh] bg-preset-${bgPreset} ${stateAuraClass} transition-[background-color,box-shadow] duration-700 text-adda flex flex-col md:flex-row overflow-hidden`}
    >
      <BackgroundVectors preset={bgPreset} theme={theme} />

      {/* Desktop & Tablet Navigation Rail (80px icon rail on tablet md..lg, 256px full rail on lg+, auto-hides on tablet during calls for full stage width) */}
      <aside
        className={`relative z-10 ${
          isSessionActive ? 'hidden lg:flex' : 'hidden md:flex'
        } md:w-20 lg:w-64 shrink-0 border-r border-adda bg-adda-rail backdrop-blur-2xl flex-col justify-between transition-[width] duration-200`}
      >
        <div className="p-3 lg:p-4 space-y-6">
          {/* Brand */}
          <div className="flex items-center justify-center lg:justify-between">
            <div className="flex items-center gap-2.5">
              <TalkLogo state={activeLogoState} size="sm" />
              <div className="hidden lg:block">
                <span className="font-semibold text-base tracking-tight text-adda flex items-baseline gap-1.5 leading-none">
                  <span>Adda</span>
                  <span className="text-[11px] font-normal text-adda-muted">আড্ডা</span>
                </span>
                <span className="text-[10px] text-emerald-500 flex items-center gap-1 mt-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  {onlineCount >= 20 ? `${onlineCount} online` : 'Online'}
                </span>
              </div>
            </div>
            <span
              title="Private end-to-end connection"
              className="hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded-md surface-elevated text-[10px] text-adda-muted"
            >
              <Lock className="w-2.5 h-2.5 text-emerald-500" />
              Private
            </span>
          </div>

          {/* Nav Items */}
          <nav className="space-y-1.5">
            <button
              type="button"
              onClick={() => switchTab('stranger')}
              title="Discover"
              className={`btn-tactile w-full flex items-center justify-center lg:justify-start gap-3 px-2.5 lg:px-3.5 py-2.5 rounded-xl text-xs font-medium ${
                activeTab === 'stranger'
                  ? 'bg-indigo-500/20 text-adda font-semibold border border-indigo-500/35 shadow-sm'
                  : 'text-adda-muted hover:text-adda hover:bg-indigo-500/10'
              }`}
            >
              <Shuffle className="w-4 h-4 text-indigo-500 shrink-0" />
              <span className="hidden lg:inline">Discover</span>
            </button>

            <button
              type="button"
              onClick={() => switchTab('room')}
              title="Rooms"
              className={`btn-tactile w-full flex items-center justify-center lg:justify-start gap-3 px-2.5 lg:px-3.5 py-2.5 rounded-xl text-xs font-medium ${
                activeTab === 'room'
                  ? 'bg-indigo-500/20 text-adda font-semibold border border-indigo-500/35 shadow-sm'
                  : 'text-adda-muted hover:text-adda hover:bg-indigo-500/10'
              }`}
            >
              <Users className="w-4 h-4 text-indigo-500 shrink-0" />
              <span className="hidden lg:inline">Rooms</span>
            </button>

            <button
              type="button"
              onClick={() => switchTab('friends')}
              title="Friends"
              className={`btn-tactile w-full flex items-center justify-center lg:justify-start gap-3 px-2.5 lg:px-3.5 py-2.5 rounded-xl text-xs font-medium ${
                activeTab === 'friends'
                  ? 'bg-indigo-500/20 text-adda font-semibold border border-indigo-500/35 shadow-sm'
                  : 'text-adda-muted hover:text-adda hover:bg-indigo-500/10'
              }`}
            >
              <HeartHandshake className="w-4 h-4 text-indigo-500 shrink-0" />
              <span className="hidden lg:inline">Friends</span>
              {onlineFriendIds.size > 0 && (
                <span className="hidden lg:inline-flex ml-auto px-1.5 py-0.2 rounded-full bg-emerald-500/20 border border-emerald-500/35 text-[10px] font-semibold text-emerald-400">
                  {onlineFriendIds.size} online
                </span>
              )}
            </button>
          </nav>

          {/* Compact Personal Room Code Pill (Desktop lg+) */}
          <div className="hidden lg:block p-3.5 rounded-2xl glass-panel space-y-2">
            <div className="flex items-center justify-between text-[11px] text-adda-muted">
              <span>Your Room</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyRoomId}
                  className="btn-tactile text-indigo-500 hover:opacity-80 flex items-center gap-1"
                >
                  {copiedRoomId ? (
                    <>
                      <Check className="w-3 h-3" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      Copy
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareOrCopyInvite()}
                  title="Share invite link"
                  className="btn-tactile text-adda-muted hover:text-adda flex items-center gap-1"
                >
                  <Share2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={handleRotateRoomCode}
                  title="Generate a new room code"
                  aria-label="New room code"
                  className="btn-tactile text-adda-muted hover:text-adda flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                </button>
              </div>
            </div>
            <div className="font-mono text-xs font-semibold text-adda tracking-wide">
              {profile.personalRoomId}
            </div>
          </div>
        </div>

        {/* User Profile, Theme, Background & Sound Footer */}
        <div className="p-3 lg:p-3.5 border-t border-adda space-y-2.5">
          <div className="flex flex-col lg:flex-row items-center justify-between gap-2 px-0.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={openProfile}
                title={profile.nickname}
                className="lg:pointer-events-none"
              >
                <UserAvatar
                  name={profile.nickname}
                  color={profile.avatarColor}
                  photoUrl={profile.avatarPhotoDataUrl}
                  size="sm"
                />
              </button>
              <div className="hidden lg:block min-w-0">
                <div className="text-xs font-semibold text-adda truncate">
                  {profile.nickname}
                </div>
                <div className="text-[10px] text-adda-muted">
                  {hasSavedAlias ? 'Saved in Browser' : 'Anonymous'}
                </div>
              </div>
            </div>

            <div className="flex flex-col lg:flex-row items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={toggleTheme}
                title={
                  theme === 'dark'
                    ? 'Switch to Light Mode'
                    : 'Switch to Dark Mode'
                }
                aria-label="Toggle Light/Dark Mode"
                className="btn-tactile p-2 rounded-xl surface-elevated text-adda-muted hover:text-adda text-xs"
              >
                {theme === 'dark' ? (
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-indigo-500" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playTap();
                  setAppearanceOpen((v) => !v);
                }}
                title="Change background & theme"
                aria-label="Change background & theme"
                className={`btn-tactile p-2 rounded-xl border text-xs ${
                  appearanceOpen
                    ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-500'
                    : 'surface-elevated text-adda-muted hover:text-adda'
                }`}
              >
                <Palette className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={toggleSoundMute}
                title={soundMuted ? 'Unmute sounds' : 'Mute sounds'}
                aria-label={soundMuted ? 'Unmute sounds' : 'Mute sounds'}
                className={`btn-tactile p-2 rounded-xl border text-xs ${
                  soundMuted
                    ? 'surface-elevated text-adda-muted'
                    : 'surface-elevated text-indigo-500'
                }`}
              >
                {soundMuted ? (
                  <VolumeX className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={openProfile}
            className="hidden lg:flex btn-tactile w-full py-2 px-3 rounded-xl surface-elevated hover:opacity-90 text-xs font-medium text-adda items-center justify-center gap-1.5"
          >
            <User className="w-3.5 h-3.5 text-indigo-500" />
            Name &amp; Photo
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0 min-h-0">
        {/* Slim Mobile-Only Idle Header (hidden on md+ idle, and hidden during active calls to prevent stacked bars) */}
        {!isSessionActive && (
          <header className="md:hidden h-14 px-4 border-b border-adda flex items-center justify-between gap-2 bg-adda-bar backdrop-blur-xl shrink-0 z-20">
            <div className="flex items-center gap-2 min-w-0">
              <TalkLogo state={activeLogoState} size="sm" />
              <h1 className="text-sm font-semibold text-adda shrink-0">
                {activeTab === 'stranger' && 'Discover'}
                {activeTab === 'room' && 'Rooms'}
                {activeTab === 'friends' && 'Friends'}
              </h1>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleCopyRoomId}
                title="Copy your Room Code"
                className="btn-tactile px-2 py-1 rounded-lg surface-elevated font-mono text-[10px] text-adda-muted flex items-center gap-1"
              >
                {copiedRoomId ? (
                  <Check className="w-3 h-3 text-emerald-500" />
                ) : (
                  <Copy className="w-3 h-3 text-indigo-500" />
                )}
                <span className="hidden xs:inline">
                  {profile.personalRoomId.slice(0, 9)}
                </span>
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                title={
                  theme === 'dark'
                    ? 'Switch to Light Mode'
                    : 'Switch to Dark Mode'
                }
                aria-label="Toggle Light/Dark Mode"
                className="btn-tactile p-2 rounded-xl surface-elevated text-xs"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4 text-indigo-500" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playTap();
                  setAppearanceOpen((v) => !v);
                }}
                title="Change background & theme"
                aria-label="Change background & theme"
                className={`btn-tactile p-2 rounded-xl border text-xs ${
                  appearanceOpen
                    ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-500'
                    : 'surface-elevated text-adda-muted'
                }`}
              >
                <Palette className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={toggleSoundMute}
                title={soundMuted ? 'Unmute sounds' : 'Mute sounds'}
                aria-label={soundMuted ? 'Unmute sounds' : 'Mute sounds'}
                className={`p-2 rounded-xl border text-xs transition surface-elevated ${
                  soundMuted ? 'text-adda-muted' : 'text-indigo-500'
                }`}
              >
                {soundMuted ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={openProfile}
                className="p-1 pr-2 rounded-full surface-elevated text-xs text-adda flex items-center gap-1.5"
              >
                <UserAvatar
                  name={profile.nickname}
                  color={profile.avatarColor}
                  photoUrl={profile.avatarPhotoDataUrl}
                  size="xs"
                />
                <span className="text-[11px] font-medium">Profile</span>
              </button>
            </div>
          </header>
        )}

        {statusBanner && (
          <div className="mx-4 sm:mx-6 mt-3 p-3 rounded-2xl bg-amber-500/12 border border-amber-500/30 text-amber-500 text-xs flex items-center justify-between shrink-0 animate-panel-in">
            <span>{statusBanner}</span>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              className="text-amber-500 hover:opacity-75 ml-2"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Main Viewport */}
        {activeTab === 'friends' ? (
          <main
            key="friends-tab"
            className="flex-1 min-h-0 p-4 sm:p-6 overflow-hidden"
          >
            <FriendsView
              friends={friends}
              onlineFriendIds={onlineFriendIds}
              onCallFriend={(friend) => void callFriend(friend)}
              onUpdateFriend={(updated) => saveFriendContact(updated)}
              onRemoveFriend={(id) => removeFriendContact(id)}
              onStartDiscover={() => switchTab('stranger')}
            />
          </main>
        ) : !isSessionActive ? (
          <main
            key={activeTab}
            className="flex-1 overflow-y-auto p-4 sm:p-6 flex flex-col items-center"
          >
            {activeTab === 'stranger' ? (
              <div className="max-w-md w-full my-auto space-y-3.5">
                <div className="w-full text-center space-y-4 sm:space-y-5 p-6 sm:p-7 rounded-3xl glass-panel border border-adda">
                  <div className="mx-auto flex justify-center">
                    <TalkLogo state={activeLogoState} size="lg" />
                  </div>

                  <div className="space-y-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full surface-elevated text-[11px] font-medium text-adda-muted">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      {onlineCount >= 20 ? (
                        <span>
                          <strong className="text-adda font-semibold">
                            {onlineCount.toLocaleString()}
                          </strong>{' '}
                          people in Adda right now
                        </span>
                      ) : (
                        <span>Live &amp; Encrypted &bull; Zero Sign-Up</span>
                      )}
                    </span>

                    <div className="space-y-1">
                      <h2 className="text-2xl sm:text-[26px] font-semibold text-adda tracking-tight">
                        Jump Into an Adda{' '}
                        <span className="text-base font-normal text-adda-muted">
                          আড্ডা
                        </span>
                      </h2>
                      <p className="text-sm font-medium text-adda">
                        Real people. Zero pressure. Instant vibe.
                      </p>
                      <p className="text-xs text-adda-muted leading-relaxed">
                        Start with fast text &mdash; unlock voice, video, or photo sharing only when you both say yes.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => void startStrangerSearch()}
                      className="btn-tactile w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-sm font-semibold text-white flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/25 focus:outline-none focus:ring-2 focus:ring-indigo-400/50"
                    >
                      <MessageSquare className="w-4 h-4" />
                      Start an Adda Now
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleShareOrCopyInvite()}
                      className="btn-tactile w-full py-1.5 text-xs font-medium text-adda-muted hover:text-adda flex items-center justify-center gap-1.5"
                    >
                      <Share2 className="w-3.5 h-3.5 text-indigo-500" />
                      {copiedInvite
                        ? 'Room link copied!'
                        : 'Or invite your own circle'}
                    </button>
                  </div>
                </div>

                {/* Clear 4-pillar summary highlighting what makes Adda complete */}
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    {
                      icon: Video,
                      accent: 'text-indigo-500',
                      title: 'Voice & Video by Consent',
                      desc: 'Text first, go live only if you both agree',
                    },
                    {
                      icon: ImageIcon,
                      accent: 'text-emerald-500',
                      title: 'Moments, Not Metadata',
                      desc: 'Send EXIF-clean photos & live reactions',
                    },
                    {
                      icon: ShieldCheck,
                      accent: 'text-violet-500',
                      title: 'Gone in 10 Seconds',
                      desc: 'RAM-only chats + instant report & block',
                    },
                    {
                      icon: HeartHandshake,
                      accent: 'text-rose-500',
                      title: 'Keep the Good Vibes',
                      desc: 'Save mutual friends or host private rooms',
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.title}
                        className="p-3 rounded-2xl glass-panel border border-adda flex items-start gap-2.5 text-left"
                      >
                        <Icon className={`w-4 h-4 ${item.accent} shrink-0 mt-0.5`} />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-adda leading-tight">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-adda-muted leading-snug mt-0.5">
                            {item.desc}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <p className="px-2 text-center text-[11px] leading-relaxed text-adda-muted">
                  We keep no chat history: messages stay encrypted peer-to-peer and are cleared 10 seconds after you leave. Only reported chats are submitted for safety review. You must be 18 or older to use Adda.
                </p>
              </div>
            ) : (
              <div className="max-w-lg w-full my-auto space-y-4">
                {/* 1-Tap Invited Room Hero Banner when opened via ?room=CODE */}
                {invitedRoomCode && (
                  <div className="p-5 rounded-3xl glass-panel border border-indigo-500/40 bg-indigo-500/10 flex flex-col sm:flex-row items-center justify-between gap-4 animate-panel-in">
                    <div className="text-center sm:text-left">
                      <div className="text-[11px] font-medium text-indigo-500">
                        You&apos;ve been invited
                      </div>
                      <h2 className="text-base font-semibold text-adda">
                        Join Room{' '}
                        <span className="font-mono">{invitedRoomCode}</span>
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => void requestJoinRoom(invitedRoomCode)}
                      className="btn-tactile w-full sm:w-auto px-5 py-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-xs font-semibold text-white flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/25"
                    >
                      <PhoneCall className="w-4 h-4" />
                      Join Call Now
                    </button>
                  </div>
                )}

                {/* Compact Your Room Invite Strip */}
                <div className="p-4 rounded-3xl glass-panel flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-[11px] font-medium text-emerald-500">
                      Your Private Room
                    </div>
                    <div className="font-mono text-sm font-semibold text-adda truncate">
                      {profile.personalRoomId}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleCopyRoomId}
                      className="btn-tactile px-3 py-2 rounded-xl surface-elevated hover:opacity-90 text-xs font-medium text-adda flex items-center gap-1.5"
                    >
                      {copiedRoomId ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-adda-muted" />
                      )}
                      <span>{copiedRoomId ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleShareOrCopyInvite()}
                      className="btn-tactile px-3 py-2 rounded-xl surface-elevated hover:opacity-90 text-xs font-medium text-adda flex items-center gap-1.5"
                    >
                      <Share2 className="w-3.5 h-3.5 text-indigo-500" />
                      <span>{copiedInvite ? 'Copied Link' : 'Share Link'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRotateRoomCode}
                      title="Generate a new room code"
                      aria-label="Generate new room code"
                      className="btn-tactile p-2 rounded-xl surface-elevated hover:opacity-90 text-adda-muted hover:text-adda flex items-center justify-center"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void hostRoom(profile.personalRoomId)}
                      className="btn-tactile px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1.5"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Open</span>
                    </button>
                  </div>
                </div>

                {/* Primary Join / Call a Friend Hero Card */}
                <div className="p-6 sm:p-7 rounded-3xl glass-panel space-y-4">
                  <div className="space-y-1">
                    <div className="text-xs font-medium text-indigo-500">
                      Call a Friend
                    </div>
                    <h2 className="text-lg font-semibold text-adda">
                      Enter Room Code or Invite Link
                    </h2>
                  </div>

                  <div className="relative">
                    <input
                      type="text"
                      value={roomInput}
                      onChange={(e) =>
                        setRoomInput(parseRoomCodeInput(e.target.value))
                      }
                      onKeyDown={(e) => {
                        if (
                          e.key === 'Enter' &&
                          roomInput.trim() &&
                          roomRequestStatus !== 'ringing'
                        ) {
                          void requestJoinRoom();
                        }
                      }}
                      placeholder="ADDA-XXXX-XXXX"
                      className="w-full pl-4 pr-20 py-3 rounded-2xl bg-adda-input border border-adda text-adda placeholder:text-adda-muted text-sm font-mono uppercase focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playTap();
                        void navigator.clipboard
                          ?.readText()
                          .then((txt) => {
                            if (txt) setRoomInput(parseRoomCodeInput(txt));
                          })
                          .catch(() => {});
                      }}
                      title="Paste Room Code or Invite Link"
                      className="btn-tactile absolute right-2 top-1/2 -translate-y-1/2 px-2.5 py-1.5 rounded-xl surface-elevated hover:opacity-90 text-[11px] font-medium text-adda-muted hover:text-adda flex items-center gap-1"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5 text-indigo-500" />
                      Paste
                    </button>
                  </div>

                  {roomRequestStatus === 'declined' && (
                    <p className="text-xs text-rose-400">
                      They aren&apos;t available right now.
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => void requestJoinRoom()}
                    disabled={
                      !roomInput.trim() || roomRequestStatus === 'ringing'
                    }
                    className="btn-tactile w-full py-3.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-45 text-sm font-semibold text-white flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/25"
                  >
                    <PhoneCall className="w-4 h-4" />
                    {roomRequestStatus === 'ringing'
                      ? 'Calling...'
                      : 'Call Now'}
                  </button>
                </div>
              </div>
            )}
          </main>
        ) : (
          /* Active Session View (Single Unified Session Bar + Stage/Chat) */
          <main className="flex-1 flex flex-col min-h-0 p-3 sm:p-5 gap-3 overflow-hidden">
            {/* Waiting / Ringing Overlay */}
            {!isConnected && strangerStatus !== 'ended' && endedTab === null ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-4">
                <div className="w-full max-w-md p-8 rounded-3xl glass-panel text-center space-y-5 animate-panel-in">
                  <div className="flex justify-center py-2">
                    <TalkLogo
                      state={
                        roomRequestStatus === 'ringing' ? 'calling' : 'calling'
                      }
                      size="lg"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-base font-semibold text-adda">
                      {roomRequestStatus === 'ringing'
                        ? `Calling ${activeRoomId}...`
                        : isRoomHost
                          ? `Room ${activeRoomId} is Open`
                          : activeTab === 'stranger' &&
                              strangerStatus === 'connected'
                            ? `Connecting to ${sessionPeerInfo?.name ?? 'someone'}...`
                            : activeSearchHint}
                    </h2>
                    <p className="text-xs text-adda-muted">
                      {roomRequestStatus === 'ringing'
                        ? hostOnline
                          ? 'Your friend is online — waiting for them to answer.'
                          : 'Waiting for them to open Adda and answer.'
                        : isRoomHost
                          ? 'Share your room link so friends can join in one tap.'
                          : activeTab === 'stranger' &&
                              strangerStatus === 'connected'
                            ? 'Establishing encrypted peer-to-peer link...'
                            : 'You’ll start in private text chat as soon as you match.'}
                    </p>
                  </div>

                  {/* 6s Quiet-Lobby Viral Invite Fallback */}
                  {activeTab === 'stranger' &&
                    strangerStatus === 'searching' &&
                    searchSeconds >= 6 && (
                      <div className="p-3.5 rounded-2xl surface-elevated space-y-2 animate-panel-in">
                        <p className="text-[11px] text-adda-muted">
                          Quiet right now? Invite a friend to your private room.
                        </p>
                        <button
                          type="button"
                          onClick={() => void handleShareOrCopyInvite()}
                          className="btn-tactile w-full py-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-xs font-medium text-indigo-500 flex items-center justify-center gap-1.5"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          {copiedInvite
                            ? 'Invite Link Copied!'
                            : 'Share Invite Link'}
                        </button>
                      </div>
                    )}

                  <div className="flex items-center justify-center gap-2 pt-1">
                    {isRoomHost && (
                      <button
                        type="button"
                        onClick={() => void handleShareOrCopyInvite()}
                        className="btn-tactile px-4 py-2.5 rounded-xl surface-elevated hover:opacity-90 text-xs font-semibold text-adda flex items-center gap-1.5"
                      >
                        <Share2 className="w-3.5 h-3.5 text-indigo-500" />
                        {copiedInvite ? 'Copied Link' : 'Share Invite'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void (activeTab === 'stranger'
                          ? stopStranger(endedTab === 'stranger')
                          : leaveRoom(endedTab === 'room'))
                      }
                      className="btn-tactile px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white flex items-center gap-1.5"
                    >
                      <PhoneOff className="w-3.5 h-3.5" />
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* Connected or Post-Disconnect Chat Session */
              <>
                {/* Single Unified 52px Session Bar (strictly single-row on mobile) */}
                <div className="flex items-center justify-between gap-2 px-3 sm:px-3.5 py-2 rounded-2xl glass-panel shrink-0">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <div className="hidden sm:block shrink-0">
                      <TalkLogo state={activeLogoState} size="sm" />
                    </div>
                    {peers.length > 0 ? (
                      peers.slice(0, 1).map((p) => (
                        <div
                          key={p.peerId}
                          className="flex items-center gap-2 min-w-0"
                        >
                          <UserAvatar
                            name={p.name}
                            color={p.color}
                            photoUrl={p.photoUrl}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-adda truncate flex items-center gap-1">
                              <span className="truncate">{p.name}</span>
                              <Lock
                                className="w-3 h-3 text-emerald-500 shrink-0"
                                aria-label="Private connection"
                              />
                            </div>
                            <div className="text-[10px] text-emerald-500 flex items-center gap-1">
                              {callMode !== 'text' && (
                                <span className="inline-flex items-end gap-0.5 h-2.5">
                                  <span className="w-0.5 h-2.5 bg-emerald-500 rounded-full animate-wave-bar" />
                                  <span
                                    style={{ animationDelay: '0.2s' }}
                                    className="w-0.5 h-2.5 bg-emerald-500 rounded-full animate-wave-bar"
                                  />
                                  <span
                                    style={{ animationDelay: '0.4s' }}
                                    className="w-0.5 h-2.5 bg-emerald-500 rounded-full animate-wave-bar"
                                  />
                                </span>
                              )}
                              <span className="truncate">
                                {peers.length > 1
                                  ? `${peers.length} in call`
                                  : callMode === 'text'
                                    ? 'Text Chat'
                                    : callMode === 'audio'
                                      ? 'Voice Call'
                                      : 'Video Call'}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="text-xs font-semibold text-adda-muted truncate">
                        Chat ended
                      </div>
                    )}

                    {isConnected && (
                      <span className="px-1.5 sm:px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 font-mono text-[10px] sm:text-[11px] flex items-center gap-1 shrink-0">
                        <Clock className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                        {formatCallDuration(callSeconds)}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isConnected &&
                      targetPeerId &&
                      peers.length <= 1 &&
                      (activeFriendStatus === 'mutual' ? (
                        <span
                          title="Saved in your Friends tab"
                          className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-semibold text-emerald-500"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          Friends
                        </span>
                      ) : activeFriendStatus === 'incoming' &&
                        activeIncomingFriendReq ? (
                        <button
                          type="button"
                          onClick={() =>
                            void acceptFriendRequest(activeIncomingFriendReq)
                          }
                          className="btn-tactile p-2 sm:px-2.5 sm:py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Accept Friend</span>
                        </button>
                      ) : activeFriendStatus === 'asked' ? (
                        <span className="px-2 sm:px-2.5 py-1.5 rounded-xl surface-elevated text-[11px] text-indigo-400 font-medium inline-flex items-center gap-1">
                          <Check className="w-3 h-3" />
                          <span className="hidden sm:inline">Asked</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void sendFriendInvite()}
                          title="Keep in Touch — add to Friends"
                          className="btn-tactile p-2 sm:px-2.5 sm:py-1.5 rounded-xl surface-elevated hover:bg-emerald-500/15 text-xs font-medium text-adda flex items-center gap-1"
                        >
                          <UserPlus className="w-3.5 h-3.5 text-emerald-500" />
                          <span className="hidden sm:inline">Keep in Touch</span>
                        </button>
                      ))}

                    {activeTab === 'room' &&
                      activeRoomId &&
                      !activeRoomId.startsWith('PAIR-') && (
                      <button
                        type="button"
                        onClick={() => void handleShareOrCopyInvite()}
                        title="Share Room Invite"
                        className="btn-tactile p-2 sm:px-2.5 sm:py-1.5 rounded-xl surface-elevated hover:opacity-90 text-xs font-medium text-adda flex items-center gap-1"
                      >
                        <Share2 className="w-3.5 h-3.5 text-indigo-500" />
                        <span className="hidden sm:inline">
                          {copiedInvite ? 'Copied' : 'Invite'}
                        </span>
                      </button>
                    )}

                    {isConnected &&
                      (outgoingMediaReq ? (
                        <button
                          type="button"
                          onClick={() => void cancelMediaUpgrade()}
                          className="px-2.5 py-1.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-500 text-[11px] sm:text-xs font-medium flex items-center gap-1 animate-pulse max-w-[140px] sm:max-w-none truncate"
                        >
                          <span className="truncate">
                            Asking {outgoingMediaReq === 'video' ? 'video' : 'voice'}&hellip;
                          </span>
                        </button>
                      ) : (
                        <>
                          {callMode === 'text' && (
                            <button
                              type="button"
                              onClick={() => void requestMediaUpgrade('audio')}
                              className="btn-tactile p-2 sm:px-3 sm:py-1.5 rounded-xl surface-elevated hover:opacity-90 text-xs font-medium text-adda flex items-center gap-1.5"
                              title="Ask to start voice call"
                            >
                              <Mic className="w-3.5 h-3.5 text-emerald-500" />
                              <span className="hidden sm:inline">Voice</span>
                            </button>
                          )}
                          {callMode !== 'video' && (
                            <button
                              type="button"
                              onClick={() => void requestMediaUpgrade('video')}
                              className="btn-tactile p-2 sm:px-3 sm:py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white flex items-center gap-1.5"
                              title="Ask to start video call"
                            >
                              <Video className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Video</span>
                            </button>
                          )}
                        </>
                      ))}

                    {targetPeerId && peers.length <= 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playTap();
                          setReportModalTarget({
                            peerId: targetPeerId,
                            peerName: targetPeerName,
                          });
                        }}
                        title="Report or block user"
                        aria-label="Report or block user"
                        className="btn-tactile p-1.5 rounded-xl surface-elevated text-adda-muted hover:text-rose-500"
                      >
                        <Flag className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playTap();
                        setAppearanceOpen((v) => !v);
                      }}
                      title="Change background & theme"
                      aria-label="Change background & theme"
                      className="hidden sm:flex btn-tactile p-1.5 rounded-xl surface-elevated text-adda-muted hover:text-adda"
                    >
                      <Palette className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={toggleSoundMute}
                      title={soundMuted ? 'Unmute sounds' : 'Mute sounds'}
                      aria-label={soundMuted ? 'Unmute sounds' : 'Mute sounds'}
                      className="hidden sm:flex btn-tactile p-1.5 rounded-xl surface-elevated text-adda-muted hover:text-adda"
                    >
                      {soundMuted ? (
                        <VolumeX className="w-4 h-4" />
                      ) : (
                        <Volume2 className="w-4 h-4 text-indigo-500" />
                      )}
                    </button>

                    <button
                      type="button"
                      aria-label={
                        activeTab === 'stranger'
                          ? 'End Chat'
                          : isRoomHost
                            ? 'Close Room'
                            : 'Leave Room'
                      }
                      onClick={() =>
                        void (activeTab === 'stranger'
                          ? stopStranger(endedTab === 'stranger')
                          : leaveRoom(endedTab === 'room'))
                      }
                      className="btn-tactile p-2 sm:px-3 sm:py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white flex items-center gap-1.5"
                    >
                      <PhoneOff className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">
                        {activeTab === 'stranger'
                          ? 'End'
                          : isRoomHost
                            ? 'Close'
                            : 'Leave'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Mobile Stage / Chat Segmented Toggle during Voice/Video Calls */}
                {callMode !== 'text' && (
                  <div className="lg:hidden grid grid-cols-2 gap-1 p-1 rounded-2xl glass-panel shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playTap();
                        setMobileCallView('stage');
                      }}
                      className={`btn-tactile py-1.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 ${
                        mobileCallView === 'stage'
                          ? 'bg-indigo-600 text-white'
                          : 'text-adda-muted'
                      }`}
                    >
                      <Video className="w-3.5 h-3.5" />
                      Stage
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playTap();
                        setMobileCallView('chat');
                        setUnreadChatCount(0);
                      }}
                      className={`btn-tactile py-1.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 ${
                        mobileCallView === 'chat'
                          ? 'bg-indigo-600 text-white'
                          : 'text-adda-muted'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Chat</span>
                      {unreadChatCount > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-[10px] text-white font-bold">
                          {unreadChatCount}
                        </span>
                      )}
                    </button>
                  </div>
                )}

                {/* Content Layout: Full-Width Chat in Text Mode; Stage + Chat in Voice/Video (VideoGrid always mounted so audio never drops!) */}
                {callMode === 'text' ? (
                  <div className="flex-1 min-h-0 max-w-3xl w-full mx-auto flex flex-col">
                    <ChatPanel
                      messages={messages}
                      selfId={profile.id}
                      peers={peers}
                      disabled={!isConnected}
                      headerTitle={
                        activeTab === 'room' && activeRoomId
                          ? `Room ${activeRoomId}`
                          : peers[0]?.name
                            ? `Chat with ${peers[0].name}`
                            : 'Live Chat'
                      }
                      endedPeerName={endedPeerName}
                      endCountdown={endCountdown}
                      friendStatus={activeFriendStatus}
                      onAddFriend={() => void sendFriendInvite()}
                      onAcceptFriend={() => {
                        if (activeIncomingFriendReq) {
                          void acceptFriendRequest(activeIncomingFriendReq);
                        }
                      }}
                      onFindNext={
                        activeTab === 'stranger'
                          ? () => void startStrangerSearch()
                          : undefined
                      }
                      onCloseEnded={() => void dismissEndedSession()}
                      onReportUser={
                        targetPeerId && peers.length <= 1
                          ? () => {
                              soundEngine.playTap();
                              setReportModalTarget({
                                peerId: targetPeerId,
                                peerName: targetPeerName,
                              });
                            }
                          : undefined
                      }
                      onBlockUser={
                        targetPeerId && peers.length <= 1
                          ? () => void handleBlockOnly(targetPeerId, targetPeerName)
                          : undefined
                      }
                      onSendText={(t, r) => void handleSendText(t, r)}
                      onSendPhoto={(f) => void handleSendPhoto(f)}
                      onReact={(id, em) => void handleReact(id, em)}
                      onTypingChange={(typing) =>
                        void meshRef.current?.broadcastTyping(typing)
                      }
                    />
                  </div>
                ) : (
                  <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3">
                    {/* Keep VideoGrid mounted even when mobileCallView==='chat' so <audio> stays live */}
                    <div
                      className={`${
                        mobileCallView === 'chat' ? 'hidden lg:flex' : 'flex'
                      } flex-1 flex-col justify-between gap-3 min-w-0 min-h-0`}
                    >
                      <div className="flex-1 flex items-center justify-center min-h-0 overflow-y-auto py-1">
                        <VideoGrid
                          profile={profile}
                          localStream={
                            isScreenSharing && screenStream
                              ? screenStream
                              : localStream
                          }
                          localAudioMuted={audioMuted}
                          localVideoOff={videoOff && !isScreenSharing}
                          isScreenSharing={isScreenSharing}
                          peers={peers}
                        />
                      </div>

                      {/* Floating Call Control Dock (FaceTime-style pill with 44px touch targets) */}
                      <div className="flex flex-wrap items-center justify-center gap-2 py-2 px-4 rounded-full glass-panel mx-auto shrink-0">
                        {localStream && (
                          <>
                            <button
                              type="button"
                              onClick={toggleAudio}
                              className={`btn-tactile min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full border ${
                                audioMuted
                                  ? 'bg-rose-500/20 border-rose-500/40 text-rose-500'
                                  : 'surface-elevated text-adda hover:opacity-90'
                              }`}
                              title={audioMuted ? 'Unmute' : 'Mute'}
                            >
                              {audioMuted ? (
                                <MicOff className="w-4 h-4" />
                              ) : (
                                <Mic className="w-4 h-4" />
                              )}
                            </button>

                            {localStream.getVideoTracks().length > 0 && (
                              <button
                                type="button"
                                onClick={toggleVideo}
                                className={`btn-tactile min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full border ${
                                  videoOff
                                    ? 'bg-rose-500/20 border-rose-500/40 text-rose-500'
                                    : 'surface-elevated text-adda hover:opacity-90'
                                }`}
                                title={videoOff ? 'Start Camera' : 'Stop Camera'}
                              >
                                {videoOff ? (
                                  <VideoOff className="w-4 h-4" />
                                ) : (
                                  <Video className="w-4 h-4" />
                                )}
                              </button>
                            )}
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => void toggleScreenShare()}
                          className={`btn-tactile min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full border ${
                            isScreenSharing
                              ? 'bg-indigo-500/25 border-indigo-500/50 text-indigo-500'
                              : 'surface-elevated text-adda hover:opacity-90'
                          }`}
                          title={
                            isScreenSharing
                              ? 'Stop Screen Share'
                              : 'Share Screen'
                          }
                        >
                          <MonitorUp className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={downgradeToText}
                          className="btn-tactile min-h-[44px] px-4 rounded-full surface-elevated hover:opacity-90 text-xs font-medium text-adda flex items-center gap-1.5"
                          title="Return to Text Chat"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Text Only</span>
                        </button>
                      </div>
                    </div>

                    <div
                      className={`${
                        mobileCallView === 'stage' ? 'hidden lg:flex' : 'flex'
                      } w-full lg:w-96 flex-1 lg:flex-initial shrink-0 flex-col min-h-0`}
                    >
                      <ChatPanel
                        messages={messages}
                        selfId={profile.id}
                        peers={peers}
                        disabled={!isConnected}
                        hideHeader
                        endedPeerName={endedPeerName}
                        endCountdown={endCountdown}
                        friendStatus={activeFriendStatus}
                        onAddFriend={() => void sendFriendInvite()}
                        onAcceptFriend={() => {
                          if (activeIncomingFriendReq) {
                            void acceptFriendRequest(activeIncomingFriendReq);
                          }
                        }}
                        onFindNext={
                          activeTab === 'stranger'
                            ? () => void startStrangerSearch()
                            : undefined
                        }
                        onCloseEnded={() => void dismissEndedSession()}
                        onReportUser={
                          targetPeerId && peers.length <= 1
                            ? () => {
                                soundEngine.playTap();
                                setReportModalTarget({
                                  peerId: targetPeerId,
                                  peerName: targetPeerName,
                                });
                              }
                            : undefined
                        }
                        onBlockUser={
                          targetPeerId && peers.length <= 1
                            ? () => void handleBlockOnly(targetPeerId, targetPeerName)
                            : undefined
                        }
                        onSendText={(t, r) => void handleSendText(t, r)}
                        onSendPhoto={(f) => void handleSendPhoto(f)}
                        onReact={(id, em) => void handleReact(id, em)}
                        onTypingChange={(typing) =>
                          void meshRef.current?.broadcastTyping(typing)
                        }
                      />
                    </div>
                  </div>
                )}
              </>
            )}
          </main>
        )}

        {/* Floating Glass Pill Mobile Bottom Navigation Bar */}
        {!isSessionActive && (
          <nav className="md:hidden shrink-0 mx-3 mb-[max(0.625rem,env(safe-area-inset-bottom))] rounded-2xl glass-panel px-2 py-1.5 grid grid-cols-3 gap-1.5 z-20">
            <button
              type="button"
              onClick={() => switchTab('stranger')}
              className={`btn-tactile flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium ${
                activeTab === 'stranger'
                  ? 'text-adda font-semibold bg-indigo-500/20 border border-indigo-500/35'
                  : 'text-adda-muted'
              }`}
            >
              <Shuffle className="w-4 h-4 mb-0.5" />
              Discover
            </button>
            <button
              type="button"
              onClick={() => switchTab('room')}
              className={`btn-tactile flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium ${
                activeTab === 'room'
                  ? 'text-adda font-semibold bg-indigo-500/20 border border-indigo-500/35'
                  : 'text-adda-muted'
              }`}
            >
              <Users className="w-4 h-4 mb-0.5" />
              Rooms
            </button>
            <button
              type="button"
              onClick={() => switchTab('friends')}
              className={`relative btn-tactile flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium ${
                activeTab === 'friends'
                  ? 'text-adda font-semibold bg-indigo-500/20 border border-indigo-500/35'
                  : 'text-adda-muted'
              }`}
            >
              <HeartHandshake className="w-4 h-4 mb-0.5" />
              <span>Friends</span>
              {onlineFriendIds.size > 0 && (
                <span className="absolute top-1.5 right-6 w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              )}
            </button>
          </nav>
        )}
      </div>

      {/* Appearance & Background Selector Popover */}
      {appearanceOpen && (
        <>
          <div
            onClick={() => setAppearanceOpen(false)}
            className="fixed inset-0 z-40"
          />
          <div
            role="dialog"
            aria-label="Theme and background selector"
            className="fixed top-16 right-4 md:top-auto md:right-auto md:bottom-20 md:left-24 lg:left-4 z-50 w-80 max-w-[calc(100vw-2rem)] max-h-[80dvh] overflow-y-auto rounded-3xl bg-adda-popover border border-adda shadow-2xl p-4 space-y-4 animate-panel-in"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-adda">
                <Palette className="w-4 h-4 text-indigo-500" />
                <span>Appearance</span>
              </div>
              <button
                type="button"
                onClick={() => setAppearanceOpen(false)}
                className="p-1 rounded-lg text-adda-muted hover:text-adda"
                aria-label="Close appearance menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Dark / Light Mode Segmented Toggle */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-adda-muted">
                Theme Mode
              </div>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl surface-elevated">
                <button
                  type="button"
                  onClick={() => applyTheme('light')}
                  className={`btn-tactile py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 ${
                    theme === 'light'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-adda-muted hover:text-adda'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  White
                </button>
                <button
                  type="button"
                  onClick={() => applyTheme('dark')}
                  className={`btn-tactile py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 ${
                    theme === 'dark'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-adda-muted hover:text-adda'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  Dark
                </button>
              </div>
            </div>

            {/* Modern Background Preset Visual Gallery */}
            <div className="space-y-2">
              <div className="text-[11px] font-medium text-adda-muted">
                Modern Backgrounds
              </div>
              <div className="grid grid-cols-2 gap-2">
                {BACKGROUND_PRESETS.map((preset) => {
                  const active = bgPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => selectBgPreset(preset.id)}
                      className={`btn-tactile group relative overflow-hidden rounded-2xl border p-2 text-left transition ${
                        preset.id === 'minimal' ? 'col-span-2' : ''
                      } ${
                        active
                          ? 'bg-indigo-500/18 border-indigo-500/50 text-adda ring-1 ring-indigo-500/40'
                          : 'surface-elevated text-adda-muted hover:text-adda'
                      }`}
                    >
                      <div
                        className="h-9 w-full rounded-xl mb-1.5 relative overflow-hidden border border-white/15"
                        style={{ background: preset.swatch }}
                      >
                        <div className="absolute inset-0 bg-gradient-to-tr from-black/25 via-transparent to-white/25" />
                        {active && (
                          <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-white text-indigo-600 flex items-center justify-center shadow">
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-semibold text-adda leading-tight truncate">
                        {preset.label}
                      </div>
                      <div className="text-[10px] text-adda-muted leading-tight truncate">
                        {preset.tagline}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Unified Top-Center Frosted Call, Keep-in-Touch & Upgrade Banner */}
      {(incomingRequests.length > 0 ||
        incomingFriendReqs.length > 0 ||
        incomingMediaReq) && (
        <>
          <div className="pointer-events-none fixed inset-x-0 top-0 h-32 bg-gradient-to-b from-black/50 to-transparent z-40" />
          <div className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-50 max-w-sm w-[calc(100%-1.5rem)] space-y-2">
          {incomingFriendReqs.map((req) => (
            <div
              key={req.requestId}
              className="animate-toast-in p-4 rounded-3xl glass-panel border border-emerald-400/50 space-y-3"
            >
              <div className="flex items-center gap-3">
                <TalkLogo state="ringing" size="sm" />
                <UserAvatar
                  name={req.fromName}
                  color={req.fromColor}
                  photoUrl={req.fromPhotoUrl}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-adda truncate flex items-center gap-1.5">
                    <UserPlus className="w-3.5 h-3.5 text-emerald-500" />
                    Keep in Touch?
                  </p>
                  <p className="text-xs text-adda-muted truncate">
                    {req.fromName} wants to add you as a Friend
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void acceptFriendRequest(req)}
                  className="btn-tactile min-h-[44px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  Accept
                </button>
                <button
                  type="button"
                  onClick={() => void declineFriendRequest(req)}
                  className="btn-tactile min-h-[44px] rounded-2xl surface-elevated hover:opacity-90 text-xs font-semibold text-adda flex items-center justify-center gap-1.5"
                >
                  <X className="w-4 h-4" />
                  Not now
                </button>
              </div>
            </div>
          ))}

          {incomingRequests.map((req) => (
            <div
              key={req.requestId}
              className="animate-toast-in p-4 rounded-3xl glass-panel border border-indigo-400/50 space-y-3"
            >
              <div className="flex items-center gap-3">
                <TalkLogo state="ringing" size="sm" />
                <UserAvatar
                  name={req.fromName}
                  color={req.fromColor}
                  photoUrl={req.fromPhotoUrl}
                  size="md"
                  ringing
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-adda truncate flex items-center gap-1.5">
                    <PhoneIncoming className="w-3.5 h-3.5 text-emerald-500" />
                    Incoming Call
                  </p>
                  <p className="text-xs text-adda-muted truncate">
                    {req.fromName} wants to chat
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void acceptJoinRequest(req)}
                  className="btn-tactile min-h-[44px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  Accept
                </button>
                <button
                  type="button"
                  onClick={() => void declineJoinRequest(req)}
                  className="btn-tactile min-h-[44px] rounded-2xl surface-elevated hover:opacity-90 text-xs font-semibold text-adda flex items-center justify-center gap-1.5"
                >
                  <X className="w-4 h-4" />
                  Decline
                </button>
              </div>
            </div>
          ))}

          {incomingMediaReq && (
            <div className="animate-toast-in p-4 rounded-3xl glass-panel border border-emerald-400/50 space-y-3">
              <div className="flex items-center gap-3">
                <TalkLogo state="ringing" size="sm" />
                <UserAvatar
                  name={incomingMediaReq.fromName}
                  color={incomingMediaReq.fromColor}
                  size="md"
                  ringing
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-adda truncate flex items-center gap-1.5">
                    {incomingMediaReq.kind === 'video' ? (
                      <Video className="w-3.5 h-3.5 text-indigo-500" />
                    ) : (
                      <Mic className="w-3.5 h-3.5 text-emerald-500" />
                    )}
                    {incomingMediaReq.kind === 'video'
                      ? 'Video Call Request'
                      : 'Voice Call Request'}
                  </p>
                  <p className="text-xs text-adda-muted truncate">
                    {incomingMediaReq.fromName} wants to turn on{' '}
                    {incomingMediaReq.kind === 'video'
                      ? 'voice & video'
                      : 'voice'}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void allowMediaUpgrade(incomingMediaReq)}
                  className="btn-tactile min-h-[44px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  Allow
                </button>
                <button
                  type="button"
                  onClick={() => void declineMediaUpgrade(incomingMediaReq)}
                  className="btn-tactile min-h-[44px] rounded-2xl surface-elevated hover:opacity-90 text-xs font-semibold text-adda flex items-center justify-center gap-1.5"
                >
                  <X className="w-4 h-4" />
                  Decline
                </button>
              </div>
            </div>
          )}
          </div>
        </>
      )}

      {/* Non-blocking Name & Profile Photo Modal (Browser-Only Convenience) */}
      <ProfileModal
        open={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        hasSavedAlias={hasSavedAlias}
        currentProfile={profile}
        onSaveAlias={handleSaveAlias}
        onResetAlias={handleResetAlias}
      />

      {/* Safety Report & Block Modal */}
      <ReportModal
        target={reportModalTarget}
        onClose={() => setReportModalTarget(null)}
        onBlockOnly={(peerId, peerName) => void handleBlockOnly(peerId, peerName)}
        onSubmitReport={handleSubmitReport}
      />
    </div>
  );
}
