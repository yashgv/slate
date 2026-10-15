import * as React from "react";

/** Numbered step header shared by the three workspace columns. */
export function PanelHeader({
  step,
  title,
  subtitle,
  children,
}: {
  step: number;
  title: string;
  subtitle?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 px-4 pb-3 pt-4">
      <span className="mt-0.5 font-mono text-[11px] font-medium tabular-nums text-primary">
        {String(step).padStart(2, "0")}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-[15px] font-semibold leading-tight tracking-tight">{title}</h2>
        {subtitle && <p className="mt-0.5 truncate text-xs text-muted-foreground">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}
