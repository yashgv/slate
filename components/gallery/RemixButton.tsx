"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Shuffle } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { api, trackEvent } from "@/lib/client";

/**
 * Copy a shared lesson into a new lesson of your own and open it in Studio.
 * The storyboard and video come across; no model call is made.
 */
export function RemixButton({ token, label = "Remix", ...props }: { token: string; label?: string } & Omit<ButtonProps, "onClick">) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const remix = async () => {
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<{ id: string }>("/api/gallery/" + token + "/remix", { method: "POST", json: {} });
      trackEvent("gallery_remixed");
      router.push("/lesson/" + id);
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button size="sm" variant="secondary" {...props} onClick={() => void remix()} disabled={busy} title="Make your own editable copy of this lesson">
        <Shuffle className="h-3.5 w-3.5" /> {busy ? "Remixing…" : label}
      </Button>
      {error && <span role="alert" className="max-w-[16rem] text-right text-[11px] text-destructive">{error}</span>}
    </span>
  );
}
