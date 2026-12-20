'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  Ban,
  Check,
  CheckCheck,
  Download,
  Flag,
  Image as ImageIcon,
  Lock,
  MoreVertical,
  RefreshCw,
  Reply,
  Send,
  Smile,
  Sparkles,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { UserAvatar } from '@/components/UserAvatar';
import type {
  ChatMessage,
  MessageReplyPreview,
  PeerConnectionState,
} from '@/types/talk';

const QUICK_EMOJIS = ['👋', '😂', '❤️', '🔥', '👍', '🎉', '😮', '🙏'];
const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '🔥', '👏'];
const ICEBREAKERS = [
  'Hey! চা (Cha) নাকি coffee চলছে? ☕',
  'Ki obostha! কেমন কাটছে আজকের দিন? 👋',
  'Late-night Adda নাকি chill break? ✨',
];

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

interface ChatPanelProps {
  messages: ChatMessage[];
  selfId: string;
  peers: PeerConnectionState[];
  disabled?: boolean;
  headerTitle?: string;
  hideHeader?: boolean;
  endedPeerName?: string | null;
  endCountdown?: number | null;
  friendStatus?: 'none' | 'asked' | 'incoming' | 'mutual';
  onAddFriend?: () => void;
  onAcceptFriend?: () => void;
  onFindNext?: () => void;
  onCloseEnded?: () => void;
  onReportUser?: () => void;
  onBlockUser?: () => void;
  onSendText: (text: string, replyTo?: MessageReplyPreview) => void;
  onSendPhoto: (file: File) => void;
  onReact?: (messageId: string, emoji: string) => void;
  onTypingChange?: (isTyping: boolean) => void;
}

