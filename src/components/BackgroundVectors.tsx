'use client';

import React from 'react';

export type BackgroundPreset =
  | 'aurora'
  | 'ocean'
  | 'sunset'
  | 'constellation'
  | 'cyber'
  | 'botanical'
  | 'minimal';

export type ThemeMode = 'dark' | 'light';

export const BACKGROUND_PRESETS: {
  id: BackgroundPreset;
  label: string;
  tagline: string;
  swatch: string;
}[] = [
  {
    id: 'aurora',
    label: 'Aurora Flow',
    tagline: 'Luminous waves',
    swatch: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 50%, #10b981 100%)',
  },
  {
    id: 'ocean',
    label: 'Ocean Silk',
    tagline: 'Layered tides',
    swatch: 'linear-gradient(135deg, #0284c7 0%, #0ea5e9 50%, #14b8a6 100%)',
  },
  {
    id: 'sunset',
    label: 'Sunset Glass',
    tagline: 'Warm prism',
    swatch: 'linear-gradient(135deg, #f43f5e 0%, #f59e0b 55%, #8b5cf6 100%)',
  },
  {
    id: 'constellation',
    label: 'Starlight',
    tagline: 'Orbit mesh',
    swatch: 'linear-gradient(135deg, #4f46e5 0%, #38bdf8 55%, #a855f7 100%)',
  },
  {
    id: 'cyber',
    label: 'Cyber Grid',
    tagline: '3D horizon',
    swatch: 'linear-gradient(135deg, #06b6d4 0%, #7c3aed 55%, #ec4899 100%)',
  },
  {
    id: 'botanical',
    label: 'Botanical',
    tagline: 'Organic sage',
    swatch: 'linear-gradient(135deg, #10b981 0%, #34d399 50%, #84cc16 100%)',
  },
  {
    id: 'minimal',
    label: 'Clean Studio',
    tagline: 'Pure focus',
    swatch: 'linear-gradient(135deg, #3f3f46 0%, #71717a 100%)',
  },
];

interface BackgroundVectorsProps {
  preset: BackgroundPreset;
  theme: ThemeMode;
}

const ORB_PALETTES: Record<
  Exclude<BackgroundPreset, 'minimal'>,
  { topLeft: string; bottomRight: string; centerAccent: string }
> = {
  aurora: {
    topLeft: 'bg-indigo-500/35',
    bottomRight: 'bg-emerald-500/30',
    centerAccent: 'bg-violet-500/25',
  },
  ocean: {
    topLeft: 'bg-sky-500/35',
    bottomRight: 'bg-teal-400/30',
    centerAccent: 'bg-cyan-500/20',
  },
  sunset: {
    topLeft: 'bg-rose-500/32',
    bottomRight: 'bg-amber-500/30',
    centerAccent: 'bg-fuchsia-500/22',
  },
  constellation: {
    topLeft: 'bg-indigo-500/32',
    bottomRight: 'bg-sky-500/28',
    centerAccent: 'bg-purple-500/22',
  },
  cyber: {
    topLeft: 'bg-cyan-500/32',
    bottomRight: 'bg-fuchsia-500/30',
    centerAccent: 'bg-violet-600/24',
  },
  botanical: {
    topLeft: 'bg-emerald-500/32',
    bottomRight: 'bg-lime-500/24',
    centerAccent: 'bg-teal-500/22',
  },
};

