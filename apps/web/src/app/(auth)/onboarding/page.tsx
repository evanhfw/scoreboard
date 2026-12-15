"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Loader2, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { api, isDemoMode } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { competitions, toggleItem, usePreferences } from "@/components/dashboard/preferences";
import { useFavorites, useMe, useSearch, useTeamRecommendations } from "@/components/dashboard/queries";
import {
  computeLocalRecommendations,
  POPULAR_TEAMS,
  type OnboardingTeam,
} from "@/lib/team-recommendations";

export default function OnboardingPage() {
  const router = useRouter();
  const client = useQueryClient();
  const me = useMe();
  const favorites = useFavorites();
  const { leagues: savedLeagues, change } = usePreferences();

  useEffect(() => {
    if (!isDemoMode && !me.isPending && !me.data) {
      router.replace("/signin");
    }
  }, [me.isPending, me.data, router]);
  const [step, setStep] = useState<1 | 2>(1);
  const [selectedLeagues, setSelectedLeagues] = useState<string[]>(
    savedLeagues.length > 0 ? savedLeagues : ["eng.1", "uefa.champions", "esp.1"],
  );
  const [selectedTeams, setSelectedTeams] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);

  const search = useSearch(step === 2 && query.trim().length >= 2 ? query : "", 10);
  const remoteRecs = useTeamRecommendations(selectedTeams, selectedLeagues, step === 2);

  const initialTeams = useTeamRecommendations([], selectedLeagues, step === 2 && !isDemoMode);
  const visiblePopularTeams = useMemo(() => {
    if (!isDemoMode) {
      return (initialTeams.data ?? []).map((team) => ({ ...team, id: team.team_id }));
    }
    if (selectedLeagues.length === 0) return POPULAR_TEAMS;
    const inChosen = POPULAR_TEAMS.filter((t) => selectedLeagues.includes(t.league_id));
    return inChosen.length > 0 ? inChosen : POPULAR_TEAMS;
  }, [selectedLeagues, initialTeams.data]);

  const recommendations = useMemo(() => {
    if (selectedTeams.length === 0) return [];
    const local = isDemoMode ? computeLocalRecommendations(selectedTeams, selectedLeagues, POPULAR_TEAMS, 6) : [];
    const source = remoteRecs.data?.length ? remoteRecs.data : local;
    return source.filter((r) => !selectedTeams.includes(r.team_id)).slice(0, 6);
  }, [selectedTeams, selectedLeagues, remoteRecs.data]);

  const searchTeams: OnboardingTeam[] = useMemo(() => {
    return (search.data ?? [])
      .filter((r) => r.type === "team")
      .map((r) => {
        const known = POPULAR_TEAMS.find((t) => t.id === r.id);
        return {
          id: r.id,
          name: r.label,
          short_name: known?.short_name ?? r.label.slice(0, 3).toUpperCase(),
          league_id: known?.league_id ?? "",
          logo_url: known?.logo_url,
        };
      });
  }, [search.data]);

  const toggleLeague = (id: string) => {
    setSelectedLeagues((prev) => toggleItem(prev, id));
  };

  const toggleTeam = (id: string) => {
    setSelectedTeams((prev) => toggleItem(prev, id));
  };

  async function finish(skipTeams = false) {
    if (saving) return;
    setSaving(true);
    const leaguesToSave = selectedLeagues.length > 0 ? selectedLeagues : competitions.map((c) => c.id);
    try {
      if (!skipTeams && selectedTeams.length > 0) {
        const existing = await favorites.refetch({ throwOnError: true });
        const teamIds = [...new Set([...(existing.data ?? []), ...selectedTeams])];
        const saved = await api<{ team_ids: string[] }>("/api/v1/me/favorites", {
          method: "PUT",
          body: { team_ids: teamIds },
        });
        client.setQueryData(["favorites"], saved.team_ids);
        if (teamIds.some((id) => !saved.team_ids.includes(id))) {
          toast.error("Some teams are unavailable. Check your selection and retry.");
          return;
        }
      }
      await api("/api/v1/me/leagues", { method: "PUT", body: { league_ids: leaguesToSave } });
      client.setQueryData(["followed-leagues"], leaguesToSave);
      change({ leagues: leaguesToSave });
      toast.success("Feed personalised");
      router.replace("/matches");
      router.refresh();
    } catch {
      toast.error("Could not save your preferences. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  if (!isDemoMode && (me.isPending || !me.data)) {
    return (
      <div className="flex items-center justify-center rounded-3xl border border-line bg-surface p-12 text-xs text-muted-foreground">
        <Loader2 className="mr-2 size-4 animate-spin" />
        {me.isPending ? "Checking your session…" : "Redirecting to sign in…"}
      </div>
    );
  }

  return (
    <div className="space-y-5 rounded-3xl border border-line bg-surface p-6">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {[1, 2].map((n) => (
            <span
              key={n}
              className={cn(
                "h-1.5 rounded-full transition-all",
                step === n ? "w-8 bg-live" : n < step ? "w-4 bg-live/50" : "w-4 bg-line",
              )}
            />
          ))}
        </div>
        <span className="text-[11px] font-medium text-muted-foreground">Step {step} of 2</span>
      </div>

      {step === 1 ? (
        <>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-white">
              Pick your competitions
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Choose the leagues you want at the top of your matchday feed. You can follow or unfollow anytime.
            </p>
          </div>

          <div className="space-y-2">
            {competitions.map((league) => {
              const active = selectedLeagues.includes(league.id);
              return (
                <button
                  key={league.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleLeague(league.id)}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 text-left transition-colors",
                    active
                      ? "border-live/45 bg-live/10 text-foreground"
                      : "border-line bg-background/40 text-muted-foreground hover:border-foreground/20 hover:text-foreground",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="text-lg leading-none">{league.flag}</span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">{league.label}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{league.broadcast}</p>
                    </div>
                  </div>
                  <span
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-full border transition-colors",
                      active
                        ? "border-live bg-live text-emerald-950"
                        : "border-line bg-transparent text-muted-foreground",
                    )}
                  >
                    {active ? <Check size={14} strokeWidth={3} /> : <Plus size={14} />}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() =>
                setSelectedLeagues(
                  selectedLeagues.length === competitions.length ? [] : competitions.map((c) => c.id),
                )
              }
              className="text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              {selectedLeagues.length === competitions.length ? "Clear all" : "Select all"}
            </button>
            <Button
              type="button"
              onClick={() => setStep(2)}
              className="h-10 gap-1.5 px-5 text-xs font-bold shadow-lg shadow-live/20"
            >
              Next: Pick teams
              <ArrowRight size={14} />
            </Button>
          </div>
        </>
      ) : (
        <>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-white">
              Follow your favourite clubs
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Pick a club and we&apos;ll automatically surface its biggest rivals and title contenders.
            </p>
          </div>

          <div className="relative">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search any club…"
              className="h-10 pl-8 text-xs"
            />
          </div>

          {query.trim().length >= 2 ? (
            <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
              {search.isPending ? (
                <p className="py-4 text-center text-xs text-muted-foreground">Searching clubs…</p>
              ) : searchTeams.length === 0 ? (
                <p className="py-4 text-center text-xs text-muted-foreground">No clubs found.</p>
              ) : (
                searchTeams.map((team) => {
                  const active = selectedTeams.includes(team.id);
                  return (
                    <button
                      key={team.id}
                      type="button"
                      onClick={() => toggleTeam(team.id)}
                      className={cn(
                        "flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors",
                        active
                          ? "border-live/45 bg-live/10 text-foreground"
                          : "border-line bg-background/40 hover:bg-elevated",
                      )}
                    >
                      <span>{team.name}</span>
                      {active ? <Check size={15} className="text-live" /> : <Plus size={15} />}
                    </button>
                  );
                })
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid max-h-48 grid-cols-2 gap-2 overflow-y-auto pr-1">
                {visiblePopularTeams.map((team) => {
                  const active = selectedTeams.includes(team.id);
                  return (
                    <button
                      key={team.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleTeam(team.id)}
                      className={cn(
                        "flex items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors",
                        active
                          ? "border-live/45 bg-live/12 text-foreground"
                          : "border-line bg-background/40 text-muted-foreground hover:border-foreground/20 hover:text-foreground",
                      )}
                    >
                      {team.logo_url ? (
                        <img src={team.logo_url} alt="" className="size-6 shrink-0 object-contain" />
                      ) : (
                        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-elevated text-[10px] font-bold">
                          {team.short_name}
                        </span>
                      )}
                      <span className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground">
                        {team.name}
                      </span>
                      {active && <Check size={14} className="shrink-0 text-live" />}
                    </button>
                  );
                })}
              </div>

              {recommendations.length > 0 && (
                <div className="space-y-2 rounded-2xl border border-live/25 bg-live/[0.04] p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-live">
                      Recommended rivals &amp; matches
                    </p>
                    <span className="text-[10px] text-muted-foreground">Based on your picks</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {recommendations.map((rec) => (
                      <button
                        key={rec.team_id}
                        type="button"
                        onClick={() => toggleTeam(rec.team_id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-background/80 px-2.5 py-1.5 text-left transition-colors hover:border-live/50 hover:bg-live/10"
                      >
                        {rec.logo_url ? (
                          <img src={rec.logo_url} alt="" className="size-4 shrink-0 object-contain" />
                        ) : (
                          <span className="text-[10px] font-bold text-muted-foreground">
                            {rec.short_name}
                          </span>
                        )}
                        <span className="text-xs font-semibold text-foreground">{rec.name}</span>
                        <span className="rounded-md bg-elevated px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          {rec.reason}
                        </span>
                        <Plus size={12} className="text-live" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft size={14} />
              Back
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void finish(true)}
                className="px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground"
              >
                Skip
              </button>
              <Button
                type="button"
                disabled={saving}
                onClick={() => void finish(false)}
                className="h-10 gap-1.5 px-5 text-xs font-bold shadow-lg shadow-live/20"
              >
                {saving && <Loader2 size={14} className="animate-spin" />}
                {selectedTeams.length > 0
                  ? `Finish (${selectedTeams.length} club${selectedTeams.length > 1 ? "s" : ""})`
                  : "Finish setup"}
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
