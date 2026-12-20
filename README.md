# Adda (আড্ডা) — Private Instant Chat, Voice & Video

**Adda** (*আড্ডা*) is an open-source, zero-sign-up, peer-to-peer real-time hangout web app built with Next.js, WebRTC, and end-to-end encryption. Designed for effortless conversation and warm Bangladeshi *adda* vibes, connect 1-on-1 with someone new in **Discover** or share a private **Room Code** (`ADDA-XXXX-XXXX`)—starting in distraction-free **Text Mode**, with consent-based upgrades to **Voice** and **Video**.

Every unreported conversation lives strictly in memory (**RAM-only**). Nothing is logged to a database, and chats automatically wipe 10 seconds after a session ends.

---

## Key Features

### 1. Ephemeral Conversations & Keep in Touch (Friends)
- **Zero Chat History**: Messages, reactions, and shared photos stay strictly in memory (**RAM-only**) and are wiped automatically 10 seconds after you disconnect.
- **10-Second Post-End Hold + Keep in Touch**: When a connected chat or call ends, WebRTC/media disconnects immediately and the conversation remains visible for a **10-second countdown** (`Close (10s)`, `Find Next Person`), giving both sides time to tap **Keep in Touch** or **Report**.
- **Mutual Friends & Pairwise Private Bridges (`Friends` Tab)**:
  - Tap **Keep in Touch** mid-chat or during the post-end countdown. If both peers accept (or both tap independently for an instant double-blind match), each browser saves the connection locally (`adda_friends_v1`) with a unique deterministic pairwise channel (`PAIR-XXXX-XXXX`) without exposing personal Room Codes.
  - Shows live **Online • Ready to chat** indicators (`friend-ping` / `friend-pong`), custom private memory notes, synced profile photos, 1-tap **Ring Now**, and 2-step **Remove** (which breaks the pairwise bridge permanently).
- **Browser-Saved Display Name & Photo (Optional)**: Through **Your Identity** (`Name & Photo`), users can optionally save a custom display name, avatar color, and circular **Profile Photo** locally in `localStorage` (`adda_saved_alias_v1`)—or click **Reset** anytime to revert cleanly to a fresh anonymous `Guest-XXXX` and rotate their Room Code.

### 2. Text-First Calls & Mutual Media Upgrades
- **Starts in Text Mode**: Matches and room calls connect immediately in fast text chat without triggering camera/mic permission popups.
- **Ask-Before-Media Upgrades**: Switching to **Voice** or **Video** sends an explicit **Allow / Decline** prompt to your peer before turning on audio or video tracks.
- **Rich P2P Messaging**:
  - One-tap conversation icebreakers
  - Typing indicators, single/double seen checkmarks, emoji reactions (`👍 ❤️ 😂 😮 🔥 👏`), and reply quotes
  - **EXIF-stripped photo sharing** with in-chat lightbox preview & download
- **Modern Call Stage (`VideoGrid`)**:
  - Animated circular speaking rings around active avatars (`AudioContext` RMS level detection)
  - 1-on-1 stage with floating Picture-in-Picture self-view and multi-participant mesh grid
  - Screen sharing (`MonitorUp`), mic/camera toggles, and 1-tap downgrade back to **Text Only**

### 3. Safety, Reporting & Auto-Expiring IP-Hash Bans
- **Per-Chat `⋮` Safety Menu & Post-End Report**: Every chat includes **Report user** and **Block user** actions (`ChatPanel` header `⋮` menu and post-end bar).
- **Local Blocklist (`adda_blocked_v1`)**: Blocked peers are automatically skipped in Discover matchmaking and ignored on Room call requests.
- **Salted IP-Hash Enforcement (`/api/report` & `/api/signal`)**:
  - Raw IP addresses are **never stored**—only a salted SHA-256 `ip_hash`.
  - When **3+ unique reporter IP hashes** report the same `reported_ip_hash` within 24 hours, `/api/signal` automatically applies a temporary restriction (**24 hours** on 1st offense, **7 days** on repeat) that cannot be bypassed by clearing cookies or opening Incognito.
  - Bans expire automatically once `expires_at` passes.
- **Protected `/admin` Moderation & Zero-PII Analytics Console**:
  - Protected by `ADMIN_SECRET` via `/api/admin`.
  - Displays aggregate zero-PII counters (`total_users_created`, live online count, total messages, photos, matches, room calls, reports, active bans), submitted report text excerpts, and **Ban 24h / Ban 7d / Unban / Dismiss** controls.

