"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type SubmitEvent } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { cn } from "cn";
import { ApiError, api } from "@/lib/api";
import type { SearchResult } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OAuthButtons } from "./oauth-buttons";
import { PasswordField } from "./password-field";

type TeamOption = { id: string; name: string };

const favoriteQueries = [
  "Barcelona",
  "Inter Milan",
  "Bayern Munich",
  "Arsenal",
  "Liverpool",
  "Manchester City",
  "Chelsea",
  "Real Madrid",
];

export function SignUpForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [teams, setTeams] = useState<TeamOption[]>([]);
  const [teamsLoading, setTeamsLoading] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let active = true;

    Promise.allSettled(
      favoriteQueries.map((query) =>
        api<{ results: SearchResult[] }>(`/api/v1/search?q=${encodeURIComponent(query)}&limit=3`),
      ),
    ).then((responses) => {
      if (!active) return;
      const found = new Map<string, TeamOption>();
      for (const response of responses) {
        if (response.status !== "fulfilled") continue;
        for (const result of response.value.results) {
          if (result.type === "team" && !found.has(result.id)) {
            found.set(result.id, { id: result.id, name: result.label });
          }
        }
      }
      setTeams([...found.values()].slice(0, 12));
      setTeamsLoading(false);
    });

    return () => {
      active = false;
    };
  }, []);

  const toggleTeam = (id: string) => {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError("Enter at least two characters for your name.");
      return;
    }
    if (!email.includes("@") || !email.includes(".")) {
      setError("Enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setError("Use at least 8 characters for your password.");
      return;
    }

    setPending(true);
    try {
      await api("/api/v1/auth/signup", {
        method: "POST",
        body: { name: name.trim(), email, password, favorite_team_ids: selected },
      });
      toast.success("Your account is ready!");
      router.push("/matches");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create your account. Please try again.");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="space-y-5 rounded-3xl border border-line bg-surface p-6">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-white">Join Scoreboard</h1>
        <p className="mt-1 text-xs text-muted-foreground">Create a free account to follow your teams.</p>
      </div>

      <OAuthButtons />

      <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
        <div className="h-px flex-1 bg-line" />
        <span>or use email</span>
        <div className="h-px flex-1 bg-line" />
      </div>

      <form onSubmit={submit} className="space-y-3.5" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="signup-name" className="text-xs font-medium text-foreground/80">
            Full name
          </Label>
          <Input
            id="signup-name"
            name="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
            required
            placeholder="Alex Smith"
            className="h-10 text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="signup-email" className="text-xs font-medium text-foreground/80">
            Email
          </Label>
          <Input
            id="signup-email"
            name="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
            placeholder="name@example.com"
            className="h-10 text-xs"
          />
        </div>

        <PasswordField
          id="signup-password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          hint={password.length > 0 && password.length < 8 ? "Use at least 8 characters." : undefined}
        />

        <div className="space-y-1.5">
          <Label className="text-xs font-medium text-foreground/80">Favourite teams (optional)</Label>
          {teamsLoading ? (
            <p className="text-[10px] text-muted-foreground">Loading teams…</p>
          ) : teams.length === 0 ? (
            <p className="text-[10px] text-muted-foreground">
              Teams are unavailable. You can choose favourites later.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {teams.map((team) => {
                const isSelected = selected.includes(team.id);
                return (
                  <button
                    key={team.id}
                    type="button"
                    onClick={() => toggleTeam(team.id)}
                    aria-pressed={isSelected}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition",
                      isSelected
                        ? "border-live/50 bg-live/20 text-live"
                        : "border-line bg-background text-muted-foreground hover:text-foreground/90",
                    )}
                  >
                    {isSelected ? "★ " : "+ "}
                    {team.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {error ? (
          <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
            {error}
          </p>
        ) : null}

        <Button type="submit" disabled={pending} className="h-11 w-full text-xs font-bold shadow-lg shadow-live/20">
          {pending ? <Loader2 className="size-4 animate-spin" /> : null}
          {pending ? "Please wait…" : "Create free account"}
        </Button>
      </form>

      <p className="text-center text-xs text-muted-foreground">
        Already have an account?{" "}
        <Link href="/signin" className="font-semibold text-live hover:underline">
          Sign In
        </Link>
      </p>
    </div>
  );
}
