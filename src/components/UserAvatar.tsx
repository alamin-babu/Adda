'use client';

import React from 'react';

interface UserAvatarProps {
  name: string;
  color?: string;
  photoUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  speaking?: boolean;
  ringing?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: { box: 'w-5 h-5', text: 'text-[9px]', svg: 'w-3 h-3' },
  sm: { box: 'w-8 h-8', text: 'text-xs', svg: 'w-4 h-4' },
  md: { box: 'w-10 h-10', text: 'text-sm', svg: 'w-5 h-5' },
  lg: { box: 'w-16 h-16', text: 'text-xl', svg: 'w-8 h-8' },
  xl: { box: 'w-20 h-20', text: 'text-2xl', svg: 'w-10 h-10' },
};

function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'U';
  const parts = clean.split(/[\s_-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function UserAvatar({
  name,
  color = '#4f46e5',
  photoUrl,
  size = 'md',
  speaking = false,
  ringing = false,
  className = '',
}: UserAvatarProps) {
  const sz = SIZE_MAP[size];
  const initials = getInitials(name);

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
    >
      {/* Round live-speaking rings (emerald) */}
      {speaking && (
        <>
          <span className="absolute inset-0 rounded-full border-2 border-emerald-400 animate-speaking-ring pointer-events-none" />
          <span
            style={{ animationDelay: '0.45s' }}
            className="absolute inset-0 rounded-full border-2 border-teal-400 animate-speaking-ring pointer-events-none"
          />
        </>
      )}

      {/* Round incoming-ringing halo (amber/indigo, distinct from live voice) */}
      {ringing && !speaking && (
        <>
          <span className="absolute inset-0 rounded-full border-2 border-amber-400 animate-speaking-ring pointer-events-none" />
          <span
            style={{ animationDelay: '0.5s' }}
            className="absolute inset-0 rounded-full border-2 border-indigo-400 animate-speaking-ring pointer-events-none"
          />
        </>
      )}

      <div
        style={
          photoUrl
            ? undefined
            : {
                background: `linear-gradient(135deg, ${color}, ${color}cc)`,
              }
        }
        className={`relative ${sz.box} overflow-hidden rounded-full flex items-center justify-center text-white font-semibold select-none shadow-md transition-all duration-200 ${
          speaking
            ? 'ring-2 ring-emerald-400 ring-offset-2 ring-offset-zinc-950 scale-105'
            : ringing
              ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-zinc-950'
              : 'ring-1 ring-white/15'
        }`}
      >
        {photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoUrl}
            alt={name}
            className="w-full h-full object-cover"
          />
        ) : size === 'xs' ? (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={sz.svg}
          >
            <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
            <circle cx="12" cy="7" r="4" />
          </svg>
        ) : (
          <span className={`${sz.text} tracking-tight leading-none`}>
            {initials}
          </span>
        )}
      </div>
    </div>
  );
}
