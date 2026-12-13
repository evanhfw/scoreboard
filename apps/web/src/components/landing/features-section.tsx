import { CalendarDays, EyeOff, LayoutGrid, MessageCircle, ChartNoAxesCombined, Tv } from "lucide-react";

const features = [
  { icon: CalendarDays, title: "Local kick-off times", body: "See fixtures in your device’s time zone and add matches to your calendar." },
  { icon: Tv, title: "Broadcast listings", body: "Find TV channels and streaming services where coverage is available." },
  { icon: EyeOff, title: "Spoiler-free mode", body: "Hide final scores until you’ve watched the replay." },
  { icon: LayoutGrid, title: "Live Wall", body: "Track up to four matches side by side when kick-offs overlap." },
  { icon: ChartNoAxesCombined, title: "Match stats", body: "Spot shifts in momentum and compare the quality of chances with expected goals." },
  { icon: MessageCircle, title: "WhatsApp alerts for VIPs", body: "Choose which events deserve a notification and set quiet hours for the rest." },
];

export function FeaturesSection() {
  return (
    <section id="features" className="border-t border-line">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
        <p className="text-xs font-bold tracking-widest text-live uppercase">Features</p>
        <h2 className="mt-4 max-w-2xl text-3xl font-bold tracking-tight sm:text-5xl">Your matchday, your way.</h2>
        <div className="mt-12 grid gap-x-12 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {features.map(({ icon: Icon, title, body }) => (
            <article key={title} className="border-t border-line pt-6" data-reveal>
              <Icon className="mb-4 text-live" />
              <h3 className="text-lg font-semibold">{title}</h3>
              <p className="mt-2 leading-relaxed text-muted-foreground">{body}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
