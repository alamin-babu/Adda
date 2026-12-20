'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  MicOff,
  Minimize2,
  MonitorUp,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { UserAvatar } from '@/components/UserAvatar';
import type { PeerConnectionState, UserProfile } from '@/types/talk';

function useIsSpeaking(stream?: MediaStream | null, disabled?: boolean): boolean {
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    if (!stream || disabled) {
      return;
    }
    const audioTracks = stream.getAudioTracks().filter((t) => t.readyState === 'live');
    if (audioTracks.length === 0) return;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    let ctx: AudioContext | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let lastSpokeAt = 0;

    try {
      ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      const source = ctx.createMediaStreamSource(new MediaStream(audioTracks));
      source.connect(analyser);

      const data = new Uint8Array(analyser.fftSize);
      timer = setInterval(() => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        const now = Date.now();
        if (rms > 0.022) {
          lastSpokeAt = now;
          setSpeaking(true);
        } else if (now - lastSpokeAt > 300) {
          setSpeaking(false);
        }
      }, 100);
    } catch {
      // Ignore AudioContext errors
    }

    return () => {
      if (timer) clearInterval(timer);
      setSpeaking(false);
      if (ctx) {
        void ctx.close().catch(() => {});
      }
    };
  }, [stream, disabled]);

  return speaking && !disabled;
}

