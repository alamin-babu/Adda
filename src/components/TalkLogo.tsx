'use client';

import React from 'react';

export type LogoAnimState =
  | 'idle'
  | 'calling'
  | 'ringing'
  | 'connected'
  | 'msg-sent'
  | 'msg-received'
  | 'dropped'
  | 'ended';

interface TalkLogoProps {
  state?: LogoAnimState;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
}

const STATE_CONFIG: Record<
  LogoAnimState,
  {
    bg: string;
    ringColor: string;
    animClass: string;
    label: string;
    dotColor: string;
  }
> = {
  idle: {
    bg: 'bg-gradient-to-br from-indigo-500 to-violet-600',
    ringColor: 'border-indigo-400/40',
    animClass: 'animate-logo-idle',
    label: 'Online',
    dotColor: 'bg-emerald-400',
  },
  calling: {
    bg: 'bg-gradient-to-br from-violet-500 to-indigo-600',
    ringColor: 'border-violet-400/60',
    animClass: 'animate-logo-calling-breath',
    label: 'Calling',
    dotColor: 'bg-violet-400',
  },
  ringing: {
    bg: 'bg-gradient-to-br from-amber-400 to-orange-500',
    ringColor: 'border-amber-400/70',
    animClass: 'animate-logo-ringing',
    label: 'Ringing',
    dotColor: 'bg-amber-400',
  },
  connected: {
    bg: 'bg-gradient-to-br from-emerald-500 to-teal-600',
    ringColor: 'border-emerald-400/60',
    animClass: 'animate-logo-connected',
    label: 'Live',
    dotColor: 'bg-emerald-400',
  },
  'msg-sent': {
    bg: 'bg-gradient-to-br from-indigo-500 to-violet-600',
    ringColor: 'border-violet-300/70',
    animClass: 'animate-logo-msg-sent',
    label: 'Sent',
    dotColor: 'bg-violet-400',
  },
  'msg-received': {
    bg: 'bg-gradient-to-br from-cyan-500 to-sky-600',
    ringColor: 'border-cyan-300/70',
    animClass: 'animate-logo-msg-received',
    label: 'New message',
    dotColor: 'bg-cyan-400',
  },
  dropped: {
    bg: 'bg-gradient-to-br from-amber-500 to-rose-600',
    ringColor: 'border-rose-400/70',
    animClass: 'animate-logo-dropped',
    label: 'Ended',
    dotColor: 'bg-rose-400',
  },
  ended: {
    bg: 'bg-gradient-to-br from-rose-500 to-rose-700',
    ringColor: 'border-rose-400/60',
    animClass: 'animate-logo-ended',
    label: 'Ended',
    dotColor: 'bg-rose-400',
  },
};

const SIZE_CLASSES = {
  sm: { box: 'w-8 h-8 rounded-xl', icon: 'w-4 h-4' },
  md: { box: 'w-12 h-12 rounded-2xl', icon: 'w-6 h-6' },
  lg: { box: 'w-16 h-16 rounded-2xl', icon: 'w-8 h-8' },
};

export function TalkLogo({
  state = 'idle',
  size = 'sm',
  showLabel = false,
}: TalkLogoProps) {
  const cfg = STATE_CONFIG[state];
  const sz = SIZE_CLASSES[size];

  return (
    <div className="relative inline-flex items-center justify-center shrink-0">
      {state === 'calling' && (
        <>
          <span
            className={`absolute inset-0 ${sz.box} border-2 ${cfg.ringColor} animate-logo-sonar pointer-events-none`}
          />
          <span
            style={{ animationDelay: '1.4s' }}
            className={`absolute inset-0 ${sz.box} border-2 ${cfg.ringColor} animate-logo-sonar pointer-events-none`}
          />
        </>
      )}

      {state === 'ringing' && (
        <>
          <span
            className={`absolute inset-0 ${sz.box} border-2 ${cfg.ringColor} animate-logo-ringing-sonar pointer-events-none`}
          />
          <span
            style={{ animationDelay: '0.65s' }}
            className={`absolute inset-0 ${sz.box} border-2 ${cfg.ringColor} animate-logo-ringing-sonar pointer-events-none`}
          />
        </>
      )}

      {(state === 'msg-sent' || state === 'msg-received') && (
        <span
          className={`absolute inset-0 ${sz.box} border-2 ${cfg.ringColor} animate-logo-sonar pointer-events-none`}
        />
      )}

      <div
        className={`relative ${sz.box} ${cfg.bg} ${cfg.animClass} flex items-center justify-center shadow-lg ring-1 ring-white/15 transition-colors duration-300`}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`${sz.icon} text-white`}
        >
          {state === 'dropped' || state === 'ended' ? (
            <>
              <path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-3.33-2.67" />
              <line x1="2" y1="2" x2="22" y2="22" />
            </>
          ) : state === 'msg-sent' ? (
            <>
              <path d="m22 2-7 20-4-9-9-4Z" />
              <path d="M22 2 11 13" />
            </>
          ) : state === 'msg-received' ? (
            <>
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              <path d="M8 10h.01" />
              <path d="M12 10h.01" />
              <path d="M16 10h.01" />
            </>
          ) : state === 'ringing' ? (
            <>
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
              <path d="M14.05 2a9 9 0 0 1 8 7.94" />
              <path d="M14.05 6A5 5 0 0 1 18 10" />
            </>
          ) : (
            <>
              <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
              <path d="M8.5 8.5a5 5 0 0 0 0 7" />
              <path d="M15.5 8.5a5 5 0 0 1 0 7" />
              <path d="M5.5 5.5a9.2 9.2 0 0 0 0 13" />
              <path d="M18.5 5.5a9.2 9.2 0 0 1 0 13" />
            </>
          )}
        </svg>
      </div>

      {showLabel && (
        <span className="ml-2 text-xs font-medium text-zinc-200 flex items-center gap-1.5">
          <span className={`w-2 h-2 rounded-full ${cfg.dotColor}`} />
          {cfg.label}
        </span>
      )}
    </div>
  );
}
