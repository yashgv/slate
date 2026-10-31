import { AlertTriangle, CheckCircle2, CircleDashed, XCircle } from "lucide-react";
import type { CheckStatus } from "@/lib/math/checks";
import { cn } from "@/lib/utils";

export const STATUS_META: Record<CheckStatus, { label: string; tone: string; Icon: typeof CheckCircle2 }> = {
  passed: { label: "Passed", tone: "text-success", Icon: CheckCircle2 },
  warning: { label: "Warning", tone: "text-warning", Icon: AlertTriangle },
  failed: { label: "Failed", tone: "text-destructive", Icon: XCircle },
  unchecked: { label: "Not checked", tone: "text-muted-foreground", Icon: CircleDashed },
};

export function CheckIcon({ status, className }: { status: CheckStatus; className?: string }) {
  const { Icon, tone, label } = STATUS_META[status];
  return <Icon className={cn("h-3.5 w-3.5 shrink-0", tone, className)} aria-label={label} role="img" />;
}

/** The worst status in a set: what a scene's single icon should show. */
export function worst(statuses: CheckStatus[]): CheckStatus | null {
  for (const s of ["failed", "warning", "passed", "unchecked"] as const) if (statuses.includes(s)) return s;
  return null;
}