function StreamTile({
  stream,
  muted,
  mirrored,
  name,
  color,
  photoUrl,
  status,
  audioMuted,
  videoOff,
  isSelf,
  isScreenSharing,
  isPinned,
  isPip,
  isStageSingle,
  onTogglePin,
}: {
  stream?: MediaStream | null;
  muted?: boolean;
  mirrored?: boolean;
  name: string;
  color: string;
  photoUrl?: string;
  status?: string;
  audioMuted?: boolean;
  videoOff?: boolean;
  isSelf?: boolean;
  isScreenSharing?: boolean;
  isPinned?: boolean;
  isPip?: boolean;
  isStageSingle?: boolean;
  onTogglePin?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);

  const trackCount = stream?.getTracks().length ?? 0;
  const hasAudio = Boolean(
    stream && stream.getAudioTracks().some((t) => t.readyState === 'live')
  );
  const hasVideo = Boolean(
    stream &&
      stream
        .getVideoTracks()
        .some((t) => t.enabled && t.readyState === 'live')
  );
  const isSpeaking = useIsSpeaking(stream, Boolean(audioMuted));

  useEffect(() => {
    const el = videoRef.current;
    if (el && stream) {
      if (el.srcObject !== stream) {
        el.srcObject = stream;
      }
      void el.play().catch(() => {});
    }
  }, [stream, hasVideo, trackCount]);

  useEffect(() => {
    if (muted || isSelf) return;
    const audioEl = audioRef.current;
    if (!audioEl || !stream) return;

    if (audioEl.srcObject !== stream) {
      audioEl.srcObject = stream;
    }
    audioEl.muted = speakerMuted;
    audioEl.volume = 1.0;

    if (!speakerMuted) {
      audioEl
        .play()
        .then(() => setAudioBlocked(false))
        .catch(() => setAudioBlocked(true));
    }
  }, [stream, muted, isSelf, trackCount, hasAudio, speakerMuted]);

  const handleSpeakerTap = () => {
    const audioEl = audioRef.current;
    if (!audioEl) return;

    if (audioBlocked || audioEl.paused) {
      audioEl.muted = false;
      audioEl.volume = 1.0;
      setSpeakerMuted(false);
      void audioEl
        .play()
        .then(() => setAudioBlocked(false))
        .catch(() => setAudioBlocked(true));
    } else {
      const next = !speakerMuted;
      audioEl.muted = next;
      setSpeakerMuted(next);
    }
  };

  return (
    <div
      className={`group relative overflow-hidden flex items-center justify-center transition-all duration-200 ${
        isPip
          ? 'w-24 aspect-[3/4] sm:w-36 sm:aspect-video rounded-2xl bg-zinc-950/90 shadow-2xl'
          : 'w-full h-full min-h-[210px] rounded-3xl bg-zinc-900/70 shadow-xl'
      } ${!isPip && isStageSingle ? 'aspect-[3/4] max-h-[60dvh] sm:max-h-none sm:aspect-video' : !isPip ? 'aspect-video' : ''} ${
        isPinned ? 'sm:col-span-2 lg:col-span-2' : ''
      } ${
        isSpeaking
          ? 'border-2 border-emerald-400/80 shadow-emerald-500/20'
          : 'border border-white/10'
      }`}
    >
      {/* Bottom gradient scrim for crisp name legibility */}
      <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/75 via-black/30 to-transparent pointer-events-none z-[1]" />

      {!isSelf && !muted && (
        <audio
          ref={audioRef}
          autoPlay
          playsInline
          onPlay={() => setAudioBlocked(false)}
          onPause={() => {
            if (!speakerMuted && hasAudio) setAudioBlocked(true);
          }}
        />
      )}

      {stream ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover ${mirrored ? 'scale-x-[-1]' : ''} ${
            hasVideo && !videoOff
              ? 'opacity-100'
              : 'opacity-0 absolute inset-0 pointer-events-none'
          }`}
        />
      ) : null}

      {(!hasVideo || videoOff) && (
        <div className={`flex flex-col items-center gap-2 ${isPip ? 'pb-4' : 'pb-7'}`}>
          <UserAvatar
            name={name}
            color={color}
            photoUrl={photoUrl}
            size={isPip ? 'sm' : 'lg'}
            speaking={isSpeaking}
          />
          {status && !isPip && (
            <span className="px-2.5 py-0.5 rounded-full bg-white/5 text-[11px] text-zinc-300 capitalize">
              {status === 'connected' ? 'Live' : status}
            </span>
          )}
        </div>
      )}

      {/* Only show speaker button when audio is blocked or explicitly muted */}
      {!isSelf && stream && (audioBlocked || speakerMuted) && (
        <button
          type="button"
          onClick={handleSpeakerTap}
          className={`absolute top-3 right-3 z-10 px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 shadow-lg transition ${
            audioBlocked
              ? 'bg-amber-500 hover:bg-amber-400 text-zinc-950 animate-pulse'
              : 'bg-zinc-900/90 hover:bg-zinc-800 text-zinc-200 border border-white/15'
          }`}
          title={audioBlocked ? 'Tap to enable speaker audio' : 'Unmute speaker'}
        >
          {speakerMuted ? (
            <VolumeX className="w-3.5 h-3.5" />
          ) : (
            <Volume2 className="w-3.5 h-3.5" />
          )}
          {audioBlocked ? 'Tap to Hear' : 'Muted'}
        </button>
      )}

      {onTogglePin && !isPip && (
        <button
          type="button"
          onClick={onTogglePin}
          title={isPinned ? 'Unpin tile' : 'Spotlight tile'}
          className="absolute top-3 left-3 z-10 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full bg-black/55 hover:bg-black/80 border border-white/10 text-zinc-200 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition"
        >
          {isPinned ? (
            <Minimize2 className="w-4 h-4" />
          ) : (
            <Maximize2 className="w-4 h-4" />
          )}
        </button>
      )}

      <div
        className={`absolute ${
          isPip ? 'bottom-1.5 left-1.5 right-1.5' : 'bottom-3 left-3 right-3'
        } flex items-center justify-between gap-2 pointer-events-none z-10`}
      >
        <div
          className={`flex items-center gap-1.5 ${
            isPip ? 'px-2 py-0.5 text-[10px]' : 'px-3 py-1 text-xs'
          } rounded-full bg-black/60 backdrop-blur-md border border-white/10 font-medium text-zinc-100`}
        >
          {!isPip && (
            <UserAvatar
              name={name}
              color={color}
              photoUrl={photoUrl}
              size="xs"
              speaking={isSpeaking}
            />
          )}
          <span className="truncate">{isSelf ? (isPip ? 'You' : `${name} (You)`) : name}</span>
          {isScreenSharing && (
            <span className="ml-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-500/30 text-indigo-200 text-[10px]">
              <MonitorUp className="w-2.5 h-2.5" />
              Screen
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {audioMuted && (
            <span className="p-1.5 rounded-full bg-rose-500/90 text-white shadow">
              <MicOff className="w-3 h-3" />
            </span>
          )}
          {videoOff && !isPip && (
            <span className="p-1.5 rounded-full bg-black/70 border border-white/10 text-zinc-300">
              <VideoOff className="w-3.5 h-3.5" />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

interface VideoGridProps {
  profile: UserProfile;
  localStream: MediaStream | null;
  localAudioMuted: boolean;
  localVideoOff: boolean;
  isScreenSharing?: boolean;
  peers: PeerConnectionState[];
}

export function VideoGrid({
  profile,
  localStream,
  localAudioMuted,
  localVideoOff,
  isScreenSharing,
  peers,
}: VideoGridProps) {
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const total = 1 + peers.length;

  // 1-on-1 Stage + floating corner PiP self-view
  if (peers.length === 1 && !isScreenSharing) {
    const peer = peers[0];
    return (
      <div className="relative w-full max-w-md sm:max-w-3xl mx-auto">
        <StreamTile
          stream={peer.remoteStream}
          name={peer.name}
          color={peer.color}
          photoUrl={peer.photoUrl}
          status={peer.status}
          audioMuted={peer.audioMuted}
          videoOff={peer.videoOff}
          isStageSingle
        />
        <div className="absolute bottom-3 right-3 z-20">
          <StreamTile
            stream={localStream}
            muted
            mirrored
            isSelf
            isPip
            name={profile.nickname}
            color={profile.avatarColor}
            photoUrl={profile.avatarPhotoDataUrl}
            audioMuted={localAudioMuted}
            videoOff={localVideoOff || !localStream}
          />
        </div>
      </div>
    );
  }

  const gridCols =
    total <= 1
      ? 'grid-cols-1 max-w-2xl mx-auto'
      : total === 2 && !pinnedId
        ? 'grid-cols-1 sm:grid-cols-2'
        : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

  return (
    <div className={`grid ${gridCols} gap-3.5 w-full`}>
      <StreamTile
        stream={localStream}
        muted
        mirrored={!isScreenSharing}
        isSelf
        isScreenSharing={isScreenSharing}
        name={profile.nickname}
        color={profile.avatarColor}
        photoUrl={profile.avatarPhotoDataUrl}
        audioMuted={localAudioMuted}
        videoOff={localVideoOff || !localStream}
        isPinned={pinnedId === 'self'}
        onTogglePin={
          total > 1
            ? () => setPinnedId((p) => (p === 'self' ? null : 'self'))
            : undefined
        }
      />
      {peers.map((peer) => (
        <StreamTile
          key={peer.peerId}
          stream={peer.remoteStream}
          name={peer.name}
          color={peer.color}
          photoUrl={peer.photoUrl}
          status={peer.status}
          audioMuted={peer.audioMuted}
          videoOff={peer.videoOff}
          isPinned={pinnedId === peer.peerId}
          onTogglePin={() =>
            setPinnedId((p) => (p === peer.peerId ? null : peer.peerId))
          }
        />
      ))}
    </div>
  );
}
