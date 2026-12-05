export type Mode = "off" | "ask" | "auto";

export interface ProjectPolicy {
  answer_questions: Mode;
  approve_work: Mode;
  merge: Mode;
  merge_max_lines: number;
  merge_method: "squash" | "merge" | "rebase";
  merge_deploys_prod: boolean;
  deny_paths: string[];
  auto_cap: number;
  repo?: string;
}

export interface Policy {
  dry_run: boolean;
  sweep_interval_minutes: number;
  reminder_hours: number;
  digest_times: string[];
  quiet_hours?: { start: string; end: string; tz: string };
  ignore_projects: string[];
  defaults: ProjectPolicy;
  projects: Record<string, Partial<ProjectPolicy>>;
}

export type AlertAction =
  | { type: "merge"; prUrl: string; headSha: string }
  | { type: "approve" }
  | { type: "answer"; requestId: string }
  | { type: "none" };

export const alertCloseReasons = ["handled", "merged", "closed", "superseded", "answered"] as const;
export type AlertCloseReason = (typeof alertCloseReasons)[number];
export const alertCloseLabels: Record<AlertCloseReason, string> = {
  handled: "Handled in T3",
  merged: "Merged",
  closed: "Closed",
  superseded: "Replaced by a newer alert",
  answered: "Answered in T3",
};

export interface Alert {
  id: string;
  threadId: string;
  project: string;
  kind: "question" | "approval" | "merge" | "attention";
  action: AlertAction;
  fingerprint: string;
  title?: string;
  ask?: string;
  ownerOnly?: boolean;
  recommendation?: string;
  codeHash: string;
  telegramMessageId?: number;
  telegramClosureText?: boolean;
  sentAt: string;
  remindedAt?: string;
  status: "open" | "resolved" | "snoozed";
  snoozeUntil?: string;
  resolvedAt?: string;
  resolvedReason?: AlertCloseReason;
}

export interface ThreadState {
  lastPosition?: number;
  reconciledPosition?: number;
  autoCount: number;
  lastHumanAt?: string;
  reconciledMarkers?: string[];
}

export interface State {
  paused: boolean;
  dryRunOverride?: boolean;
  threads: Record<string, ThreadState>;
  alerts: Record<string, Alert>;
  heldAlerts: string[];
  recentUrgentTexts?: { hash: string; sentAt: string; suppressed: number }[];
}

export type AuditAction = "merge" | "approve" | "answer" | "relay" | "deny";

export interface AuditEntry {
  id: string;
  at: string;
  threadId?: string;
  project?: string;
  saw: string;
  did: string;
  rule: string;
  origin: "gate" | "inbound" | "agent";
  action?: AuditAction;
  alertId?: string;
  decision?: string;
  ownerProven?: boolean;
  alertClosure?: { id: string; edited: boolean };
  outcome: "done" | "would" | "refused" | "asked" | "error";
}
