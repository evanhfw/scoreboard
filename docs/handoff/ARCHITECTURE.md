# PitchPulse — System Architecture & Engineering Contract

## 1. Ringkasan Stack

| Layer | Teknologi | Catatan Arsitektur |
| :--- | :--- | :--- |
| **Frontend** | Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui, `cmdk`, Lucide React | `three`, `gsap`, dan `lenis` **wajib lazy-loaded hanya di route `/`** (`ssr: false`). |
| **Frontend State & Charts** | TanStack Query, Zustand, Recharts (shadcn Chart), Motion (`motion/react`) | 2D Live Match Tracker memakai SVG + CSS/RAF ringan (bukan Three.js). |
| **Backend** | **Go 1.23+ Modular Monolith** (`go-chi/chi/v5`) | 1 binary tunggal: REST API + SSE Hub + Adaptive Poller + VIP WA Worker. |
| **Database** | PostgreSQL 16 (`pgx/v5` + `sqlc` + `goose`) | **Source of Truth.** Frontend tidak pernah memanggil ESPN langsung. |
| **Cache & Dedup** | Redis 7 (`go-redis/v9`) | Hot cache API, rate-limiter Copilot `⌘K`, dan deduplikasi WA alerts. |
| **AI Layer** | `openai/openai-go` (OpenAI-compatible `WithBaseURL`) | Deterministic Context Injection dari Postgres/Redis; 4 fitur O(1) shared cache + 1 fitur ephemeral SSE. |
| **Auth** | Full Auth di Go (`internal/auth`) | Email/Password (`argon2id`) + Google/GitHub OAuth (`golang.org/x/oauth2`), HttpOnly Secure Cookie, RBAC `PUBLIC | VIP`. |
| **Reverse Proxy** | Caddy 2 | Same-origin (`/` → Next.js, `/api/*` → Go API), `flush_interval -1` untuk SSE. |
| **WhatsApp Gateway** | External Hosted WAHA | Tidak termasuk di `docker-compose.yml`; dihubungkan lewat `WAHA_BASE_URL` & `WAHA_API_KEY`. |

## 2. Struktur Monorepo & Batas Kepemilikan Modul (Anti-Conflict)

```text
pitchpulse/
├── apps/
│   └── web/
│       └── src/
│           ├── app/
│           │   ├── (marketing)/        # Owned by TICKET-06 (Landing Page 90 Menit)
│           │   ├── (auth)/             # Owned by TICKET-06 (Sign In / Sign Up)
│           │   └── (dashboard)/        # Owned by TICKET-05 (Matches, Live Wall, Teams, Leagues, News)
│           ├── components/
│           │   ├── ui/                 # Owned by TICKET-00 (shadcn/ui primitives)
│           │   ├── landing/            # Owned by TICKET-06
│           │   └── dashboard/          # Owned by TICKET-05
│           └── lib/                    # Owned by TICKET-00 (api client, query client, types)
├── services/
│   └── api/
│       ├── cmd/api/main.go             # Initialized in TICKET-00, wired in TICKET-07
│       ├── internal/
│       │   ├── platform/               # Owned by TICKET-00 (config, db, redis, eventbus, logger)
│       │   ├── auth/                   # Owned by TICKET-01
│       │   ├── users/                  # Owned by TICKET-01
│       │   ├── ingestion/              # Owned by TICKET-02 (ESPN Adapter + Adaptive Poller)
│       │   ├── matches/                # Owned by TICKET-02 (Read API + .ics export)
│       │   ├── analytics/              # Owned by TICKET-02 (Momentum, Radar, FDR, Leaders)
│       │   ├── realtime/               # Owned by TICKET-03 (SSE Hub)
│       │   ├── alerts/                 # Owned by TICKET-03 (VIP WA Rule Engine -> WAHA)
│       │   └── ai/                     # Owned by TICKET-04 (openai-go + Cache + Copilot SSE)
│       ├── db/
│       │   ├── migrations/             # Owned by TICKET-00
│       │   └── queries/                # SQL files for sqlc (per-module .sql files)
│       └── sqlc.yaml                   # Owned by TICKET-00
├── config/broadcasts.json
├── docker-compose.yml
├── Caddyfile
└── docs/handoff/
```

## 3. Aliran Data & Event-Driven Modular Monolith

1. **Sync-to-Postgres (Zero Direct ESPN Fetch dari Frontend):**
   - `internal/ingestion` mem-poll ESPN Public API secara adaptif (**15–20 detik** saat ada laga `LIVE`, **5 menit** saat ada laga `UPCOMING` hari ini, **30 menit** saat idle), dilindungi `golang.org/x/sync/singleflight`.
   - Hasil poll di-UPSERT ke PostgreSQL (`matches`, `match_events`, `standings`, `teams`, `players`) dan memperbarui hot cache Redis.
2. **In-Process Event Bus (`internal/platform/eventbus`):**
   - Saat diff state mendeteksi event baru (gol, kartu, perubahan skor, status berubah), `ingestion` menerbitkan `MatchEventOccurred` ke Event Bus internal.
   - `internal/realtime` (SSE Hub) men-subscribe event tersebut dan melakukan *fan-out* ke client yang terhubung pada `/api/v1/stream/matches` (menggerakkan skor live & 2D Live Match Tracker).
   - `internal/alerts` men-subscribe event yang sama, mengecek `wa_alert_rules` user `VIP`, memvalidasi Quiet Hours (`01:00–05:00 WIB`), cek Redis dedup key (`wa:sent:{ruleId}:{matchId}:{eventKey}`), lalu mengirim HTTP POST ke WAHA eksternal.

## 4. Arsitektur AI Layer & Skala Biaya O(1)

| Fitur AI | Endpoint | Cache Key (Postgres `ai_summaries`) | Skala Call |
| :--- | :--- | :--- | :--- |
| **Match Preview** | `GET /api/v1/ai/matches/{id}/preview` | `preview:{matchId}` | 1x per laga (O(1) thd user) |
| **Catch Me Up** | `GET /api/v1/ai/matches/{id}/catchup` | `catchup:{matchId}:{home}-{away}:{minBucket10}` | ~6–10x per laga LIVE (O(1) thd user) |
| **Post-Match Recap** | `GET /api/v1/ai/matches/{id}/recap` | `recap:{matchId}` | 1x permanen per laga (O(1) thd user) |
| **Daily Brief** | `GET /api/v1/ai/daily-brief` | `brief:{teamId}:{YYYY-MM-DD}` lalu digabung deterministik | 1x per tim/hari (O(1) thd user) |
| **Unified `⌘K` Copilot** | `POST /api/v1/ai/copilot/stream` (SSE) | **Ephemeral (tidak disimpan ke DB)** | Per query aktif (dilindungi Redis rate-limit) |

- **Grounding Rule:** Go selalu mengambil snapshot data dari Postgres/Redis lalu menyuntikkannya ke *system prompt* (`Deterministic Context Injection`). Gunakan defensive JSON parser untuk 4 endpoint summary agar portable di semua endpoint OpenAI-compatible.

## 5. Design Tokens (Wajib Konsisten dengan Prototypes)

- **Background:** `#0B0F17` | **Surface:** `#131A26` | **Elevated:** `#1B2434` | **Border:** `#1F2937`
- **Primary / LIVE Accent:** `#10B981` (Electric Emerald)
- **AI Accent (Khusus fitur AI):** `#8B5CF6` / `#6366F1` (Violet / Indigo)
- **Typography:** `Inter` dengan `font-variant-numeric: tabular-nums` pada semua angka skor, menit, dan klasemen.
- **Timezone Default:** `Asia/Jakarta` (WIB).
