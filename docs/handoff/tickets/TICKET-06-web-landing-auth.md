# TICKET-06: Next.js 90-Minute Scroll Landing Page (3D Pitch) & Auth Pages [WAVE 1 — PARALLEL]

- **Wave:** Wave 1 (Paralel dengan TICKET-01..05)
- **Blocked By:** TICKET-00

## Owned Files
- `apps/web/src/app/(marketing)/*`
- `apps/web/src/app/(auth)/*`
- `apps/web/src/components/landing/*`

## Scope & Requirements
Gunakan `docs/handoff/prototypes/pitchpulse_landing.html` sebagai acuan visual, alur narasi, dan interaksi:
1. **Landing Page (`/` — Route Group `(marketing)`):**
   - **Hero:** Hook *Chaos-to-Clarity* + demo interaktif Unified Command Bar (`⌘K`).
   - **Section Cerita 90 Menit (`#story`):** Split sticky layout (kiri: 4 babak `00' Pre-Match`, `34' First Half`, `68' Turning Point`, `90+4' Full Time`; kanan: **3D Tactical Pitch** pakai **Three.js** dengan 22 pemain, passing network, dan glowing 3D shot arc).
   - **Lenis + GSAP ScrollTrigger:** Sinkronkan *inertia smooth scroll* dengan pergantian babak 3D Pitch dan reveal Bento Grid.
   - **Isolasi Bundle:** Load Three.js, GSAP, dan Lenis via `next/dynamic(..., { ssr: false })` khusus di komponen landing agar tidak membebani dashboard.
   - Sertakan section *Interactive Preview*, *Bento Features Grid*, dan *Open Source CTA*.
2. **Halaman Auth (`/signin` & `/signup` — Route Group `(auth)`):**
   - Split-screen layout: showcase PitchPulse di kiri, form Sign In / Sign Up di kanan (Email/Password + OAuth Google/GitHub menuju Go API `/api/v1/auth/*` + pilih tim favorit awal saat signup).

## Acceptance Criteria & Verification
- `cd apps/web && pnpm typecheck && pnpm build` lulus.
- Responsif bersih di mobile & desktop, tanpa *hydration mismatch* pada komponen Three.js/Lenis/GSAP.

## Copy-Paste Prompt untuk Sub-Agent
> Baca `docs/handoff/ARCHITECTURE.md`, `docs/handoff/tickets/TICKET-06-web-landing-auth.md`, dan jadikan `docs/handoff/prototypes/pitchpulse_landing.html` sebagai acuan desain & narasi 90 menit. Implementasikan Landing Page (lazy-loaded Three.js + Lenis + GSAP) serta halaman Sign In / Sign Up terhubung ke Go Auth API. Batasi edit hanya pada Owned Files.
