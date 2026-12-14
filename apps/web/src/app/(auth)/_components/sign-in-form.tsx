"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type SubmitEvent } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { ApiError, api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OAuthButtons } from "./oauth-buttons";

export function SignInForm({ notice }: { notice: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [wait, setWait] = useState(0);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function sendCode() {
    if (pending || wait) return;
    setPending(true);
    setError(null);
    try {
      await api("/api/v1/auth/otp/request", { method: "POST", body: { email } });
      setSent(true);
      setCode("");
      setWait(60);
      toast.success("Check your inbox for your code.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not send your code.");
    } finally {
      setPending(false);
    }
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!sent) return sendCode();
    setError(null);
    setPending(true);
    try {
      const res = await api<{ is_new_user?: boolean }>("/api/v1/auth/otp/verify", {
        method: "POST",
        body: { email, code },
      });
      router.replace(res?.is_new_user ? "/onboarding" : "/matches");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not verify your code.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-5 rounded-3xl border border-line bg-surface p-6">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-white">
          {sent ? "Check your email" : "Welcome to Scoreboard"}
        </h1>
        <p className="mt-1 text-xs text-muted-foreground">
          {sent
            ? "Enter the six-digit code we sent to " + email + ". It expires in 5 minutes."
            : "Sign in or create an account to sync your favourite teams."}
        </p>
      </div>

      {!sent && (
        <>
          <OAuthButtons />

          <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
            <div className="h-px flex-1 bg-line" />
            <span>or use email</span>
            <div className="h-px flex-1 bg-line" />
          </div>

          {notice && (
            <p role="status" className="text-sm">
              {notice}
            </p>
          )}
        </>
      )}
      <form onSubmit={submit} className="space-y-3.5">
        {sent ? (
          <div className="space-y-2">
            <Label htmlFor="code">Verification code</Label>
            <Input
              id="code"
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={code}
              disabled={pending}
              className="h-12 text-center text-xl tracking-[0.4em]"
              onChange={(event) => setCode(event.target.value.replace(/[^0-9]/g, ""))}
            />
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="signin-email" className="text-xs font-medium text-foreground/80">
              Email
            </Label>
            <Input
              id="signin-email"
              name="email"
              disabled={pending}
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
              placeholder="name@example.com"
              className="h-10 text-xs"
            />
          </div>
        )}
        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-400"
          >
            {error}
          </p>
        ) : null}

        <Button
          type="submit"
          disabled={pending || (!sent && wait > 0)}
          className="h-11 w-full text-xs font-bold shadow-lg shadow-live/20"
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : null}
          {pending ? "Please wait…" : sent ? "Verify and continue" : "Send email code"}
        </Button>
        {sent && (
          <div className="flex justify-between text-xs">
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setSent(false);
                setCode("");
                setWait(0);
                setError(null);
              }}
            >
              Change email
            </button>
            <button
              type="button"
              className="text-live disabled:text-muted-foreground"
              disabled={pending || wait > 0}
              onClick={sendCode}
            >
              {wait ? "Resend in " + wait + "s" : "Resend code"}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