export function ChatPanel({
  messages,
  selfId,
  peers,
  disabled,
  headerTitle = 'Live Chat',
  hideHeader = false,
  endedPeerName,
  endCountdown,
  friendStatus = 'none',
  onAddFriend,
  onAcceptFriend,
  onFindNext,
  onCloseEnded,
  onReportUser,
  onBlockUser,
  onSendText,
  onSendPhoto,
  onReact,
  onTypingChange,
}: ChatPanelProps) {
  const [input, setInput] = useState('');
  const [showEmojis, setShowEmojis] = useState(false);
  const [activeActionId, setActiveActionId] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<MessageReplyPreview | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    url: string;
    timestamp: number;
  } | null>(null);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [safetyMenuOpen, setSafetyMenuOpen] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Dismiss floating reaction bar on outside click/tap
  useEffect(() => {
    if (!activeActionId) return;
    const close = () => setActiveActionId(null);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [activeActionId]);

  // Auto-size textarea height
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [input]);

  const typingPeers = peers.filter((p) => p.isTyping);
  const hasUserMessages = messages.some((m) => m.type !== 'system');

  const lastSeenSelfMsgId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.type !== 'system' && m.senderId === selfId && m.seenAt) {
        return m.id;
      }
    }
    return null;
  }, [messages, selfId]);

  const submitMessage = () => {
    const trimmed = input.trim();
    if (!trimmed || disabled) return;
    onSendText(trimmed, replyingTo ?? undefined);
    setInput('');
    setReplyingTo(null);
    onTypingChange?.(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitMessage();
  };

  const handleInputChange = (val: string) => {
    setInput(val);
    if (!onTypingChange) return;
    onTypingChange(val.length > 0);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      onTypingChange(false);
    }, 1500);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onSendPhoto(file);
    }
    e.target.value = '';
  };

  const startReply = (msg: ChatMessage) => {
    setReplyingTo({
      id: msg.id,
      senderName: msg.senderId === selfId ? 'You' : msg.senderName,
      text: msg.type === 'photo' ? '📷 Photo' : msg.text,
      type: msg.type === 'photo' ? 'photo' : 'text',
    });
    setActiveActionId(null);
    inputRef.current?.focus();
  };

  return (
    <div className="flex flex-col h-full min-h-0 glass-panel rounded-3xl overflow-hidden">
      {!hideHeader && (
        <div className="px-4 py-3 border-b border-adda flex items-center justify-between bg-adda-bar shrink-0">
          <span className="text-xs font-semibold text-adda truncate">
            {headerTitle}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className="inline-flex items-center gap-1 text-[11px] text-emerald-500 font-medium"
              title="Private end-to-end connection"
            >
              <Lock className="w-3 h-3" />
              Private
            </span>
            {(onReportUser || onBlockUser) && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setSafetyMenuOpen((v) => !v)}
                  aria-label="Chat safety menu"
                  title="Report or block"
                  className="p-1.5 rounded-lg surface-elevated text-adda-muted hover:text-adda"
                >
                  <MoreVertical className="w-3.5 h-3.5" />
                </button>
                {safetyMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-44 rounded-2xl glass-panel border border-adda p-1.5 shadow-xl z-30 space-y-0.5">
                    {onReportUser && (
                      <button
                        type="button"
                        onClick={() => {
                          setSafetyMenuOpen(false);
                          onReportUser();
                        }}
                        className="w-full px-3 py-2 rounded-xl text-left text-xs font-medium text-rose-500 hover:bg-rose-500/10 flex items-center gap-2"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        Report user
                      </button>
                    )}
                    {onBlockUser && (
                      <button
                        type="button"
                        onClick={() => {
                          setSafetyMenuOpen(false);
                          onBlockUser();
                        }}
                        className="w-full px-3 py-2 rounded-xl text-left text-xs font-medium text-amber-500 hover:bg-amber-500/10 flex items-center gap-2"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Block user
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <div
        ref={scrollContainerRef}
        onScroll={() => {
          setActiveActionId(null);
          const el = scrollContainerRef.current;
          if (!el) return;
          const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
          setShowScrollDown(dist > 140);
        }}
        className="relative flex-1 overflow-y-auto px-4 py-4 space-y-2 min-h-0"
      >
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-xs text-adda-muted text-center py-8 gap-2">
            {disabled ? (
              'Start a chat or call a friend to begin messaging.'
            ) : (
              <span className="inline-flex items-center gap-1.5 text-adda font-medium">
                <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                You&apos;re in! Break the ice with one tap:
              </span>
            )}
          </div>
        ) : (
          messages.map((msg, idx) => {
            if (msg.type === 'system') {
              return (
                <div
                  key={msg.id}
                  className="text-center text-[11px] text-adda-muted py-1.5"
                >
                  <span className="px-2.5 py-0.5 rounded-full surface-elevated">
                    {msg.text}
                  </span>
                </div>
              );
            }

            const isSelf = msg.senderId === selfId;
            const prev = idx > 0 ? messages[idx - 1] : null;
            const isGrouped =
              Boolean(prev) &&
              prev?.type !== 'system' &&
              prev?.senderId === msg.senderId &&
              msg.timestamp - (prev?.timestamp ?? 0) < 120_000;

            const reactionEntries = Object.entries(msg.reactions ?? {}).filter(
              ([, users]) => users.length > 0
            );
            const showSeenLabel = isSelf && msg.id === lastSeenSelfMsgId;

            return (
              <div
                key={msg.id}
                className={`group flex flex-col animate-msg-in ${
                  isSelf ? 'items-end' : 'items-start'
                } ${isGrouped ? 'mt-0.5' : 'mt-3'}`}
              >
                {!isGrouped && (
                  <div
                    className={`flex items-center gap-1.5 text-[11px] text-adda-muted mb-1.5 px-1 transition-opacity ${
                      activeActionId === msg.id
                        ? 'opacity-0'
                        : 'group-hover:opacity-0'
                    }`}
                  >
                    <UserAvatar name={msg.senderName} size="xs" />
                    <span className="font-medium text-adda">
                      {isSelf ? 'You' : msg.senderName}
                    </span>
                  </div>
                )}

                <div
                  className="relative max-w-[85%]"
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Floating Action Bar Above Bubble (prevents horizontal squishing on mobile) */}
                  <div
                    className={`${
                      activeActionId === msg.id
                        ? 'flex'
                        : 'hidden group-hover:flex'
                    } absolute -top-9 ${
                      isSelf ? 'right-0' : 'left-0'
                    } z-20 animate-reaction-in items-center gap-0.5 px-1.5 py-1 rounded-full bg-adda-popover border border-adda shadow-2xl`}
                  >
                    {REACTION_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => {
                          onReact?.(msg.id, em);
                          setActiveActionId(null);
                        }}
                        className="w-8 h-8 sm:w-7 sm:h-7 rounded-full hover:bg-indigo-500/15 flex items-center justify-center text-sm transition hover:scale-110"
                      >
                        {em}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => startReply(msg)}
                      title="Reply"
                      className="w-8 h-8 sm:w-7 sm:h-7 rounded-full hover:bg-indigo-500/15 flex items-center justify-center text-adda-muted hover:text-adda"
                    >
                      <Reply className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Message Bubble */}
                  <div
                    onClick={() =>
                      setActiveActionId((cur) =>
                        cur === msg.id ? null : msg.id
                      )
                    }
                    className={`cursor-pointer rounded-2xl px-3.5 py-2 text-sm shadow-md transition ${
                      isSelf
                        ? 'bg-gradient-to-br from-violet-600 to-indigo-600 text-white rounded-br-sm'
                        : 'bg-adda-peer-bubble text-adda rounded-bl-sm border border-adda'
                    }`}
                  >
                    {msg.replyTo && (
                      <div
                        className={`mb-1.5 px-2.5 py-1 rounded-lg border-l-2 text-xs ${
                          isSelf
                            ? 'bg-black/25 border-white/60 text-white/85'
                            : 'surface-elevated border-indigo-400 text-adda-muted'
                        }`}
                      >
                        <div className="font-semibold text-[10px] opacity-80">
                          {msg.replyTo.senderName}
                        </div>
                        <div className="truncate max-w-[200px]">
                          {msg.replyTo.text}
                        </div>
                      </div>
                    )}

                    {msg.type === 'photo' && msg.photoDataUrl ? (
                      <button
                        type="button"
                        title="View photo"
                        onClick={(e) => {
                          e.stopPropagation();
                          setLightboxPhoto({
                            url: msg.photoDataUrl!,
                            timestamp: msg.timestamp,
                          });
                        }}
                        className="block rounded-xl overflow-hidden focus:outline-none"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={msg.photoDataUrl}
                          alt="Shared photo"
                          className="max-h-64 rounded-xl object-contain hover:opacity-95 transition"
                        />
                      </button>
                    ) : (
                      <p className="whitespace-pre-wrap break-words leading-relaxed">
                        {msg.text}
                      </p>
                    )}

                    {/* Compact Time & Hybrid Seen Receipt */}
                    <div
                      className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                        isSelf ? 'text-white/75' : 'text-adda-muted'
                      }`}
                    >
                      <span>{formatTime(msg.timestamp)}</span>
                      {isSelf &&
                        (msg.seenAt ? (
                          <span
                            className="inline-flex items-center gap-0.5 text-cyan-300 font-medium"
                            title={`Seen at ${formatTime(msg.seenAt)}`}
                          >
                            <CheckCheck className="w-3.5 h-3.5" />
                            {showSeenLabel && <span>Seen</span>}
                          </span>
                        ) : (
                          <span title="Sent">
                            <Check className="w-3 h-3 opacity-80" />
                          </span>
                        ))}
                    </div>
                  </div>
                </div>

                {/* Reaction Pills */}
                {reactionEntries.length > 0 && (
                  <div
                    className={`flex flex-wrap gap-1 mt-1 px-1 ${
                      isSelf ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    {reactionEntries.map(([emoji, users]) => {
                      const reactedByMe = users.includes(selfId);
                      return (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => onReact?.(msg.id, emoji)}
                          className={`btn-tactile inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border ${
                            reactedByMe
                              ? 'bg-indigo-500/20 border-indigo-400/50 text-adda'
                              : 'surface-elevated text-adda-muted hover:text-adda'
                          }`}
                        >
                          <span>{emoji}</span>
                          <span className="text-[10px] font-medium">
                            {users.length}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}

        {!disabled && !hasUserMessages && (
          <div className="pt-3 flex flex-col items-center gap-2">
            {messages.length > 0 && (
              <span className="text-[11px] text-adda-muted inline-flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-indigo-400" />
                Break the ice with one tap:
              </span>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2">
              {ICEBREAKERS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onSendText(prompt)}
                  className="btn-tactile px-3.5 py-1.5 rounded-full surface-elevated hover:bg-indigo-500/15 hover:border-indigo-400/40 text-xs text-adda transition"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {typingPeers.length > 0 && (
          <div className="flex items-center gap-2 text-xs text-adda-muted italic px-1 pt-1">
            <span className="inline-flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-bounce" />
              <span
                style={{ animationDelay: '0.15s' }}
                className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-bounce"
              />
              <span
                style={{ animationDelay: '0.3s' }}
                className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-bounce"
              />
            </span>
            <span>{typingPeers.map((p) => p.name).join(', ')} typing...</span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {showScrollDown && (
        <div className="relative">
          <button
            type="button"
            onClick={() =>
              bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
            }
            className="btn-tactile absolute -top-11 right-4 z-10 px-3 py-1.5 rounded-full bg-adda-popover border border-adda text-xs text-adda shadow-xl flex items-center gap-1"
          >
            <ArrowDown className="w-3.5 h-3.5 text-indigo-400" />
            <span>Latest</span>
          </button>
        </div>
      )}

      {/* Post-Disconnect Anonymous Footer (10s hold with Keep in Touch + countdown) */}
      {endedPeerName ? (
        <div className="p-3.5 border-t border-adda bg-adda-bar flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0 animate-panel-in">
          <div className="min-w-0">
            <span className="text-xs text-adda font-semibold block">
              {endedPeerName === 'You'
                ? 'You ended the chat.'
                : `${endedPeerName} left the chat.`}
            </span>
            <span className="text-[11px] text-adda-muted">
              {friendStatus === 'mutual'
                ? 'Added to your Friends tab — ring each other anytime.'
                : friendStatus === 'incoming'
                  ? 'They want to keep in touch — accept before leaving.'
                  : friendStatus === 'asked'
                    ? 'Request sent — waiting for them to accept.'
                    : typeof endCountdown === 'number'
                      ? `Closing and clearing chat in ${endCountdown}s`
                      : 'This conversation clears when you leave.'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            {friendStatus === 'mutual' ? (
              <span className="px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs font-semibold text-emerald-500 inline-flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5" />
                Friends
              </span>
            ) : friendStatus === 'incoming' && onAcceptFriend ? (
              <button
                type="button"
                onClick={onAcceptFriend}
                className="btn-tactile px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1.5 shadow-sm"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Accept Friend
              </button>
            ) : friendStatus === 'asked' ? (
              <span className="px-3 py-2 rounded-xl surface-elevated text-xs font-medium text-indigo-400 inline-flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5" />
                Asked{typeof endCountdown === 'number' ? ` (${endCountdown}s)` : '...'}
              </span>
            ) : (
              onAddFriend && (
                <button
                  type="button"
                  onClick={onAddFriend}
                  className="btn-tactile px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1.5 shadow-sm"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Keep in Touch
                </button>
              )
            )}

            {onReportUser && (
              <button
                type="button"
                onClick={onReportUser}
                className="btn-tactile px-3 py-2 rounded-xl surface-elevated text-xs font-medium text-rose-500 hover:bg-rose-500/10 flex items-center gap-1.5"
              >
                <Flag className="w-3.5 h-3.5" />
                Report
              </button>
            )}
            {onCloseEnded && (
              <button
                type="button"
                onClick={onCloseEnded}
                className="btn-tactile px-3 py-2 rounded-xl surface-elevated text-xs font-medium text-adda-muted hover:text-adda"
              >
                {typeof endCountdown === 'number'
                  ? `Close (${endCountdown}s)`
                  : 'Close'}
              </button>
            )}
            {onFindNext && (
              <button
                type="button"
                onClick={onFindNext}
                className="btn-tactile px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-xs font-semibold text-white flex items-center gap-1.5 shadow-lg shadow-indigo-600/20"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Find Next Person
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Reply Preview Banner */}
          {replyingTo && (
            <div className="px-4 py-2 border-t border-adda bg-indigo-500/10 flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="text-indigo-400 font-semibold">
                  Replying to {replyingTo.senderName}:{' '}
                </span>
                <span className="text-adda truncate">{replyingTo.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setReplyingTo(null)}
                className="text-adda-muted hover:text-adda shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {showEmojis && !disabled && (
            <div className="px-3 py-2 border-t border-adda bg-adda-bar flex items-center justify-between gap-1">
              {QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    handleInputChange(`${input}${em}`);
                    setShowEmojis(false);
                  }}
                  className="p-1.5 rounded-lg hover:bg-indigo-500/15 text-base transition"
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          {/* Unified Pill Auto-Growing Composer */}
          <form
            onSubmit={handleSubmit}
            className="p-2.5 sm:p-3 pb-[max(0.625rem,env(safe-area-inset-bottom))] border-t border-adda bg-adda-bar shrink-0"
          >
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="flex items-end gap-1.5 px-2 py-1.5 rounded-2xl bg-adda-input border border-adda focus-within:border-indigo-500/70 focus-within:ring-2 focus-within:ring-indigo-500/20 transition">
              <button
                type="button"
                disabled={disabled}
                onClick={() => fileRef.current?.click()}
                title="Send photo"
                className="btn-tactile p-2 rounded-xl text-adda-muted hover:text-adda hover:bg-indigo-500/10 disabled:opacity-40 shrink-0"
              >
                <ImageIcon className="w-4 h-4" />
              </button>

              <button
                type="button"
                disabled={disabled}
                onClick={() => setShowEmojis((prev) => !prev)}
                title="Emoji"
                className={`btn-tactile p-2 rounded-xl disabled:opacity-40 shrink-0 ${
                  showEmojis
                    ? 'bg-indigo-500/20 text-indigo-400'
                    : 'text-adda-muted hover:text-adda hover:bg-indigo-500/10'
                }`}
              >
                <Smile className="w-4 h-4" />
              </button>

              <textarea
                ref={inputRef}
                rows={1}
                value={input}
                disabled={disabled}
                onChange={(e) => handleInputChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    submitMessage();
                  }
                }}
                placeholder={
                  disabled ? 'Connecting...' : 'Message...'
                }
                className="flex-1 py-2 px-1 bg-transparent text-sm text-adda placeholder:text-adda-muted focus:outline-none resize-none max-h-[120px] disabled:opacity-40 leading-snug"
              />

              <button
                type="submit"
                disabled={disabled || !input.trim()}
                className="btn-tactile p-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white disabled:opacity-35 shrink-0"
                aria-label="Send message"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>
        </>
      )}

      {/* In-App Photo Lightbox */}
      {lightboxPhoto && (
        <div
          onClick={() => setLightboxPhoto(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xl flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-3xl w-full flex flex-col items-center gap-3"
          >
            <div className="flex items-center justify-end gap-2 w-full">
              <a
                href={lightboxPhoto.url}
                download={`adda-photo-${lightboxPhoto.timestamp}.jpg`}
                className="btn-tactile px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </a>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="btn-tactile p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white"
                aria-label="Close photo"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxPhoto.url}
              alt="Full size preview"
              className="max-h-[80dvh] rounded-2xl object-contain shadow-2xl border border-white/10"
            />
          </div>
        </div>
      )}
    </div>
  );
}