### 4. Persistent Static Room Codes with 1-Tap Rotation
- **Static Personal Room (`ADDA-XXXX-XXXX`)**: Stored locally in `localStorage` (`adda_room_code_v1`) so bookmarked room links (`/?room=ADDA-...`) stay valid across browser refreshes (legacy `ADDA-` codes auto-upgrade seamlessly).
- **Always-On Room Inbox**: Listeners receive an instant frosted **Incoming Call** banner (`Accept` / `Decline`) whenever someone rings their Room Code, even while browsing **Discover**.
- **1-Tap `New Code` Rotation**: Rotate your Room Code anytime from the sidebar or **Rooms** card.

### 5. Modern UI, Themes, Vector Backgrounds & Synthesized Audio
- **Botanical & Dark Default + White (Light) Mode**: Full semantic Light/Dark theme support (`data-theme="dark" | "light"` persisted in `adda_theme_v2`).
- **7 Curated Dynamic Backgrounds** (`adda_bg_v2`): **Botanical** (default), **Aurora Flow**, **Ocean Silk**, **Sunset Glass**, **Starlight**, **Cyber Grid**, and **Clean Studio**.
- **Web Audio Sound Engine & Reactive Logo (`TalkLogo`)**: Synthesized audio cues and GPU-composited logo animations for `idle`, `calling`, `ringing`, `connected`, `msg-sent`, `msg-received`, `dropped`, and `ended` states, with a global mute toggle.
- **Mobile & Tablet Responsive**: Collapsible tablet icon rail, full desktop sidebar, mobile bottom navigation bar, segmented **Stage / Chat** switcher during mobile calls, and 44px touch targets.
- **Privacy-Preserving Presence Indicator**: Displays `Online now` while under 20 active users and reveals the exact live count once 20+ users are online.

---

## Privacy & Security Architecture

| Layer | Implementation |
| --- | --- |
| **Chat & Photo Payload Encryption** | Client-side ECDH (`P-256`) key exchange + AES-GCM (`deriveSharedAesKey`, `encryptJson` / `decryptJson`) over WebRTC `RTCDataChannel` when `crypto.subtle` is available; WebRTC DTLS protects transport regardless |
| **Audio / Video Streams** | Peer-to-peer WebRTC protected by DTLS-SRTP |
| **Photo Metadata Stripping** | Uploaded avatars (`160×160` JPEG) and shared photos are re-encoded via HTML5 `<canvas>` to strip EXIF/GPS metadata |
| **Signaling** | Hybrid `nostr-tools` WebSocket relays + `BroadcastChannel`, or zero-storage in-memory SSE/POST relay (`/api/signal` when `NEXT_PUBLIC_DISABLE_NOSTR=true`) |
| **Abuse Prevention** | Salted SHA-256 IP hashes (`IP_HASH_SALT`) with 3-reporter unique-IP threshold and automatic 24h/7d expiry |
| **Local Browser Keys** | `adda_friends_v1`, `adda_blocked_v1`, `adda_peer_id_v1`, `adda_tab_hb_v1`, `adda_saved_alias_v1`, `adda_room_code_v1`, `adda_theme_v2`, `adda_bg_v2`, `talkp2p_sound_muted_v1` |

> **HTTPS Note for Camera/Mic & WebCrypto**: Browsers restrict `navigator.mediaDevices.getUserMedia` and `crypto.subtle` to **HTTPS** or `http://localhost`. Text chat, room signaling, and canvas avatar/photo uploads still work over plain HTTP on LAN, while voice/video calls on remote devices require HTTPS.

---

## Tech Stack

- **Framework**: Next.js `16.5.2` (App Router, Turbopack, `cacheComponents: true`)
- **UI**: React `19.3.1`, TypeScript, Tailwind CSS `4.3.3`, `lucide-react`
- **Real-Time Media & Signaling**: Native WebRTC (`MeshPeerManager`), `nostr-tools`, Server-Sent Events (`/api/signal`), `BroadcastChannel`
- **Optional Infrastructure**: Turso / LibSQL (`@libsql/client`) for persistent stats & safety reports, Cloudflare Realtime TURN (`/api/turn-credentials`)

---

## Project Structure

