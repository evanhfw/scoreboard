"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarDays,
  EyeOff,
  LayoutGrid,
  Loader2,
  LogIn,
  Send,
  Sparkles,
  Square,
  Trash2,
  Users,
  Trophy,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ApiError, postSSE } from "@/lib/api";
import type { SearchResult } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useUI } from "@/stores/ui";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSearch } from "./queries";

type Message = { role: "user" | "ai"; text: string };

function resultIcon(type: SearchResult["type"]) {
  if (type === "team") return <Users className="size-3.5 text-live" />;
  if (type === "player") return <Trophy className="size-3.5 text-amber-400" />;
  return <CalendarDays className="size-3.5 text-sky-400" />;
}

export function CommandBar() {
  const router = useRouter();
  const open = useUI((s) => s.commandOpen);
  const mode = useUI((s) => s.commandMode);
  const seed = useUI((s) => s.commandSeed);
  const closeCommand = useUI((s) => s.closeCommand);
  const setMode = useUI((s) => s.setCommandMode);
  const spoilerFree = useUI((s) => s.spoilerFree);
  const toggleSpoiler = useUI((s) => s.toggleSpoiler);

  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [unauthorized, setUnauthorized] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const submittedSeed = useRef("");

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  const search = useSearch(debounced);

  const appendToken = (token: string) => {
    setMessages((prev) => {
      const next = [...prev];
      const last = next[next.length - 1];
      if (last?.role === "ai") next[next.length - 1] = { ...last, text: last.text + token };
      return next;
    });
  };

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  }, []);

  const submit = useCallback(
    async (raw: string) => {
      const q = raw.trim();
      if (!q || abortRef.current) return;
      setUnauthorized(false);
      setMode("ai");
      setMessages((prev) => [
        ...prev,
        { role: "user", text: q },
        { role: "ai", text: "" },
      ]);
      setStreaming(true);
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        await postSSE(
          "/api/v1/ai/copilot/stream",
          { query: q },
          (event, data) => {
            if (event === "token") {
              if (typeof data === "string") appendToken(data);
              else if (data && typeof data === "object" && "token" in data) {
                const token = data.token;
                if (typeof token === "string") appendToken(token);
              }
            } else if (event === "error") {
              const message =
                data && typeof data === "object" && "message" in data
                  ? String(data.message)
                  : "AI gagal menjawab.";
              appendToken(`\n\n${message}`);
            }
          },
          controller.signal,
        );
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          setUnauthorized(true);
        } else if (err instanceof ApiError && err.status === 429) {
          appendToken("Batas permintaan AI tercapai. Coba lagi beberapa saat.");
        } else {
          appendToken(
            err instanceof Error ? `Terjadi kesalahan: ${err.message}` : "AI tidak dapat dihubungi.",
          );
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setStreaming(false);
        }
      }
    },
    [setMode],
  );

  useEffect(() => {
    if (!open) {
      stop();
      submittedSeed.current = "";
      return;
    }
    if (!seed) return;
    setQuery(seed);
    if (mode === "ai" && submittedSeed.current !== seed) {
      submittedSeed.current = seed;
      void submit(seed);
    }
  }, [open, seed, mode, submit, stop]);

  useEffect(() => {
    scrollerRef.current?.scrollTo({ top: scrollerRef.current.scrollHeight });
  }, [messages, streaming]);

  const clear = () => {
    stop();
    setMessages([]);
    setUnauthorized(false);
  };

  const pick = (href: string) => {
    closeCommand();
    router.push(href);
  };

  const groups = (search.data ?? []).reduce<Record<string, SearchResult[]>>((acc, item) => {
    (acc[item.type] ??= []).push(item);
    return acc;
  }, {});

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          closeCommand();
          setQuery("");
          setDebounced("");
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="top-4 flex max-h-[84vh] translate-y-0 flex-col gap-0 overflow-hidden rounded-2xl border-ai/35 bg-card p-0 sm:top-16 sm:max-w-xl"
      >
        <DialogTitle className="sr-only">Pencarian & AI Copilot</DialogTitle>
        <DialogDescription className="sr-only">
          Cari tim, pemain, atau laga, atau tanyakan langsung ke AI Copilot.
        </DialogDescription>

        <Command shouldFilter={false} className="rounded-none! bg-transparent p-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit(query);
            }}
            className="flex items-center gap-2.5 border-b border-border bg-background/80 px-3 py-2.5"
          >
            <CommandInput
              autoFocus
              value={query}
              onValueChange={setQuery}
              placeholder={
                mode === "search"
                  ? "Cari tim, pemain, laga — atau ketik pertanyaan untuk AI..."
                  : "Tanya apa saja soal sepak bola..."
              }
              className="h-8 w-full text-xs sm:text-sm"
            />
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMode("search")}
                className={cn(
                  "rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors",
                  mode === "search"
                    ? "border-border bg-elevated text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                Search
              </button>
              <button
                type="button"
                onClick={() => setMode("ai")}
                className={cn(
                  "flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors",
                  mode === "ai"
                    ? "border-ai/50 bg-ai/20 text-violet-200"
                    : "border-transparent text-violet-300 hover:bg-ai/15",
                )}
              >
                <Sparkles className="size-3" /> AI
              </button>
              <button
                type="button"
                onClick={closeCommand}
                className="rounded-lg p-1 text-muted-foreground transition-colors hover:bg-elevated hover:text-foreground"
                aria-label="Tutup Command Bar"
              >
                <X className="size-4" />
              </button>
            </div>
          </form>

          {mode === "search" ? (
            <CommandList className="max-h-[52vh] p-2">
              {!debounced ? (
                <>
                  <CommandGroup heading="Quick Actions">
                    <CommandItem onSelect={() => toggleSpoiler()} value="toggle-spoiler">
                      <EyeOff className="size-3.5 text-amber-400" /> Toggle Spoiler-Free Mode
                      <span className="ml-auto rounded border border-border bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        {spoilerFree ? "ON" : "OFF"}
                      </span>
                    </CommandItem>
                    <CommandItem onSelect={() => pick("/matches")} value="go-matches">
                      <CalendarDays className="size-3.5 text-live" /> Buka jadwal hari ini
                      <ArrowRight className="ml-auto size-3.5 text-muted-foreground" />
                    </CommandItem>
                    <CommandItem onSelect={() => pick("/live-wall")} value="go-live-wall">
                      <LayoutGrid className="size-3.5 text-live" /> Buka Live Wall
                      <ArrowRight className="ml-auto size-3.5 text-muted-foreground" />
                    </CommandItem>
                    <CommandItem
                      onSelect={() => {
                        setMode("ai");
                        setQuery("Jadwal Big Match malam ini WIB?");
                      }}
                      value="ask-ai-big-match"
                    >
                      <Sparkles className="size-3.5 text-ai" /> Tanya AI: Big Match malam ini
                      <span className="ml-auto text-[10px] text-violet-300">AI</span>
                    </CommandItem>
                  </CommandGroup>
                  <CommandSeparator />
                  <div className="px-2 py-3 text-[11px] text-muted-foreground">
                    Tip: tekan <kbd className="rounded border border-border px-1">⌘K</kbd> kapan saja,
                    dan <kbd className="rounded border border-border px-1">S</kbd> untuk Spoiler-Free.
                  </div>
                </>
              ) : search.isPending ? (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> Mencari...
                </div>
              ) : search.isError ? (
                <CommandEmpty className="py-8 text-xs text-muted-foreground">
                  Pencarian tidak tersedia. Coba lagi.
                </CommandEmpty>
              ) : (
                <>
                  {(["team", "player", "match"] as const).map((type) =>
                    groups[type]?.length ? (
                      <CommandGroup
                        key={type}
                        heading={type === "team" ? "Teams" : type === "player" ? "Players" : "Matches"}
                      >
                        {groups[type].map((r) => (
                          <CommandItem
                            key={`${r.type}-${r.id}`}
                            value={`${r.type}-${r.id}-${r.label}`}
                            onSelect={() => pick(r.href)}
                          >
                            {resultIcon(r.type)}
                            <span className="truncate">{r.label}</span>
                            <span className="ml-auto truncate pl-3 text-[10px] text-muted-foreground">
                              {r.sublabel}
                            </span>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    ) : null,
                  )}
                  {!search.data?.length && (
                    <CommandEmpty className="py-8 text-xs text-muted-foreground">
                      Tidak ada hasil untuk “{debounced}”.
                    </CommandEmpty>
                  )}
                  <CommandSeparator />
                  <CommandItem
                    value={`ask-ai-${debounced}`}
                    onSelect={() => void submit(debounced)}
                    className="mt-1 border border-ai/30 bg-ai/10 text-violet-200 data-selected:bg-ai/20"
                  >
                    <Sparkles className="size-3.5 text-ai" />
                    <span className="truncate">Tanya AI Copilot: “{debounced}”</span>
                    <span className="ml-auto text-[10px] text-violet-300">Enter ↵</span>
                  </CommandItem>
                </>
              )}
            </CommandList>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex items-center justify-between border-b border-border/70 bg-background/40 px-4 py-2 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="size-3.5 text-ai" /> AI Copilot (sesi sementara, tidak disimpan di DB)
                </span>
                <button
                  type="button"
                  onClick={clear}
                  className="flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground"
                >
                  <Trash2 className="size-3" /> Clear
                </button>
              </div>

              <div
                ref={scrollerRef}
                className="min-h-[220px] flex-1 space-y-3.5 overflow-y-auto p-4"
              >
                {messages.length === 0 && (
                  <div className="space-y-3 py-6 text-center">
                    <Sparkles className="mx-auto size-7 text-ai" />
                    <div className="text-sm font-semibold">Tanya apa saja soal matchday</div>
                    <p className="mx-auto max-w-xs text-[11px] leading-relaxed text-muted-foreground">
                      Contoh: jadwal big match, performa tim, atau bandingkan dua pemain. Jawaban
                      berbasis data Postgres, bukan tebakan.
                    </p>
                    <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                      {["Big Match malam ini", "Klasemen Liga Super", "Performa Arsenal"].map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => void submit(p)}
                          className="rounded-full border border-border bg-elevated px-2.5 py-1 text-[11px] text-foreground/90 transition-colors hover:border-ai/40 hover:bg-ai/10"
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {messages.map((m, i) =>
                  m.role === "user" ? (
                    <div key={i} className="flex justify-end">
                      <div className="max-w-[82%] rounded-2xl rounded-tr-sm bg-ai px-3.5 py-2.5 text-xs leading-relaxed text-white">
                        {m.text}
                      </div>
                    </div>
                  ) : (
                    <div key={i} className="flex justify-start">
                      <div className="max-w-[92%] whitespace-pre-wrap rounded-2xl rounded-tl-sm border border-border bg-elevated px-3.5 py-2.5 text-xs leading-relaxed text-foreground/90">
                        {m.text || (
                          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                            <Loader2 className="size-3 animate-spin" /> Menyusun jawaban...
                          </span>
                        )}
                        {streaming && i === messages.length - 1 && m.text && (
                          <span className="ml-0.5 inline-block h-3 w-1 animate-pulse bg-ai align-middle" />
                        )}
                      </div>
                    </div>
                  ),
                )}
                {unauthorized && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                    Masuk dulu untuk memakai AI Copilot.{" "}
                    <a href="/signin" className="inline-flex items-center gap-1 font-semibold underline">
                      <LogIn className="size-3" /> Masuk
                    </a>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-border bg-background/60 px-4 py-2.5">
                <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {["Big Match malam ini", "Persija vs Bali", "Klasemen"].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => void submit(p)}
                      className="shrink-0 rounded-full border border-border bg-elevated px-2.5 py-1 text-[11px] text-foreground/90 transition-colors hover:border-ai/40 hover:bg-ai/10"
                    >
                      {p}
                    </button>
                  ))}
                </div>
                {streaming ? (
                  <button
                    type="button"
                    onClick={stop}
                    className="flex shrink-0 items-center gap-1 rounded-xl bg-elevated px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
                  >
                    <Square className="size-3" /> Stop
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!query.trim()}
                    onClick={() => void submit(query)}
                    className="flex shrink-0 items-center gap-1 rounded-xl bg-ai px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-ai/85 disabled:opacity-50"
                  >
                    <Send className="size-3" /> Kirim
                  </button>
                )}
              </div>
            </div>
          )}
        </Command>
      </DialogContent>
    </Dialog>
  );
}
