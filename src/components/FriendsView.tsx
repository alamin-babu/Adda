'use client';

import React, { useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  HeartHandshake,
  PhoneCall,
  Search,
  Shuffle,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { UserAvatar } from '@/components/UserAvatar';
import type { FriendContact } from '@/types/talk';

interface FriendsViewProps {
  friends: FriendContact[];
  onlineFriendIds: Set<string>;
  onCallFriend: (friend: FriendContact) => void;
  onUpdateFriend: (friend: FriendContact) => void;
  onRemoveFriend: (friendId: string) => void;
  onStartDiscover: () => void;
}

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  try {
    return new Date(ts).toLocaleDateString([], {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

export function FriendsView({
  friends,
  onlineFriendIds,
  onCallFriend,
  onUpdateFriend,
  onRemoveFriend,
  onStartDiscover,
}: FriendsViewProps) {
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editNote, setEditNote] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const sortedFriends = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? friends.filter(
          (f) =>
            f.name.toLowerCase().includes(q) ||
            (f.note ?? '').toLowerCase().includes(q)
        )
      : friends;

    return [...list].sort((a, b) => {
      const aOnline = onlineFriendIds.has(a.peerId) ? 1 : 0;
      const bOnline = onlineFriendIds.has(b.peerId) ? 1 : 0;
      if (aOnline !== bOnline) return bOnline - aOnline;
      return b.lastTalkedAt - a.lastTalkedAt;
    });
  }, [friends, onlineFriendIds, query]);

  const startEdit = (f: FriendContact) => {
    setEditingId(f.id);
    setEditName(f.name);
    setEditNote(f.note ?? '');
    setConfirmDeleteId(null);
  };

  const saveEdit = (f: FriendContact) => {
    const cleanName = editName.trim() || f.name;
    const cleanNote = editNote.trim();
    onUpdateFriend({
      ...f,
      name: cleanName,
      note: cleanNote || undefined,
    });
    setEditingId(null);
  };

  return (
    <div className="h-full flex flex-col gap-3 min-h-0">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-adda flex items-center gap-2">
            <HeartHandshake className="w-4 h-4 text-indigo-500" />
            <span>Friends</span>
            {friends.length > 0 && (
              <span className="px-2 py-0.5 rounded-full surface-elevated text-[11px] font-semibold text-adda">
                {friends.length}
              </span>
            )}
          </h2>
          <span className="hidden sm:inline text-[11px] text-adda-muted">
            &bull; Chats stay unlogged; only your mutual connections stay here
          </span>
        </div>

        {friends.length > 2 && (
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-adda-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search friends or notes..."
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-adda-input border border-adda text-xs text-adda placeholder:text-adda-muted focus:outline-none focus:border-indigo-500"
            />
          </div>
        )}
      </div>

      {friends.length === 0 ? (
        <div className="flex-1 min-h-0 flex items-center justify-center">
          <div className="max-w-md w-full p-8 rounded-3xl glass-panel border border-adda text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-indigo-500/20 to-emerald-500/20 border border-indigo-500/30 flex items-center justify-center">
              <HeartHandshake className="w-7 h-7 text-indigo-500" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg font-semibold text-adda">
                No Friends Added Yet
              </h3>
              <p className="text-xs text-adda-muted leading-relaxed">
                Conversations vanish cleanly when you leave. If you click with
                someone, tap <strong className="text-adda">Keep in Touch</strong>{' '}
                during or right after your chat &mdash; if they accept, you can
                ring each other anytime right here.
              </p>
            </div>
            <button
              type="button"
              onClick={onStartDiscover}
              className="btn-tactile mx-auto px-5 py-2.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-xs font-semibold text-white inline-flex items-center gap-2 shadow-lg shadow-indigo-600/25"
            >
              <Shuffle className="w-3.5 h-3.5" />
              Meet Someone New
            </button>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
          {sortedFriends.length === 0 ? (
            <div className="p-8 rounded-3xl glass-panel text-center text-xs text-adda-muted">
              No friends match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pb-4">
              {sortedFriends.map((friend) => {
                const isOnline = onlineFriendIds.has(friend.peerId);
                const isEditing = editingId === friend.id;
                const isConfirmingDelete = confirmDeleteId === friend.id;

                return (
                  <div
                    key={friend.id}
                    className={`p-4 rounded-3xl glass-panel border transition flex flex-col justify-between gap-3 ${
                      isOnline ? 'border-emerald-500/35' : 'border-adda'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-adda">
                            Edit Contact
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="p-1 text-adda-muted hover:text-adda"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          maxLength={28}
                          placeholder="Friend nickname"
                          className="w-full px-3 py-2 rounded-xl bg-adda-input border border-adda text-xs text-adda focus:outline-none focus:border-indigo-500"
                        />
                        <input
                          type="text"
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                          maxLength={60}
                          placeholder="Private note (e.g. Met chatting about music)"
                          className="w-full px-3 py-2 rounded-xl bg-adda-input border border-adda text-xs text-adda placeholder:text-adda-muted focus:outline-none focus:border-indigo-500"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="btn-tactile px-3 py-1.5 rounded-xl surface-elevated text-xs text-adda-muted"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => saveEdit(friend)}
                            className="btn-tactile px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="relative shrink-0">
                              <UserAvatar
                                name={friend.name}
                                color={friend.avatarColor}
                                photoUrl={friend.photoUrl}
                                size="md"
                              />
                              <span
                                title={isOnline ? 'Online now' : 'Offline'}
                                className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-zinc-900 ${
                                  isOnline ? 'bg-emerald-400' : 'bg-zinc-500'
                                }`}
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-adda truncate flex items-center gap-1.5">
                                <span className="truncate">{friend.name}</span>
                                <UserCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              </div>
                              <div className="text-[11px] flex items-center gap-1.5">
                                {isOnline ? (
                                  <span className="text-emerald-500 font-medium">
                                    Online &bull; Ready to chat
                                  </span>
                                ) : (
                                  <span className="text-adda-muted">
                                    Last talked {formatRelativeTime(friend.lastTalkedAt)}
                                  </span>
                                )}
                              </div>
                              {friend.note && (
                                <p className="text-[11px] text-adda-muted mt-1 line-clamp-1">
                                  {friend.note}
                                </p>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => startEdit(friend)}
                            title="Rename or add private note"
                            className="p-1.5 rounded-lg text-adda-muted hover:text-adda shrink-0"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => onCallFriend(friend)}
                            className={`btn-tactile flex-1 py-2.5 px-3 rounded-2xl text-xs font-semibold text-white flex items-center justify-center gap-1.5 shadow-sm ${
                              isOnline
                                ? 'bg-emerald-600 hover:bg-emerald-500'
                                : 'bg-indigo-600 hover:bg-indigo-500'
                            }`}
                          >
                            <PhoneCall className="w-3.5 h-3.5" />
                            <span>{isOnline ? 'Ring Now' : 'Ring / Chat'}</span>
                          </button>

                          {isConfirmingDelete ? (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  onRemoveFriend(friend.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="btn-tactile px-3 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white"
                              >
                                Remove?
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="btn-tactile p-2.5 rounded-2xl surface-elevated text-adda-muted"
                                aria-label="Cancel remove"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(friend.id)}
                              title="Remove friend & break private bridge"
                              className="btn-tactile p-2.5 rounded-2xl surface-elevated text-adda-muted hover:text-rose-500 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
