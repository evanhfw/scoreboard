"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Plus, Star } from "lucide-react";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useFavorites, useMe, useSearch, useTeam } from "./queries";
import { competitions, toggleItem, usePreferences } from "./preferences";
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
          <>
            <input
              aria-label="Find a team"
              className="w-full rounded-xl border bg-background p-3"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Find a team…"
            />
            {text.trim().length >= 2 &&
              (search.isError
                ? "Search unavailable"
                : search.isPending
                  ? "Searching…"
                  : !teams.length
                    ? "No teams found"
                    : teams.map((t) => (
                        <button
                          key={t.id}
                          disabled={!favorites.isSuccess || save.isPending}
                          className="flex justify-between rounded-lg p-2 hover:bg-muted"
                          aria-pressed={ids.includes(t.id)}
                          onClick={() => save.mutate(toggleItem(ids, t.id))}
                        >
                          {t.label}
                          {ids.includes(t.id) ? (
                            <Check size={18} className="text-live" />
                          ) : (
                            <Plus size={18} />
                          )}
                        </button>
                      )))}
            {!text &&
              ids.map((id) => (
                <div className="flex items-center justify-between" key={id}>
                  <TeamLink id={id} />
                  <button
                    disabled={save.isPending}
                    onClick={() => save.mutate(toggleItem(ids, id))}
                    className="text-xs text-muted-foreground"
                  >
                    Unfollow
                  </button>
                </div>
              ))}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function PersonalNav() {
  const favorites = useFavorites();
  const { leagues, change } = usePreferences();
  return (
    <div className="space-y-6 border-t pt-5">
      <section>
        <h3 className="eyebrow mb-2 px-2">My teams</h3>
        {favorites.data?.map((id) => (
          <TeamLink key={id} id={id} />
        ))}
        <FollowTeams />
      </section>
      <section>
        <h3 className="eyebrow mb-2 px-2">Competitions</h3>
        {[...competitions]
          .sort((a, b) => Number(leagues.includes(b.id)) - Number(leagues.includes(a.id)))
          .map((l) => (
            <div key={l.id} className="flex items-center rounded-lg hover:bg-elevated">
              <Link
                className="flex min-w-0 flex-1 items-center gap-2 py-2 pl-2 text-sm"
                href={"/leagues/" + l.id}
              >
                <span>{l.flag}</span>
                <span className="truncate">{l.label}</span>
              </Link>
              <button
                aria-label={"Favourite " + l.label}
                aria-pressed={leagues.includes(l.id)}
                className="p-2 text-muted-foreground aria-pressed:text-live"
                onClick={() => change({ leagues: toggleItem(leagues, l.id) })}
              >
                <Star size={14} fill={leagues.includes(l.id) ? "currentColor" : "none"} />
              </button>
            </div>
          ))}
      </section>
    </div>
  );
}
