export type UserMode = 'guest' | 'profile';

export type CallMode = 'text' | 'audio' | 'video';

export type ActiveTab = 'stranger' | 'room' | 'friends';

export interface UserProfile {
  id: string;
  mode: UserMode;
  nickname: string;
  avatarEmoji: string;
  avatarColor: string;
  avatarPhotoDataUrl?: string;
  personalRoomId: string;
  createdAt: number;
}

export interface MessageReplyPreview {
  id: string;
  senderName: string;
  text?: string;
  type: 'text' | 'photo';
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  senderId: string;
  senderName: string;
  senderEmoji: string;
  type: 'text' | 'photo' | 'system';
  text?: string;
  photoDataUrl?: string;
  timestamp: number;
  encrypted?: boolean;
  seenAt?: number;
  reactions?: Record<string, string[]>;
  replyTo?: MessageReplyPreview;
}

export interface FriendContact {
  id: string;
  peerId: string;
  pairChannelId: string;
  name: string;
  avatarColor: string;
  photoUrl?: string;
  note?: string;
  publicKeyJwk?: JsonWebKey;
  addedAt: number;
  lastTalkedAt: number;
}

export interface IncomingFriendRequest {
  requestId: string;
  fromPeerId: string;
  fromName: string;
  fromColor: string;
  fromPhotoUrl?: string;
  pairChannelId: string;
  publicKeyJwk?: JsonWebKey;
  timestamp: number;
}

export interface JoinRequest {
  requestId: string;
  fromPeerId: string;
  fromName: string;
  fromEmoji: string;
  fromColor: string;
  fromPhotoUrl?: string;
  mode: CallMode;
  roomId: string;
  isFriendCall?: boolean;
  publicKeyJwk?: JsonWebKey;
  timestamp: number;
}

export interface RoomParticipantInfo {
  peerId: string;
  name: string;
  emoji: string;
  color: string;
  photoUrl?: string;
  mode: CallMode;
  publicKeyJwk?: JsonWebKey;
}

export interface PeerConnectionState {
  peerId: string;
  name: string;
  emoji: string;
  color: string;
  photoUrl?: string;
  mode: CallMode;
  status: 'connecting' | 'connected' | 'disconnected';
  remoteStream?: MediaStream;
  safetyCode?: string;
  isTyping?: boolean;
  audioMuted?: boolean;
  videoOff?: boolean;
}