export function BackgroundVectors({ preset, theme }: BackgroundVectorsProps) {
  if (preset === 'minimal') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden z-0 select-none"
      >
        <div
          className={`absolute inset-0 ${
            theme === 'light' ? 'opacity-45' : 'opacity-35'
          } bg-dot-matrix`}
        />
      </div>
    );
  }

  const isLight = theme === 'light';
  const strokeOpacity = isLight ? 0.34 : 0.36;
  const fillOpacity = isLight ? 0.16 : 0.19;
  const orb = ORB_PALETTES[preset];

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden z-0 select-none"
    >
      {/* Dynamic Glowing Ambient Mesh Orbs */}
      <div
        className={`animate-bg-float absolute -top-28 -left-24 w-[28rem] h-[28rem] md:w-[38rem] md:h-[38rem] rounded-full blur-[95px] ${
          orb.topLeft
        } ${isLight ? 'opacity-55' : 'opacity-75'}`}
      />
      <div
        className={`animate-bg-float-reverse absolute -bottom-32 -right-24 w-[26rem] h-[26rem] md:w-[36rem] md:h-[36rem] rounded-full blur-[100px] ${
          orb.bottomRight
        } ${isLight ? 'opacity-55' : 'opacity-75'}`}
      />
      <div
        className={`animate-bg-float absolute top-1/3 left-1/2 -translate-x-1/2 w-[20rem] h-[20rem] md:w-[28rem] md:h-[28rem] rounded-full blur-[110px] ${
          orb.centerAccent
        } ${isLight ? 'opacity-45' : 'opacity-65'}`}
      />

      {/* Crisp Architectural Dot-Matrix Overlay */}
      <div
        className={`absolute inset-0 bg-dot-matrix ${
          isLight ? 'opacity-70' : 'opacity-55'
        }`}
      />

      {/* Preset-Specific Modern SVG Vector Illustrations */}
      {preset === 'aurora' && (
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          className="relative w-full h-full"
        >
          <defs>
            <linearGradient id="addaAuroraRibbon" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#6366f1" />
              <stop offset="50%" stopColor="#8b5cf6" />
              <stop offset="100%" stopColor="#10b981" />
            </linearGradient>
            <linearGradient id="addaAuroraFill" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#6366f1" stopOpacity="0.9" />
              <stop offset="55%" stopColor="#a855f7" stopOpacity="0.6" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.85" />
            </linearGradient>
          </defs>
          {/* Sculpted translucent wave ribbons */}
          <path
            d="M-80 280 C 240 120, 560 440, 960 220 C 1180 95, 1360 190, 1520 130 L 1520 260 C 1340 310, 1170 210, 950 340 C 550 560, 230 240, -80 390 Z"
            fill="url(#addaAuroraFill)"
            fillOpacity={fillOpacity}
          />
          <path
            d="M-120 255 C 260 95, 570 420, 960 205 C 1200 85, 1380 185, 1580 120"
            fill="none"
            stroke="url(#addaAuroraRibbon)"
            strokeWidth="2.4"
            strokeOpacity={strokeOpacity}
          />
          <path
            d="M-100 660 C 280 510, 620 790, 1020 600 C 1250 490, 1410 595, 1560 530 L 1560 660 C 1390 725, 1230 620, 1000 730 C 600 910, 270 640, -100 780 Z"
            fill="url(#addaAuroraFill)"
            fillOpacity={fillOpacity * 0.85}
          />
          <path
            d="M-100 645 C 300 495, 630 770, 1020 585 C 1250 480, 1420 580, 1580 520"
            fill="none"
            stroke="url(#addaAuroraRibbon)"
            strokeWidth="2"
            strokeOpacity={strokeOpacity * 0.9}
          />
          {/* Floating glass rings & signal arcs */}
          <circle
            cx="1210"
            cy="210"
            r="145"
            fill="url(#addaAuroraRibbon)"
            fillOpacity={fillOpacity * 0.85}
          />
          <circle
            cx="1210"
            cy="210"
            r="210"
            fill="none"
            stroke="url(#addaAuroraRibbon)"
            strokeWidth="1.8"
            strokeDasharray="8 10"
            strokeOpacity={strokeOpacity}
          />
          <circle
            cx="210"
            cy="710"
            r="135"
            fill="none"
            stroke="#10b981"
            strokeWidth="2"
            strokeOpacity={strokeOpacity * 0.85}
          />
          <circle
            cx="210"
            cy="710"
            r="195"
            fill="none"
            stroke="#6366f1"
            strokeWidth="1.4"
            strokeDasharray="5 10"
            strokeOpacity={strokeOpacity * 0.75}
          />
        </svg>
      )}

      {preset === 'ocean' && (
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          className="relative w-full h-full"
        >
          <defs>
            <linearGradient id="addaOceanWave1" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0ea5e9" />
              <stop offset="100%" stopColor="#14b8a6" />
            </linearGradient>
            <linearGradient id="addaOceanWave2" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#0284c7" />
            </linearGradient>
          </defs>
          {/* Top-right silk wave crest */}
          <path
            d="M420 -40 Q 740 160 1120 70 T 1520 180 L 1520 -40 Z"
            fill="url(#addaOceanWave2)"
            fillOpacity={fillOpacity * 0.85}
          />
          {/* Layered bottom ocean topography waves */}
          <path
            d="M-60 610 Q 320 490 700 605 T 1500 570 L 1500 940 L -60 940 Z"
            fill="url(#addaOceanWave1)"
            fillOpacity={fillOpacity}
          />
          <path
            d="M-60 695 Q 360 585 760 700 T 1500 660 L 1500 940 L -60 940 Z"
            fill="url(#addaOceanWave2)"
            fillOpacity={fillOpacity * 1.1}
          />
          <path
            d="M-60 610 Q 320 490 700 605 T 1500 570"
            fill="none"
            stroke="#38bdf8"
            strokeWidth="2.2"
            strokeOpacity={strokeOpacity}
          />
          <path
            d="M-60 695 Q 360 585 760 700 T 1500 660"
            fill="none"
            stroke="#2dd4bf"
            strokeWidth="1.8"
            strokeOpacity={strokeOpacity * 0.85}
          />
          {/* Sonar water ripples */}
          <circle
            cx="260"
            cy="210"
            r="85"
            fill="url(#addaOceanWave1)"
            fillOpacity={fillOpacity * 0.7}
          />
          <circle
            cx="260"
            cy="210"
            r="145"
            fill="none"
            stroke="#0ea5e9"
            strokeWidth="2"
            strokeOpacity={strokeOpacity}
          />
          <circle
            cx="260"
            cy="210"
            r="215"
            fill="none"
            stroke="#14b8a6"
            strokeWidth="1.5"
            strokeDasharray="7 10"
            strokeOpacity={strokeOpacity * 0.8}
          />
        </svg>
      )}

      {preset === 'sunset' && (
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          className="relative w-full h-full"
        >
          <defs>
            <linearGradient id="addaSunset1" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#f43f5e" />
              <stop offset="50%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#8b5cf6" />
            </linearGradient>
          </defs>
          {/* Modern Bauhaus Solar Disk & Rings */}
          <circle
            cx="1140"
            cy="230"
            r="155"
            fill="url(#addaSunset1)"
            fillOpacity={fillOpacity * 1.25}
          />
          <circle
            cx="1140"
            cy="230"
            r="215"
            fill="none"
            stroke="url(#addaSunset1)"
            strokeWidth="2"
            strokeOpacity={strokeOpacity}
          />
          <circle
            cx="1140"
            cy="230"
            r="275"
            fill="none"
            stroke="url(#addaSunset1)"
            strokeWidth="1.4"
            strokeDasharray="10 12"
            strokeOpacity={strokeOpacity * 0.75}
          />
          {/* Geometric horizon ribbons */}
          <path
            d="M-80 650 C 280 510, 680 760, 1080 580 C 1270 495, 1410 550, 1520 490 L 1520 940 L -80 940 Z"
            fill="url(#addaSunset1)"
            fillOpacity={fillOpacity * 0.7}
          />
          <path
            d="M-80 650 C 280 510, 680 760, 1080 580 C 1270 495, 1410 550, 1520 490"
            fill="none"
            stroke="url(#addaSunset1)"
            strokeWidth="2.5"
            strokeOpacity={strokeOpacity}
          />
          {/* Modern floating prism shapes */}
          <polygon
            points="210,130 295,275 125,275"
            fill="url(#addaSunset1)"
            fillOpacity={fillOpacity * 0.65}
            stroke="#f59e0b"
            strokeWidth="2"
            strokeOpacity={strokeOpacity}
          />
          <circle
            cx="300"
            cy="700"
            r="85"
            fill="url(#addaSunset1)"
            fillOpacity={fillOpacity}
          />
        </svg>
      )}

      {preset === 'constellation' && (
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          className="relative w-full h-full"
        >
          <defs>
            <linearGradient id="addaOrbitGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#6366f1" />
              <stop offset="50%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#a855f7" />
            </linearGradient>
          </defs>
          {/* Large tilted orbital arcs */}
          <ellipse
            cx="720"
            cy="450"
            rx="560"
            ry="220"
            transform="rotate(-14 720 450)"
            fill="none"
            stroke="url(#addaOrbitGrad)"
            strokeWidth="1.6"
            strokeDasharray="6 10"
            strokeOpacity={strokeOpacity * 0.8}
          />
          <ellipse
            cx="720"
            cy="450"
            rx="410"
            ry="150"
            transform="rotate(16 720 450)"
            fill="none"
            stroke="url(#addaOrbitGrad)"
            strokeWidth="1.4"
            strokeOpacity={strokeOpacity * 0.65}
          />
          <g
            stroke={isLight ? '#4f46e5' : '#818cf8'}
            strokeWidth="1.6"
            strokeOpacity={strokeOpacity}
            fill={isLight ? '#4f46e5' : '#a5b4fc'}
            fillOpacity={strokeOpacity * 1.4}
          >
            {/* Geometric P2P constellation network lines */}
            <line x1="160" y1="160" x2="340" y2="230" />
            <line x1="340" y1="230" x2="260" y2="410" />
            <line x1="340" y1="230" x2="540" y2="150" />
            <line x1="1020" y1="180" x2="1220" y2="260" />
            <line x1="1220" y1="260" x2="1140" y2="460" />
            <line x1="1220" y1="260" x2="1340" y2="140" />
            <line x1="880" y1="700" x2="1080" y2="630" />
            <line x1="1080" y1="630" x2="1240" y2="760" />
            <line x1="150" y1="680" x2="320" y2="760" />
            <line x1="320" y1="760" x2="460" y2="640" />

            <circle cx="160" cy="160" r="4.5" />
            <circle cx="340" cy="230" r="6" />
            <circle cx="260" cy="410" r="4" />
            <circle cx="540" cy="150" r="3.5" />
            <circle cx="1020" cy="180" r="4.5" />
            <circle cx="1220" cy="260" r="6.5" />
            <circle cx="1140" cy="460" r="4.5" />
            <circle cx="1340" cy="140" r="3.5" />
            <circle cx="880" cy="700" r="4" />
            <circle cx="1080" cy="630" r="6" />
            <circle cx="1240" cy="760" r="4.5" />
            <circle cx="150" cy="680" r="4.5" />
            <circle cx="320" cy="760" r="6" />
            <circle cx="460" cy="640" r="4" />
          </g>
        </svg>
      )}

      {preset === 'cyber' && (
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          className="relative w-full h-full"
        >
          <defs>
            <linearGradient id="addaCyberHorizon" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#06b6d4" />
              <stop offset="50%" stopColor="#8b5cf6" />
              <stop offset="100%" stopColor="#ec4899" />
            </linearGradient>
            <linearGradient id="addaCyberFade" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.05" />
            </linearGradient>
          </defs>
          {/* Neon Horizon Glow Line */}
          <line
            x1="0"
            y1="520"
            x2="1440"
            y2="520"
            stroke="url(#addaCyberHorizon)"
            strokeWidth="2.4"
            strokeOpacity={strokeOpacity}
          />
          {/* 3D Perspective Grid */}
          <g stroke="url(#addaCyberFade)" strokeWidth="1.4" strokeOpacity={strokeOpacity * 0.95}>
            <line x1="720" y1="520" x2="-180" y2="900" />
            <line x1="720" y1="520" x2="90" y2="900" />
            <line x1="720" y1="520" x2="360" y2="900" />
            <line x1="720" y1="520" x2="600" y2="900" />
            <line x1="720" y1="520" x2="840" y2="900" />
            <line x1="720" y1="520" x2="1080" y2="900" />
            <line x1="720" y1="520" x2="1350" y2="900" />
            <line x1="720" y1="520" x2="1620" y2="900" />
            <line x1="0" y1="560" x2="1440" y2="560" />
            <line x1="0" y1="615" x2="1440" y2="615" />
            <line x1="0" y1="685" x2="1440" y2="685" />
            <line x1="0" y1="775" x2="1440" y2="775" />
          </g>
          {/* Geometric isometric hexagon prism */}
          <polygon
            points="1190,120 1285,175 1285,285 1190,340 1095,285 1095,175"
            fill="url(#addaCyberHorizon)"
            fillOpacity={fillOpacity * 0.6}
            stroke="url(#addaCyberHorizon)"
            strokeWidth="2"
            strokeOpacity={strokeOpacity}
          />
          <polygon
            points="210,180 270,215 270,285 210,320 150,285 150,215"
            fill="none"
            stroke="#06b6d4"
            strokeWidth="1.8"
            strokeOpacity={strokeOpacity * 0.85}
          />
        </svg>
      )}

      {preset === 'botanical' && (
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          className="relative w-full h-full"
        >
          <defs>
            <linearGradient id="addaLeafGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#10b981" />
              <stop offset="100%" stopColor="#84cc16" />
            </linearGradient>
          </defs>
          {/* Organic Modern Sweeping Botanical Curves & Vector Leaves */}
          <path
            d="M-60 860 C 120 580, 260 440, 480 420 C 310 560, 190 730, 80 920 Z"
            fill="url(#addaLeafGrad)"
            fillOpacity={fillOpacity * 1.1}
          />
          <path
            d="M110 910 C 210 660, 390 540, 620 550 C 440 650, 290 780, 210 930 Z"
            fill="url(#addaLeafGrad)"
            fillOpacity={fillOpacity * 0.8}
          />
          <path
            d="M1480 -40 C 1270 110, 1140 280, 1080 510 C 1230 340, 1370 190, 1520 70 Z"
            fill="url(#addaLeafGrad)"
            fillOpacity={fillOpacity * 1.05}
          />
          <path
            d="M1350 -40 C 1170 70, 1020 180, 960 360 C 1110 230, 1250 110, 1410 10 Z"
            fill="none"
            stroke="url(#addaLeafGrad)"
            strokeWidth="2.2"
            strokeOpacity={strokeOpacity}
          />
          <circle
            cx="260"
            cy="220"
            r="115"
            fill="url(#addaLeafGrad)"
            fillOpacity={fillOpacity * 0.7}
          />
          <circle
            cx="1190"
            cy="720"
            r="150"
            fill="none"
            stroke="url(#addaLeafGrad)"
            strokeWidth="2"
            strokeDasharray="8 12"
            strokeOpacity={strokeOpacity * 0.85}
          />
        </svg>
      )}
    </div>
  );
}
