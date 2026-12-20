'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { compressSquareAvatar } from '@/lib/crypto';
import type { UserProfile } from '@/types/talk';
import { UserAvatar } from '@/components/UserAvatar';

const COLORS = [
  '#4f46e5',
  '#db2777',
  '#059669',
  '#d97706',
  '#0891b2',
  '#2563eb',
];

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  hasSavedAlias: boolean;
  currentProfile: UserProfile;
  onSaveAlias: (updates: {
    nickname: string;
    avatarColor: string;
    avatarPhotoDataUrl?: string;
  }) => void;
  onResetAlias: () => void;
}

export function ProfileModal({
  open,
  onClose,
  hasSavedAlias,
  currentProfile,
  onSaveAlias,
  onResetAlias,
}: ProfileModalProps) {
  const [nickname, setNickname] = useState(currentProfile.nickname);
  const [color, setColor] = useState(currentProfile.avatarColor);
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(
    currentProfile.avatarPhotoDataUrl
  );
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setNickname(currentProfile.nickname);
    setColor(currentProfile.avatarColor);
    setPhotoUrl(currentProfile.avatarPhotoDataUrl);
    setError(null);
  }, [open, currentProfile]);

  if (!open) return null;

  const handlePhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select an image file (PNG, JPG, WebP).');
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const compressed = await compressSquareAvatar(file, 160, 0.74);
      setPhotoUrl(compressed);
    } catch {
      setError('Could not process that image. Please try another photo.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = nickname.trim() || currentProfile.nickname;
    onSaveAlias({
      nickname: cleanName,
      avatarColor: color,
      avatarPhotoDataUrl: photoUrl,
    });
    onClose();
  };

  const handleReset = () => {
    onResetAlias();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-label="Your Identity"
        className="w-full max-w-md rounded-3xl bg-adda-card border border-adda shadow-2xl overflow-hidden animate-panel-in"
      >
        <div className="p-5 border-b border-adda flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-adda">Your Identity</h2>
            <p className="text-[11px] text-adda-muted">
              100% private &bull; Chats and calls are never saved
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close identity modal"
            className="p-2 rounded-xl surface-elevated text-adda-muted hover:text-adda"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Avatar + Photo Upload Row */}
          <div className="flex items-center gap-4">
            <div className="relative group shrink-0">
              <UserAvatar
                name={nickname || 'Guest'}
                color={color}
                photoUrl={photoUrl}
                size="lg"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                title="Upload profile photo"
                aria-label="Upload profile photo"
                className="btn-tactile absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white border-2 border-zinc-900 flex items-center justify-center shadow-md"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handlePhotoPick(e)}
                className="hidden"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="text-xs font-semibold text-adda">
                Profile Photo
              </div>
              <p className="text-[11px] text-adda-muted leading-snug">
                Saved only in this browser if you click Save. Shown cleanly to
                people you connect with.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="btn-tactile px-2.5 py-1 rounded-lg surface-elevated hover:opacity-90 text-[11px] font-medium text-adda inline-flex items-center gap-1"
                >
                  <Camera className="w-3 h-3 text-indigo-500" />
                  {uploading
                    ? 'Processing...'
                    : photoUrl
                      ? 'Change Photo'
                      : 'Choose Photo'}
                </button>
                {photoUrl && (
                  <button
                    type="button"
                    onClick={() => setPhotoUrl(undefined)}
                    className="btn-tactile px-2.5 py-1 rounded-lg surface-elevated hover:text-rose-500 text-[11px] font-medium text-adda-muted inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Display Name */}
          <div>
            <label className="block text-xs text-adda-muted mb-1">
              Display Name
            </label>
            <input
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              maxLength={24}
              placeholder="e.g. Alex"
              className="w-full px-3.5 py-2.5 rounded-xl bg-adda-input border border-adda text-sm text-adda placeholder:text-adda-muted focus:outline-none focus:border-indigo-500"
            />
          </div>

          {/* Avatar Color Swatches */}
          <div>
            <label className="block text-xs text-adda-muted mb-1.5">
              Avatar Color
            </label>
            <div className="flex items-center gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Select color ${c}`}
                  style={{ backgroundColor: c }}
                  className={`w-7 h-7 rounded-full border-2 transition ${
                    color === c ? 'border-white scale-110 shadow' : 'border-transparent'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Privacy Note */}
          <div className="p-3 rounded-2xl surface-elevated flex items-start gap-2.5 text-[11px] text-adda-muted">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <span>
              Your name and photo stay saved in this browser so you don&apos;t
              have to re-enter them each visit. No chats, contacts, or accounts
              are ever stored.
            </span>
          </div>

          {error && (
            <p className="text-xs text-rose-500 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="submit"
              disabled={uploading}
              className="btn-tactile flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white flex items-center justify-center gap-1.5 shadow-sm"
            >
              <Check className="w-3.5 h-3.5" />
              Save in Browser
            </button>

            {(hasSavedAlias || photoUrl || !currentProfile.nickname.startsWith('Guest-')) && (
              <button
                type="button"
                onClick={handleReset}
                className="btn-tactile py-2.5 px-4 rounded-xl surface-elevated hover:text-rose-500 text-xs font-medium text-adda-muted flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
