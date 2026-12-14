"use client";

import { useMutation, useQuery, useQueryClient, useQueries } from "@tanstack/react-query";
import { api, isDemoMode } from "@/lib/api";
import type {
  AISummary,
  DailyBrief,
  LeadersResponse,
  LeagueRef,
  Match,
  MatchDetail,
  PlayerDetail,
  SearchResult,
  StandingRow,
  TeamDetail,
  User,
  WAAlertRule,
} from "@/lib/types";
import { toast } from "sonner";
import type { TeamRecommendation } from "@/lib/team-recommendations";
import { useUI } from "@/stores/ui";
import { competitions, toggleItem, usePreferences } from "./preferences";
import { mergeMatchDetailRevision, mergeMatchListRevision } from "./revision";

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => api<{ user: User }>("/api/v1/auth/me").then((r) => r.user),
    retry: false,
  });
}

export function useMatches(date?: string, status?: string) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const params = new URLSearchParams({ tz: timeZone });
  if (date) params.set("date", date);
  if (status) params.set("status", status);
  const qs = params.toString();
  return useQuery({
    queryKey: ["matches", date ?? "", status ?? "", timeZone],
    enabled: Boolean(date || status),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    structuralSharing: (oldData, newData) =>
      mergeMatchListRevision(oldData as Match[] | undefined, newData as Match[]),
    queryFn: () => api<{ matches: Match[] }>(`/api/v1/matches${qs ? `?${qs}` : ""}`).then((r) => r.matches),
  });
}

export function useMatch(id: string) {
  return useQuery({
    queryKey: ["match", id],
    queryFn: () => api<MatchDetail>(`/api/v1/matches/${encodeURIComponent(id)}`),
    enabled: Boolean(id),
    structuralSharing: (oldData, newData) =>
      mergeMatchDetailRevision(oldData as MatchDetail | undefined, newData as MatchDetail),
    refetchInterval: (query) => (query.state.data?.match.status === "FINISHED" ? false : 30_000),
  });
}

export function usePinResults(ids: string[]) {
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: ["match", id],
      queryFn: () => api<MatchDetail>(`/api/v1/matches/${encodeURIComponent(id)}`),
      structuralSharing: (oldData: unknown, newData: unknown) =>
        mergeMatchDetailRevision(oldData as MatchDetail | undefined, newData as MatchDetail),
      staleTime: 30_000,
      refetchInterval: 60_000,
    })),
  });
  return results;
}

export function usePinnedMatches(ids: string[]) {
  return usePinResults(ids)
    .map((r) => r.data?.match)
    .filter((m): m is Match => Boolean(m));
}

export function useServerPins() {
  return useQuery({
    queryKey: ["pins"],
    queryFn: () => api<{ match_ids: string[] }>("/api/v1/me/pins").then((r) => r.match_ids),
    retry: false,
  });
}

export function useFavorites() {
  return useQuery({
    queryKey: ["favorites"],
    queryFn: () => api<{ team_ids: string[] }>("/api/v1/me/favorites").then((r) => r.team_ids),
    retry: false,
  });
}

export function useFollowedLeagues() {
  return useQuery({
    queryKey: ["followed-leagues"],
    queryFn: () => api<{ league_ids: string[] }>("/api/v1/me/leagues").then((r) => r.league_ids),
    retry: false,
  });
}

export function useToggleLeague() {
  const { leagues, change } = usePreferences();
  const queryClient = useQueryClient();

  const save = (next: string[]) => {
    change({ leagues: next });
    queryClient.setQueryData(["followed-leagues"], next);
    api<{ league_ids: string[] }>("/api/v1/me/leagues", {
      method: "PUT",
      body: { league_ids: next },
    }).catch(() => {
      // Local preference still works for signed-out guests; server sync is best effort.
    });
  };

  return (leagueId: string, label?: string) => {
    const prev = leagues;
    const wasFollowing = prev.includes(leagueId);
    const next = toggleItem(prev, leagueId);
    const name = label ?? competitions.find((c) => c.id === leagueId)?.label ?? leagueId;
    save(next);
    if (wasFollowing) {
      toast(`Unfollowed ${name}`, {
        action: {
          label: "Undo",
          onClick: () => save(prev),
        },
      });
    } else {
      toast.success(`Following ${name}`);
    }
  };
}

export function useTeamRecommendations(teamIds: string[], leagueIds: string[], enabled = true) {
  const teamKey = [...teamIds].sort().join(",");
  const leagueKey = [...leagueIds].sort().join(",");
  return useQuery({
    queryKey: ["team-recommendations", teamKey, leagueKey],
    enabled: enabled && (teamIds.length > 0 || leagueIds.length > 0),
    staleTime: 60_000,
    retry: false,
    queryFn: () => {
      const params = new URLSearchParams({ limit: "6" });
      if (teamKey) params.set("team_ids", teamKey);
      if (leagueKey) params.set("league_ids", leagueKey);
      return api<{ recommendations: TeamRecommendation[] }>(
        `/api/v1/teams/recommendations?${params.toString()}`,
      ).then((r) => r.recommendations ?? []);
    },
  });
}

