import { BarChart3, Pin, Sparkles, Tv, Zap } from "lucide-react";

const cards = [
  {
    className: "md:col-span-3",
    icon: <Pin className="size-5" />,
    iconClass: "border-live/30 bg-live/15 text-live",
    title: "Pin Match & Live Wall",
    body: "Sematkan pertandingan penting di sticky bar atas atau buka mode Live Wall untuk memantau 2–4 laga besar berdampingan sekaligus.",
    tags: ["Sticky Live Bar", "Multi-Match Grid"],
    tagClass: "border-live/25 bg-live/10 text-live",
  },
  {
    className: "md:col-span-3",
    icon: <Sparkles className="size-5" />,
    iconClass: "border-ai/35 bg-ai/10 text-ai",
    title: "AI Catch Me Up & Unified ⌘K",
    body: "Telat nonton menit ke-65? Klik satu tombol untuk ringkasan instan. Atau tekan ⌘K untuk pencarian cepat tim/pemain sekaligus tanya AI.",
    tags: ["Auto Recap", "Ephemeral Chat"],
    tagClass: "border-ai/35 bg-ai/[0.06] text-ai",
  },
  {
    id: "analytics",
    className: "md:col-span-2",
    icon: <BarChart3 className="size-5" />,
    iconClass: "border-sky-500/30 bg-sky-500/15 text-sky-400",
    title: "Analytics-Heavy Charts",
    body: "Match Momentum menit per menit, Player Radar Comparison, Season Points Progression, hingga Fixture Difficulty Rating (FDR).",
    tags: [],
    tagClass: "",
  },
  {
    className: "md:col-span-2",
    icon: <Tv className="size-5" />,
    iconClass: "border-amber-500/30 bg-amber-500/15 text-amber-400",
    title: "Siaran Lokal & .ics",
    body: "Badge langsung channel lokal (Vidio, Indosiar, Champions TV), mode Spoiler-Free buat laga subuh, dan ekspor jadwal ke kalender (.ics).",
    tags: [],
    tagClass: "",
  },
  {
    className: "md:col-span-2",
    icon: <Zap className="size-5" />,
    iconClass: "border-live/30 bg-live/15 text-live",
    title: "Smart WA Alerts (VIP)",
    body: "Aturan notifikasi WhatsApp khusus (misal Big Match imbang di menit 75+) lengkap dengan Quiet Hours jam 01:00–05:00 WIB.",
    tags: [],
    tagClass: "",
  },
];

export function FeaturesSection() {
  return (
    <section id="features" className="border-t border-line/70 py-16 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-12 max-w-2xl" data-reveal>
          <span className="text-xs font-semibold tracking-widest text-live uppercase">Fitur Superapp</span>
          <h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-4xl">
            Semua yang Dicari Fans Bola, Tanpa Iklan Mengganggu
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-6">
          {cards.map((card) => (
            <div
              key={card.title}
              id={card.id}
              data-reveal
              className={`flex flex-col justify-between gap-5 rounded-3xl border border-line bg-surface p-6 transition hover:border-live/40 ${card.className}`}
            >
              <div>
                <div className={`mb-4 flex size-10 items-center justify-center rounded-xl border ${card.iconClass}`}>
                  {card.icon}
                </div>
                <h3 className={`${card.tags.length ? "text-lg" : "text-base"} font-bold`}>{card.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">{card.body}</p>
              </div>
              {card.tags.length ? (
                <div className="flex items-center gap-2 text-[11px] font-medium">
                  {card.tags.map((tag) => (
                    <span key={tag} className={`rounded-lg border px-2.5 py-1 ${card.tagClass}`}>
                      {tag}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
