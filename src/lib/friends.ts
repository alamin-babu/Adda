import type { FriendContact } from '@/types/talk';

const FRIENDS_STORAGE_KEY = 'adda_friends_v1';

/**
 * Deterministic 64-bit FNV-1a pairwise channel ID ("PAIR-XXXX-XXXX").
 * Works identically across both HTTP LAN and HTTPS without requiring crypto.subtle.
 */
export function derivePairChannelId(peerIdA: string, peerIdB: string): string {
  const [a, b] = [peerIdA, peerIdB].sort();
  const input = `adda-pair-bridge::${a}::${b}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((i & 7) << 3);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(36).toUpperCase().padStart(4, '0').slice(0, 4);
  const part2 = (h2 >>> 0).toString(36).toUpperCase().padStart(4, '0').slice(0, 4);
  return `PAIR-${part1}-${part2}`;
}

export function loadLocalFriends(): FriendContact[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(FRIENDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (f): f is FriendContact =>
        Boolean(f) &&
        typeof f === 'object' &&
        typeof (f as FriendContact).id === 'string' &&
        typeof (f as FriendContact).peerId === 'string' &&
        typeof (f as FriendContact).pairChannelId === 'string'
    );
  } catch {
    return [];
  }
}

export function saveLocalFriends(list: FriendContact[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(FRIENDS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export function upsertLocalFriend(contact: FriendContact): FriendContact[] {
  const current = loadLocalFriends();
  const idx = current.findIndex(
    (f) => f.id === contact.id || f.peerId === contact.peerId
  );
  const next = [...current];
  if (idx >= 0) {
    next[idx] = {
      ...next[idx],
      ...contact,
      note: contact.note !== undefined ? contact.note : next[idx].note,
    };
  } else {
    next.unshift(contact);
  }
  const sorted = next.sort((a, b) => b.lastTalkedAt - a.lastTalkedAt);
  saveLocalFriends(sorted);
  return sorted;
}

export function removeLocalFriend(idOrPeerId: string): FriendContact[] {
  const next = loadLocalFriends().filter(
    (f) => f.id !== idOrPeerId && f.peerId !== idOrPeerId
  );
  saveLocalFriends(next);
  return next;
}
