"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, Plus } from "lucide-react";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, isDemoMode } from "@/lib/api";
import { computeLocalRecommendations } from "@/lib/team-recommendations";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  useFavorites,
  useLeagueCatalog,
  useMe,
  useSearch,
  useTeam,
  useTeamRecommendations,
  useToggleLeague,
} from "./queries";
import {
  competitions,
  INITIAL_LEAGUES_COUNT,
  resolveLeagueFlag,
  resolveLeagueName,
  toggleItem,
  TOP_12_LEAGUES,
  usePreferences,
} from "./preferences";
import { TeamLogo } from "./bits";

function TeamLink({ id }: { id: string }) {
  const { data } = useTeam(id);
  return (
    <Link
      href={"/teams/" + encodeURIComponent(id)}
      className="flex min-w-0 items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-elevated"
    >
      <TeamLogo team={data?.team} size={22} />
      <span className="truncate">{data?.team.name || id}</span>
    </Link>
  );
}

export function FollowTeams({ label = "Follow team" }: { label?: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const user = useMe();
  const favorites = useFavorites();
  const { leagues } = usePreferences();
  const search = useSearch(open && text.trim().length >= 2 ? text : "", 12);
  const teams = search.data?.filter((r) => r.type === "team") ?? [];
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (ids: string[]) =>
      api<{ team_ids: string[] }>("/api/v1/me/favorites", { method: "PUT", body: { team_ids: ids } }),
    onSuccess: (value) => {
      client.setQueryData(["favorites"], value.team_ids ?? []);
      void client.invalidateQueries({ queryKey: ["daily-brief"] });
    },
    onError: () => toast.error("Could not save your teams. Try again."),
  });
  const ids = favorites.data ?? [];
  const remoteRecs = useTeamRecommendations(ids, leagues, open && Boolean(user.data));
  const suggestions = useMemo(() => {
    const local = isDemoMode ? computeLocalRecommendations(ids, leagues, undefined, 5) : [];
    const merged = remoteRecs.data?.length ? remoteRecs.data : local;
    return merged.filter((r) => !ids.includes(r.team_id)).slice(0, 5);
  }, [ids, leagues, remoteRecs.data]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium text-live hover:bg-live/10"
      >
        <Plus size={16} />
        {label}
      </button>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <DialogTitle>My teams</DialogTitle>
        <DialogDescription>
          Follow a club to prioritise its fixtures and personalise your daily brief.
        </DialogDescription>
        {!user.data ? (
          <Link href="/signin" className="font-semibold text-live">
            Sign in to follow teams →
          </Link>
        ) : favorites.isError ? (
          <button onClick={() => favorites.refetch()}>Unable to load teams. Retry</button>
        ) : (
          <div className="space-y-4">
            <input
              aria-label="Find a team"
              className="w-full rounded-xl border bg-background p-3 text-sm"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Find a team…"
            />
            {text.trim().length >= 2 &&
              (search.isError ? (
                <p className="text-xs text-muted-foreground">Search unavailable</p>
              ) : search.isPending ? (
                <p className="text-xs text-muted-foreground">Searching…</p>
              ) : !teams.length ? (
                <p className="text-xs text-muted-foreground">No teams found</p>
              ) : (
                <div className="space-y-1">
                  {teams.map((t) => (
                    <button
                      key={t.id}
                      disabled={!favorites.isSuccess || save.isPending}
                      className="flex w-full items-center justify-between rounded-lg p-2 text-left text-sm hover:bg-muted"
                      aria-pressed={ids.includes(t.id)}
                      onClick={() => save.mutate(toggleItem(ids, t.id))}
                    >
                      <span>{t.label}</span>
                      {ids.includes(t.id) ? (
                        <Check size={18} className="text-live" />
                      ) : (
                        <Plus size={18} />
                      )}
                    </button>
                  ))}
                </div>
              ))}
            {!text && ids.length > 0 && (
              <div className="space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Following
                </p>
                {ids.map((id) => (
                  <div className="flex items-center justify-between" key={id}>
                    <TeamLink id={id} />
                    <button
                      disabled={save.isPending}
                      onClick={() => save.mutate(toggleItem(ids, id))}
                      className="text-xs text-muted-foreground hover:text-foreground"
                    >
                      Unfollow
                    </button>
                  </div>
                ))}
              </div>
            )}
            {!text && suggestions.length > 0 && (
              <div className="space-y-2 border-t pt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Suggested rivals &amp; clubs
                </p>
                <div className="space-y-1.5">
                  {suggestions.map((rec) => (
                    <button
                      key={rec.team_id}
                      type="button"
                      disabled={!favorites.isSuccess || save.isPending}
                      onClick={() => save.mutate(toggleItem(ids, rec.team_id))}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-border/70 bg-elevated/40 px-3 py-2 text-left transition-colors hover:border-live/40 hover:bg-elevated"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {rec.logo_url ? (
                          <img src={rec.logo_url} alt="" className="size-6 shrink-0 object-contain" />
                        ) : (
                          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-card text-[10px] font-bold">
                            {rec.short_name}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{rec.name}</p>
                          <p className="truncate text-[11px] text-live/90">{rec.reason}</p>
                        </div>
                      </div>
                      <Plus size={16} className="shrink-0 text-muted-foreground" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function FollowLeagues({ label = "Follow league" }: { label?: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [showAll, setShowAll] = useState(false);
  const { leagues } = usePreferences();
  const toggleLeague = useToggleLeague();
  const catalog = useLeagueCatalog();

  const items = useMemo(() => {
    const q = text.trim().toLowerCase();
    if (q) {
      const merged = new Map<string, { id: string; label: string; flag: string }>();
      for (const c of competitions) {
        merged.set(c.id, { id: c.id, label: c.label, flag: c.flag });
      }
      for (const item of catalog.data ?? []) {
        if (!merged.has(item.id)) {
          merged.set(item.id, {
            id: item.id,
            label: resolveLeagueName(item.id, catalog.data, item.name),
            flag: resolveLeagueFlag(item.id, catalog.data, item.flag),
          });
        }
      }
      return Array.from(merged.values()).filter((l) => l.label.toLowerCase().includes(q));
    }
    return showAll ? competitions : TOP_12_LEAGUES;
  }, [text, showAll, catalog.data]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium text-live hover:bg-live/10"
      >
        <Plus size={16} />
        {label}
      </button>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <DialogTitle>Follow leagues</DialogTitle>
        <DialogDescription>
          Pick competitions to pin to your sidebar and personalise your matchday feed.
        </DialogDescription>
        <div className="space-y-3">
          <input
            aria-label="Find a league"
            className="w-full rounded-xl border bg-background p-3 text-sm"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Find a league…"
          />
          {items.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">No leagues found</p>
          ) : (
            <div className="space-y-1">
              {items.map((l) => {
                const active = leagues.includes(l.id);
                return (
                  <button
                    key={l.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleLeague(l.id, l.label)}
                    className={cn(
                      "flex w-full items-center justify-between rounded-lg p-2 text-left text-sm transition-colors hover:bg-muted",
                      active && "bg-live/10 font-medium",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span>{l.flag}</span>
                      <span className="truncate">{l.label}</span>
                    </span>
                    {active ? <Check size={16} className="shrink-0 text-live" /> : <Plus size={16} className="shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
          {!text.trim() && competitions.length > INITIAL_LEAGUES_COUNT && (
            <button
              type="button"
              aria-expanded={showAll}
              onClick={() => setShowAll((v) => !v)}
              className="w-full rounded-xl border border-dashed border-border py-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {showAll ? "Show fewer" : `Show ${competitions.length - INITIAL_LEAGUES_COUNT} more`}
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function PersonalNav() {
  const favorites = useFavorites();
  const { leagues } = usePreferences();
  const toggleLeague = useToggleLeague();

  const catalog = useLeagueCatalog();
  const followedLeagues = leagues.map((id) => ({
    id,
    label: resolveLeagueName(id, catalog.data),
    flag: resolveLeagueFlag(id, catalog.data),
  }));

  return (
    <div className="space-y-6 border-t pt-5">
      <section>
        <h3 className="eyebrow mb-2 px-2">My teams</h3>
        {favorites.data?.map((id) => (
          <TeamLink key={id} id={id} />
        ))}
        <FollowTeams />
      </section>
      <section className="space-y-2">
        <h3 className="eyebrow px-2">Following leagues</h3>
        {followedLeagues.length === 0 ? (
          <p className="px-2 text-xs text-muted-foreground">No leagues followed yet.</p>
        ) : (
          followedLeagues.map((l) => (
            <div key={l.id} className="group flex items-center rounded-lg hover:bg-elevated">
              <Link
                className="flex min-w-0 flex-1 items-center gap-2 py-2 pl-2 text-sm"
                href={"/leagues/" + l.id}
              >
                <span>{l.flag}</span>
                <span className="truncate">{l.label}</span>
              </Link>
              <button
                type="button"
                title={"Unfollow " + l.label}
                aria-label={"Unfollow " + l.label}
                aria-pressed={true}
                className="mr-1 rounded-md p-1.5 text-live hover:bg-live/15"
                onClick={() => toggleLeague(l.id, l.label)}
              >
                <Check size={14} />
              </button>
            </div>
          ))
        )}
        <FollowLeagues />
      </section>
    </div>
  );
}
