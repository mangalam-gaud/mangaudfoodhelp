<div align="center">

<img src="public/icon.svg" alt="Mangaud-FoodHelp Logo" width="72" height="72" />

# Mangaud-FoodHelp

**Free, Multilingual, Real-Time Surplus Food Rescue Network for Mumbai**

[![Domain](https://img.shields.io/badge/Domain-mangaudfoodhelp.ai.studio-161412?style=flat-square)](https://mangaudfoodhelp.ai.studio)
[![Stack](https://img.shields.io/badge/Stack-React%2019%20%C2%B7%20Express%20%C2%B7%20Neon%20Postgres-8B6628?style=flat-square)](#system-architecture)
[![Languages](https://img.shields.io/badge/Languages-EN%20%C2%B7%20%E0%A4%B9%E0%A4%BF%E0%A4%82%20%C2%B7%20%E0%A4%AE%E0%A4%B0%20%C2%B7%20%E0%AA%97%E0%AB%81-2E5A44?style=flat-square)](#key-capabilities)
[![License: MIT](https://img.shields.io/badge/License-MIT-161412?style=flat-square)](LICENSE)

</div>

---

## Overview

Every evening across Mumbai, hotels, banquet halls, college canteens, and community messes discard fresh, untouched surplus meals while students, daily commuters, and relief groups nearby lack real-time visibility.

**Mangaud-FoodHelp** connects verified donors, vetted NGOs, and local residents across **Kandivali, Borivali, Malad, Andheri East, and Bandra Kurla Complex (BKC)**—completely free of cost—with urgency-sorted discovery, atomic stock locking, single-use QR pickup passes, Google Maps service-gate routing, and conversational **Gemini Live** voice & text assistance.

---

## System Architecture

```mermaid
flowchart LR
    subgraph Client["React 19 + Vite PWA (Port 3000)"]
        UI["Editorial Public Landing & Role-Based Sidebar Dashboard"]
        SSE["EventSource Live Sync (/api/events)"]
        Cache["Offline QR Pass & Batch Queue"]
        Voice["Gemini Live Bidirectional Voice Concierge (EN / HI / MR / GU)"]
    end

    subgraph Server["Express API & RBAC Trust Engine (server.ts)"]
        Auth["scrypt Auth + TOTP 2FA (RFC 6238) + Bearer Sessions"]
        Lock["Atomic Reservation Engine (7m Check-in / 20m Arrival)"]
        Gate["Service-Gate Redaction & Zero-Leakage RBAC Guard (rbacGuard.ts)"]
        AI["Gemini Live WebSocket (/api/live/ws) + Interactions API (/api/assistant/*)"]
    end

    subgraph Storage["Dual-Ready Persistence"]
        PG[("Neon PostgreSQL\n(Drizzle ORM · Primary when DATABASE_URL is set)")]
        Local[(".data/secondserve-state.json\n(Automatic Resilient Fallback)")]
    end

    UI <--> Auth
    UI <--> Lock
    UI <--> Gate
    SSE <-- "State Broadcasts" --> Lock
    Voice <--> AI
    Server --> PG
    Server -. "Automatic Preview Fallback" .-> Local
```

---

## Food Rescue Lifecycle

```mermaid
sequenceDiagram
    actor Donor as Food Donor (Kitchen)
    participant Engine as Mangaud-FoodHelp Trust Engine
    actor Claimer as Receiver / NGO Runner

    Donor->>Engine: Log surplus via Presets / Text / Voice + Chef Sign-Off
    Engine-->>Claimer: Broadcast live batch (soonest expiry first, private gate hidden)
    Claimer->>Engine: Reserve portions (atomic stock lock + anti-hoarding cap)
    Engine-->>Claimer: Issue QR Pass + MFH Code + Unlock Service Gate + Maps Link
    Claimer->>Engine: Confirm "On My Way" (within 7 min) & arrive (within 20 min)
    Donor->>Engine: Verify Pickup Code / Adjust final trays & mark Collected
    Engine-->>Donor: Update meals saved, weight (kg), CO2 & surplus insights
```

---

## Role-Based Access Control (RBAC) Matrix

| Role | Sidebar Workspace | Claim / Post Scope | Location & Privacy | Safety & Accountability |
| :--- | :--- | :--- | :--- | :--- |
| **Guest Visitor** | Editorial Feed & Impact | Read-only discovery | Public neighborhood names only | Private service gates & dispatch codes redacted |
| **Food Receiver** | Meals Feed · Pickup Passes · Kitchens · Impact · Profile | `1–4` portions from Open Community venues | Unlocks counter & Google Maps after booking | `7m` check-in · `20m` arrival · 1-time friend transfer |
| **Verified NGO** | All & Bulk Meals · Active Dispatches · Kitchens · Impact · Profile | `10+` bulk hotel trays & open batches | Unlocks back-gate bays & masked dispatch PIN | Runner assignment · Temp rejection (`°C`) · Van reassign |
| **Food Donor** | Post Surplus · Verify Handoffs · Network · Directory · Insights | Preset / NLP / Voice posting with Chef Sign-Off | Controls public area vs private service gate | Single-use pickup verification · Early sold-out alert |
| **Trust Coordinator** | Partner Approvals · Safety Incidents · Feed · Kitchens · Impact | Approve / suspend NGOs & donors | Full audit trail across Mumbai zones | Resolve safety logs · Issue impact certificates & CSV |

---

## Key Capabilities

- **TOTP Two-Factor Authentication (2FA)**: RFC 6238 authenticator-app support compatible with Google Authenticator, Authy, 1Password, and Microsoft Authenticator. Includes QR setup, manual Base32 key, optional AES-256-GCM secret sealing (`TOTP_ENCRYPTION_KEY`), and 8 scrypt-hashed single-use backup recovery codes.
- **Zero-Leakage RBAC Boundaries (`src/utils/rbacGuard.ts`)**: Server-enforced permission matrix prevents cross-role data leakage, restricts demo sign-in strictly to vetted preview IDs, enforces verified organization clearance on donor/NGO actions, and redacts private hotel gates/dispatch codes until an active reservation exists.
- **Bidirectional Gemini Live Voice Concierge (`src/lib/server/liveMealAgent.ts`)**: Real-time WebSocket audio guide (`gemini-4-live`) requesting Microphone + GPS permissions smoothly, speaking in natural Indian English/Hindi/Marathi/Gujarati cadence, and executing verified UI tool calls (filtering meals, switching language, pinning GPS, opening passes/claim dialogs).
- **Installable PWA & Offline Resilience**: Custom obsidian-and-gold app emblem with maskable/Apple icons, smart install popup (`PWAInstallPopup`) supporting native install prompts and iOS Safari instructions, offline QR pass caching, and donor batch queueing via service worker.
- **Security Hardening**: Password hashing via `crypto.scryptSync` + `timingSafeEqual`, per-IP rate limiting, strict HTML/script sanitization, raster-only avatar validation, security headers without blocking AI Studio iframe embedding, and single-use 90s WebSocket session tickets.

---

## Project Structure

```text
├── server.ts                          # Express server, RBAC APIs, WebSocket Live Audio & SSE
├── drizzle.config.ts                  # Drizzle Kit PostgreSQL configuration
├── src/
│   ├── App.tsx                        # Root router, hero console, lazy modules & Live UI actions
│   ├── lib/
│   │   ├── liveAudioEngine.ts         # Browser 16kHz mic capture & 24kHz gapless PCM playback
│   │   └── server/liveMealAgent.ts    # Bidirectional Gemini Live bridge & single-use ticket store
│   ├── db/
│   │   ├── schema.ts                  # Drizzle PostgreSQL schema (7 tables)
│   │   ├── index.ts                   # Pool connection & idempotent schema bootstrap
│   │   ├── seed.ts                    # Deterministic Mumbai corridor seed data
│   │   └── memoryStore.ts             # File-backed fallback store (.data/secondserve-state.json)
│   ├── components/
│   │   ├── layout/                    # Role-adaptive left sidebar & hairline language select
│   │   ├── dashboard/                 # Verified partner directory & live alerts popover
│   │   ├── ui/                        # Warm-ivory loading skeletons
│   │   ├── BrandLogo.tsx              # Custom Mangaud-FoodHelp obsidian & gold emblem SVG
│   │   ├── PWAControls.tsx            # PWA install button, install popup & offline indicator
│   │   ├── GeminiVoiceAssistant.tsx   # Live Voice + Text conversational concierge panel
│   │   └── ...                        # Auth (with 2FA), Profile (2FA setup), Feed, Donor, Admin & Impact
│   └── utils/
│       ├── rbacGuard.ts               # Centralized RBAC allowlists, permissions & redaction helpers
│       ├── authCrypto.ts              # scrypt hashing, RFC 6238 TOTP 2FA & backup code helpers
│       ├── foodParser.ts              # Local Hinglish surplus parser & allergen inference
│       ├── geoDirections.ts           # Google Maps URL builder, Haversine distance & avatar guard
│       ├── reservationEngine.ts       # Atomic claim locking & 7m/20m timeout recovery
│       ├── workspaceHelpers.ts        # Live search/sort, role notifications & CSV generator
│       └── offlineCache.ts            # Offline pass & kitchen batch queue storage
├── public/                            # Vector icon, OG share image & maskable/Apple PWA icons
├── LICENSE                            # MIT License
└── .env.example                       # Environment variable template (GEMINI, DB, TOTP key)
```

---

## Setup & Commands

```bash
# Install dependencies
npm install

# Configure environment variables (copy .env.example -> .env)
# Set GEMINI_API_KEY, DATABASE_URL (optional), and TOTP_ENCRYPTION_KEY (optional)
cp .env.example .env

# Run development server (Express + Vite on http://localhost:3000)
npm run dev

# Push Drizzle schema to Neon PostgreSQL (when DATABASE_URL is set)
npx drizzle-kit push

# Type-check & production build
npm run lint
npm run build

# Start production server
npm start
```

---

## License

Released under the [MIT License](LICENSE).