```text
src/
├── app/
│   ├── admin/page.tsx                # Protected moderation & zero-PII analytics console
│   ├── api/
│   │   ├── admin/route.ts            # Bearer/header ADMIN_SECRET moderation & ban API
│   │   ├── metrics/route.ts          # Anonymous heartbeats, 1m buckets & O(1) site_totals
│   │   ├── report/route.ts           # Safety report intake + unique-reporter auto-ban
│   │   ├── signal/route.ts           # In-memory SSE + POST signaling relay w/ IP-ban check
│   │   └── turn-credentials/route.ts # Public STUN + optional Cloudflare TURN ICE config
│   ├── stats/page.tsx                # Public live activity & online telemetry dashboard
│   ├── globals.css                   # Theme tokens, mesh presets, and GPU keyframe animations
│   ├── layout.tsx                    # Root fonts, viewport, and theme hydration attributes
│   └── page.tsx                      # Main Adda workspace (Discover, Rooms, Friends, Call/Chat)
├── components/
│   ├── BackgroundVectors.tsx         # Mesh orbs, dot matrix, and 7 SVG vector presets
│   ├── ChatPanel.tsx                 # Messaging UI, reactions, replies, lightbox, safety menu
│   ├── FriendsView.tsx               # Saved Friends list with Online status, notes, Ring & Remove
│   ├── ProfileModal.tsx              # Local Display Name, Avatar Color, Photo upload & Reset
│   ├── ReportModal.tsx               # Safety report & block modal
│   ├── TalkLogo.tsx                  # State-reactive animated Adda brand mark
│   ├── UserAvatar.tsx                # Circular photo/initials avatar with speaking & ringing rings
│   └── VideoGrid.tsx                 # Responsive 1:1 Stage+PiP and multi-peer grid with RMS rings
├── lib/
│   ├── crypto.ts                     # ECDH, AES-GCM helpers, EXIF canvas strippers, ID/code gen
│   ├── friends.ts                    # Deterministic PAIR-XXXX-XXXX bridges & local friend storage
│   ├── safety.ts                     # Salted IP hashing, auto-expiring bans & memory fallback
│   ├── signaling.ts                  # Nostr + BroadcastChannel + /api/signal transport
│   ├── sound.ts                      # Web Audio API synthesized sound engine
│   ├── turso.ts                      # Optional LibSQL/Turso client & idempotent schema setup
│   └── webrtc.ts                     # WebRTC mesh manager (offers, ICE, chunked encrypted data)
└── types/
    └── talk.ts                       # Shared TypeScript interfaces
```

---

## Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables (Optional)
Copy `.env.example` to `.env.local` and fill in only what you need. Adda runs out of the box with zero external services (using in-memory signaling, public STUN servers, and in-memory fallback counters):

```bash
cp .env.example .env.local
```

```env
# Use built-in SSE (/api/signal) + BroadcastChannel instead of public Nostr relays
NEXT_PUBLIC_DISABLE_NOSTR=true

# Optional: Turso LibSQL database for persistent /stats, /admin, and safety reports
TURSO_DATABASE_URL=
TURSO_AUTH_TOKEN=

# Optional: Secret to unlock /admin and /api/admin, plus salt for SHA-256 IP hashing
ADMIN_SECRET=
IP_HASH_SALT=

# Optional: Cloudflare Realtime TURN (recommended for strict mobile/NAT firewalls)
CLOUDFLARE_TURN_KEY_ID=
CLOUDFLARE_TURN_API_TOKEN=
```

### 3. Run Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000). On Windows PowerShell if script execution policy blocks `.ps1` shims, use `npm.cmd run dev` and `npx.cmd tsc --noEmit`.

### 4. Typecheck, Production Build & Lint
```bash
npx tsc --noEmit
npm run build
npm run start
npm run lint
```

---

## Deployment & Scaling Notes

- **Vercel / Node.js**: Works out of the box for small/medium traffic. Set `ADMIN_SECRET`, `IP_HASH_SALT`, and optional `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` in your host's environment settings.
- **Scaling Toward 1M Users**:
  - **Signaling**: Move `/api/signal` from single-process in-memory SSE to **Cloudflare Workers + Durable Objects**, **Upstash Redis Pub/Sub**, or decentralized **Nostr relays**.
  - **Voice/Video**: ~80% of P2P calls connect directly via free STUN; add **Cloudflare Realtime TURN** or regional `coturn` for strict symmetric-NAT mobile networks.
  - **Edge Bans & Metrics**: Cache active `ip_bans` in Edge KV/Redis and flush batched metric increments every 60s to keep database writes minimal.

---

## Contributing

Contributions, bug reports, and UI/accessibility improvements are welcome! Please fork the repository, create a feature branch, run `npx tsc --noEmit` and `npm run build` before opening a Pull Request, and never commit `.env` or `.env.local` files.

## License

Licensed under the [MIT License](LICENSE).
