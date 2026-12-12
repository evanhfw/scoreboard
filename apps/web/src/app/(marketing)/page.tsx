import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function MarketingHome() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
      <p className="text-xs font-semibold uppercase tracking-[0.3em] text-live">90 menit dalam satu scroll</p>
      <h1 className="max-w-3xl text-balance text-4xl font-extrabold tracking-tight md:text-6xl">
        Chaos to clarity untuk setiap pertandingan.
      </h1>
      <p className="max-w-xl text-pretty text-muted-foreground">
        Landing page placeholder. TICKET-06 menggantikan halaman ini.
      </p>
      <Button asChild size="lg">
        <Link href="/matches">Buka Dashboard</Link>
      </Button>
    </main>
  );
}
