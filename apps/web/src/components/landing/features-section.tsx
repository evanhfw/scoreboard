import { BarChart3, Pin, Sparkles, Tv, Zap } from "lucide-react";

const cards = [
  {
    className: "md:col-span-3",
    icon: <Pin className="size-5" />,
    iconClass: "border-live/30 bg-live/15 text-live",
    title: "Pantau beberapa laga sekaligus",
    body: "Sematkan laga tim favoritmu di atas layar. Kalau ada pertandingan lain yang juga seru, buka Live Wall untuk memantau sampai empat laga sekaligus.",
    tags: ["Skor tersemat", "Live Wall"],
    tagClass: "border-live/25 bg-live/10 text-live",
  },
  {
    className: "md:col-span-3",
    icon: <Sparkles className="size-5" />,
    iconClass: "border-ai/35 bg-ai/10 text-ai",
    title: "Kejar yang terlewat",
    body: "Baru bisa nonton di babak kedua? Baca ringkasan AI dulu. Kalau masih penasaran, tekan ⌘K untuk bertanya soal tim atau pemain.",
    tags: ["Ringkasan laga", "Tanya AI"],
    tagClass: "border-ai/35 bg-ai/[0.06] text-ai",
  },
  {
    id: "analytics",
    className: "md:col-span-2",
    icon: <BarChart3 className="size-5" />,
    iconClass: "border-sky-500/30 bg-sky-500/15 text-sky-400",
    title: "Lihat kapan laga berubah",
    body: "Cek kapan timmu mulai menekan lewat grafik momentum. Kamu juga bisa membandingkan dua pemain atau melihat perolehan poin tim dari pekan ke pekan.",
    tags: [],
    tagClass: "",
  },
  {
    className: "md:col-span-2",
    icon: <Tv className="size-5" />,
    iconClass: "border-amber-500/30 bg-amber-500/15 text-amber-400",
    title: "Cari tahu di mana bisa nonton",
    body: "Cek apakah laganya tayang di Vidio, Indosiar, atau Champions TV. Simpan jadwalnya ke kalender supaya kamu ingat jam mainnya.",
    tags: [],
    tagClass: "",
  },
  {
    className: "md:col-span-2",
    icon: <Zap className="size-5" />,
    iconClass: "border-live/30 bg-live/15 text-live",
    title: "Pesan WhatsApp untuk pengguna VIP",
    body: "Mau dikabari kalau skor masih imbang setelah menit ke-75? Pilih kapan kamu mau dapat pesan dan atur jam tenang supaya tidurmu nggak terganggu.",
    tags: [],
    tagClass: "",
  },
];

export function FeaturesSection() {
  return (
    <section id="features" className="border-t border-line/70 py-16 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-12 max-w-2xl" data-reveal>
          <span className="text-xs font-semibold tracking-widest text-live uppercase">Fitur PitchPulse</span>
          <h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-4xl">
            Cara kamu nonton, kamu yang atur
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
