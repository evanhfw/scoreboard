# TICKET-05: Next.js Dashboard UI, 2D Auto-Live Tracker, Charts & Unified ⌘K [WAVE 1 — PARALLEL]

- **Wave:** Wave 1 (Paralel dengan TICKET-01..04, 06)
- **Blocked By:** TICKET-00

## Owned Files
- `apps/web/src/app/(dashboard)/*`
- `apps/web/src/components/dashboard/*`
- `apps/web/src/stores/*`

## Scope & Requirements
Gunakan `docs/handoff/prototypes/pitchpulse_prototype.html` sebagai acuan visual, layout 3 kolom desktop + bottom nav mobile, dan UX:
1. **Shell & Matchday Core:** Matches Feed (date strip WIB, filter All/Live/Pinned/My Teams/Big Match), **Sticky Pinned Bar**, **Live Wall** multi-laga, **Badge Siaran Lokal**, **Spoiler-Free Mode** (`S` shortcut), dan tombol **Export `.ics`**.
2. **Match Detail & Integrated 2D Live Match Tracker:**
   - **Tab Overview:** Langsung menyatu di atas *Match Momentum Chart* & *Match Timeline* (tanpa tab tambahan!). **Non-clickable & auto-animated** ala ESPN GameCast, digerakkan oleh stream SSE `/api/v1/stream/matches` dengan graceful fallback jika liga tidak punya *key events*.
   - **Score-Change Micro-Flash:** Kedip emerald lembut + badge gol 8 detik saat skor berubah via SSE.
   - Tab lainnya: `Lineups`, `Stats`, `H2H & Form`, `Highlights`, plus contextual AI slot (*Preview / Catch Me Up / Recap*).
3. **Analytics-Heavy Charts (Recharts + shadcn Chart):** Match Momentum (interval 5'), Season Points Progression, Player Radar + Comparison, League Leaders, dan FDR.
4. **Unified Command Bar (`⌘K` pakai `cmdk`):** Pencarian cepat deterministik (`GET /api/v1/search`) + mode *Ask AI* (consume SSE `/api/v1/ai/copilot/stream`, ephemeral dengan tombol Clear).
5. **VIP Smart WA Alerts Modal:** Hanya dirender jika `user.role === 'VIP'` (tersembunyi penuh untuk `PUBLIC`).

## Acceptance Criteria & Verification
- `cd apps/web && pnpm typecheck && pnpm build` lulus.
- Zero import `three`, `gsap`, atau `lenis` di dalam folder `(dashboard)`.

## Copy-Paste Prompt untuk Sub-Agent
> Baca `docs/handoff/ARCHITECTURE.md`, `docs/handoff/tickets/TICKET-05-web-dashboard.md`, dan jadikan `docs/handoff/prototypes/pitchpulse_prototype.html` sebagai acuan visual & UX. Bangun seluruh halaman dan komponen dashboard Next.js dengan strict separation dari bundle Landing Page. Batasi edit hanya pada Owned Files.