export function usePinToggle() {
  const pinned = useUI((s) => s.pinned);
  const togglePin = useUI((s) => s.togglePin);
  const queryClient = useQueryClient();
  return (matchId: string) => {
    const isPinned = pinned.includes(matchId);
    togglePin(matchId);
    api(`/api/v1/me/pins/${encodeURIComponent(matchId)}`, {
      method: isPinned ? "DELETE" : "POST",
    })
      .then(() => queryClient.invalidateQueries({ queryKey: ["pins"] }))
      .catch(() => {
        // Local pin still works for signed-out users; server sync is best effort.
      });
  };
}

export function useStandings(leagueId: string) {
  return useQuery({
    queryKey: ["standings", leagueId],
    queryFn: () =>
      api<{ league?: { id: string; name: string }; season?: string; rows: StandingRow[] }>(
        `/api/v1/leagues/${encodeURIComponent(leagueId)}/standings`,
      ),
    enabled: Boolean(leagueId),
  });
}

export function useLeaders(leagueId: string) {
  return useQuery({
    queryKey: ["leaders", leagueId],
    queryFn: () => api<LeadersResponse>(`/api/v1/leagues/${encodeURIComponent(leagueId)}/leaders`),
    enabled: Boolean(leagueId),
  });
}

export function useLeagueCatalog() {
  return useQuery({
    queryKey: ["league-catalog"],
    enabled: !isDemoMode,
    staleTime: 60 * 60_000,
    queryFn: () => api<{ leagues: LeagueRef[] }>("/api/v1/leagues").then((r) => r.leagues),
  });
}

interface SquadPlayer {
  id: string;
  name: string;
  position: string;
  jersey_number: number;
}

export function useSquad(id: string) {
  return useQuery({
    queryKey: ["squad", id],
    enabled: Boolean(id),
    staleTime: 15 * 60_000,
    retry: false,
    queryFn: () => api<{ players: SquadPlayer[] }>(
      `/api/v1/teams/${encodeURIComponent(id)}/players`,
    ).then((r) => r.players),
  });
}

export function useTeam(id: string) {
  return useQuery({
    queryKey: ["team", id],
    queryFn: () => api<TeamDetail>(`/api/v1/teams/${encodeURIComponent(id)}`),
    enabled: Boolean(id),
  });
}

export function usePlayer(id: string) {
  return useQuery({
    queryKey: ["player", id],
    queryFn: () => api<PlayerDetail>(`/api/v1/players/${encodeURIComponent(id)}`),
    enabled: Boolean(id),
  });
}

export function useSearch(query: string, limit = 8) {
  const q = query.trim();
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return useQuery({
    queryKey: ["search", q, limit, timeZone],
    queryFn: () =>
      api<{ results: SearchResult[] }>(
        `/api/v1/search?q=${encodeURIComponent(q)}&limit=${limit}&tz=${encodeURIComponent(timeZone)}`,
      ).then((r) => r.results),
    enabled: q.length > 0,
    staleTime: 30_000,
  });
}

export function useDailyBrief(enabled: boolean) {
  return useQuery({
    queryKey: ["daily-brief"],
    queryFn: () => api<DailyBrief>("/api/v1/ai/daily-brief"),
    enabled,
    retry: false,
    staleTime: 10 * 60_000,
  });
}

export function useAISummary(matchId: string, kind: "preview" | "catchup" | "recap", enabled: boolean) {
  return useQuery({
    queryKey: ["ai", kind, matchId],
    queryFn: () => api<AISummary>(`/api/v1/ai/matches/${encodeURIComponent(matchId)}/${kind}`),
    enabled: enabled && Boolean(matchId),
    retry: false,
    staleTime: kind === "catchup" ? 30_000 : 10 * 60_000,
  });
}

export function useWAAlerts(enabled: boolean) {
  return useQuery({
    queryKey: ["wa-alerts"],
    queryFn: () => api<{ rules: WAAlertRule[] }>("/api/v1/vip/wa-alerts").then((r) => r.rules),
    enabled,
    retry: false,
  });
}

export function useWAAlertMutations() {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["wa-alerts"] });
  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<WAAlertRule>("/api/v1/vip/wa-alerts", { method: "POST", body }),
    onSuccess: invalidate,
  });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api<WAAlertRule>(`/api/v1/vip/wa-alerts/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body,
      }),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/api/v1/vip/wa-alerts/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: invalidate,
  });
  return { create, update, remove };
}
