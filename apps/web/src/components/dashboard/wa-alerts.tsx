"use client";

import { useState } from "react";
import { BellRing, Loader2, Phone, Plus, Send, Trash2, Zap } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError, isUnauthorized } from "@/lib/api";
import type { AlertTargetType, ConditionType, WAAlertRule } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useUI } from "@/stores/ui";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useMe, useWAAlertMutations, useWAAlerts } from "./queries";

const TARGETS: { value: AlertTargetType; label: string }[] = [
  { value: "BIG_MATCH", label: "Big Match" },
  { value: "FAV_TEAM", label: "Favourite team" },
  { value: "PINNED_MATCH", label: "Pinned Match" },
];

const CONDITIONS: { value: ConditionType; label: string }[] = [
  { value: "GOAL_OR_RED", label: "Goal or red card" },
  { value: "DRAW_MIN_75", label: "Level after 75 minutes" },
  { value: "KICKOFF_15M", label: "15 minutes before kick-off" },
];

function conditionLabel(value: ConditionType): string {
  return CONDITIONS.find((c) => c.value === value)?.label ?? value;
}

function targetLabel(value: AlertTargetType): string {
  return TARGETS.find((t) => t.value === value)?.label ?? value;
}

export function WAAlertsModal() {
  const open = useUI((s) => s.waOpen);
  const close = useUI((s) => s.closeWa);
  const { data: user } = useMe();
  const isVip = user?.role === "VIP";
  const { data: rules, isPending, isError, error } = useWAAlerts(open && isVip);
  const { create, update, remove } = useWAAlertMutations();

  const [phone, setPhone] = useState("");
  const [targetType, setTargetType] = useState<AlertTargetType>("BIG_MATCH");
  const [condition, setCondition] = useState<ConditionType>("GOAL_OR_RED");
  const [quietStart, setQuietStart] = useState("01:00");
  const [quietEnd, setQuietEnd] = useState("05:00");

  if (!isVip) return null;

  const addRule = () => {
    const normalized = phone.replace(/\s|-/g, "");
    if (!/^\+?[1-9]\d{7,14}$/.test(normalized)) {
      toast.error("Use international format, e.g. 6281234567890.");
      return;
    }
    create.mutate(
      {
        phone_e164: normalized,
        target_type: targetType,
        condition_type: condition,
        quiet_start: quietStart,
        quiet_end: quietEnd,
        is_enabled: true,
      },
      {
        onSuccess: () => {
          toast.success("Alert added");
          setPhone("");
        },
        onError: (err) => toast.error(err instanceof Error ? err.message : "Could not add alert"),
      },
    );
  };

  const toggleRule = (rule: WAAlertRule, enabled: boolean) => {
    update.mutate(
      {
        id: rule.id,
        body: {
          phone_e164: rule.phone_e164,
          target_type: rule.target_type,
          target_id: rule.target_id,
          condition_type: rule.condition_type,
          quiet_start: rule.quiet_start,
          quiet_end: rule.quiet_end,
          is_enabled: enabled,
        },
      },
      {
        onSuccess: () => toast.success(enabled ? "Alert enabled" : "Alert paused"),
        onError: (err) => toast.error(err instanceof Error ? err.message : "Could not update alert"),
      },
    );
  };

  const sendTest = (phoneNumber: string) => {
    api("/api/v1/vip/wa-alerts/test", { method: "POST", body: { phone_e164: phoneNumber } })
      .then(() => toast.success("Test message sent to WhatsApp"))
      .catch((err: unknown) =>
        toast.error(err instanceof Error ? err.message : "Could not send test message"),
      );
  };

  const authError = isError && (isUnauthorized(error) || (error instanceof ApiError && error.status === 403));

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent className="flex max-h-[88vh] flex-col gap-0 overflow-hidden rounded-2xl border-live/35 bg-card p-0 sm:max-w-lg">
        <DialogHeader className="flex-row items-center gap-2.5 border-b border-border bg-background/60 px-5 py-4">
          <div className="flex size-8 items-center justify-center rounded-lg border border-live/35 bg-live/15 text-live">
            <Zap className="size-4" />
          </div>
          <div className="min-w-0">
            <DialogTitle className="flex items-center gap-1.5 text-sm font-semibold">
              Smart WhatsApp Alerts
              <span className="rounded bg-live/20 px-1.5 py-0.5 text-[10px] text-emerald-300">VIP Only</span>
            </DialogTitle>
            <DialogDescription className="flex items-center gap-1.5 text-[11px] text-live/90">
              <span className="size-1.5 rounded-full bg-live" />
              WhatsApp match notifications
            </DialogDescription>
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {authError ? (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
              <div className="mb-1 font-semibold">VIP access required</div>
              <p className="leading-relaxed">
                Sign in with a VIP account to enable
                WhatsApp alerts.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              <section className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Active rules
                </h3>
                {isPending ? (
                  <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" /> Loading rules…
                  </div>
                ) : rules?.length ? (
                  <div className="space-y-2">
                    {rules.map((rule) => (
                      <div
                        key={rule.id}
                        className={cn(
                          "flex items-center justify-between gap-3 rounded-xl border border-border bg-elevated/60 p-3",
                          !rule.is_enabled && "opacity-60",
                        )}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-foreground">
                            {targetLabel(rule.target_type)} • {conditionLabel(rule.condition_type)}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <Phone className="size-3" /> {rule.phone_e164}
                            </span>
                            <span>
                              Quiet {rule.quiet_start}–{rule.quiet_end} WIB
                            </span>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => sendTest(rule.phone_e164)}
                            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-background hover:text-live"
                            title="Send test message"
                            aria-label="Send test message"
                          >
                            <Send className="size-3.5" />
                          </button>
                          <Switch
                            checked={rule.is_enabled}
                            onCheckedChange={(v) => toggleRule(rule, v)}
                            aria-label={`Enable alert ${targetLabel(rule.target_type)}`}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              remove.mutate(rule.id, {
                                onSuccess: () => toast.success("Rule deleted"),
                                onError: (err) =>
                                  toast.error(err instanceof Error ? err.message : "Could not delete"),
                              })
                            }
                            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-background hover:text-rose-400"
                            title="Delete rule"
                            aria-label="Delete rule"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-border bg-background/50 p-4 text-center text-xs text-muted-foreground">
                    <BellRing className="mx-auto mb-1.5 size-5" />
                    No rules yet. Create one below.
                  </div>
                )}
              </section>

              <section className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  New rule
                </h3>
                <div className="space-y-2">
                  <div>
                    <Label htmlFor="wa-phone" className="mb-1 text-[11px] text-muted-foreground">
                      WhatsApp number (E.164)
                    </Label>
                    <Input
                      id="wa-phone"
                      type="tel"
                      inputMode="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="6281234567890"
                      className="bg-elevated"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <Label className="mb-1 text-[11px] text-muted-foreground">Target</Label>
                      <Select
                        value={targetType}
                        onValueChange={(v) => setTargetType(v as AlertTargetType)}
                      >
                        <SelectTrigger className="w-full bg-elevated">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {TARGETS.map((t) => (
                            <SelectItem key={t.value} value={t.value}>
                              {t.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="mb-1 text-[11px] text-muted-foreground">Condition</Label>
                      <Select
                        value={condition}
                        onValueChange={(v) => setCondition(v as ConditionType)}
                      >
                        <SelectTrigger className="w-full bg-elevated">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CONDITIONS.map((c) => (
                            <SelectItem key={c.value} value={c.value}>
                              {c.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label htmlFor="quiet-start" className="mb-1 text-[11px] text-muted-foreground">
                        Start (WIB)
                      </Label>
                      <Input
                        id="quiet-start"
                        type="time"
                        value={quietStart}
                        onChange={(e) => setQuietStart(e.target.value)}
                        className="bg-elevated"
                      />
                    </div>
                    <div>
                      <Label htmlFor="quiet-end" className="mb-1 text-[11px] text-muted-foreground">
                        End (WIB)
                      </Label>
                      <Input
                        id="quiet-end"
                        type="time"
                        value={quietEnd}
                        onChange={(e) => setQuietEnd(e.target.value)}
                        className="bg-elevated"
                      />
                    </div>
                  </div>
                  <Button
                    type="button"
                    onClick={addRule}
                    disabled={create.isPending}
                    className="w-full bg-live text-emerald-950 hover:bg-live/85"
                  >
                    {create.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
                    Add WhatsApp alert
                  </Button>
                </div>
              </section>

              <p className="rounded-xl border border-border bg-background/60 p-3 text-[11px] leading-relaxed text-muted-foreground">
                Quiet hours use Jakarta time (UTC+7). Big match notifications
                can still arrive during quiet hours.
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
