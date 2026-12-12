"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type SubmitEvent } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { ApiError, api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OAuthButtons } from "./oauth-buttons";
import { PasswordField } from "./password-field";

export function SignInForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (!email.includes("@")) {
      setError("Format email belum valid.");
      return;
    }
    if (password.length === 0) {
      setError("Masukkan password kamu.");
      return;
    }

    setPending(true);
    try {
      await api("/api/v1/auth/signin", { method: "POST", body: { email, password } });
      toast.success("Berhasil masuk. Selamat datang kembali!");
      router.push("/matches");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal masuk. Coba lagi.");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="space-y-5 rounded-3xl border border-line bg-surface p-6">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-white">Masuk ke PitchPulse</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          Sinkronkan Pinned Match dan tim favoritmu di semua perangkat.
        </p>
      </div>

      <OAuthButtons />

      <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
        <div className="h-px flex-1 bg-line" />
        <span>atau dengan email</span>
        <div className="h-px flex-1 bg-line" />
      </div>

      <form onSubmit={submit} className="space-y-3.5" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="signin-email" className="text-xs font-medium text-foreground/80">
            Email
          </Label>
          <Input
            id="signin-email"
            name="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
            placeholder="nama@email.com"
            className="h-10 text-xs"
          />
        </div>

        <PasswordField id="signin-password" value={password} onChange={setPassword} autoComplete="current-password" />

        {error ? (
          <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
            {error}
          </p>
        ) : null}

        <Button type="submit" disabled={pending} className="h-11 w-full text-xs font-bold shadow-lg shadow-live/20">
          {pending ? <Loader2 className="size-4 animate-spin" /> : null}
          {pending ? "Memproses…" : "Sign In Sekarang"}
        </Button>
      </form>

      <p className="text-center text-xs text-muted-foreground">
        Belum punya akun?{" "}
        <Link href="/signup" className="font-semibold text-live hover:underline">
          Daftar gratis
        </Link>
      </p>
    </div>
  );
}
