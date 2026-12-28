import type { Metadata } from "next";
import { HostRoom } from "@/components/class/HostRoom";

export const metadata: Metadata = { title: "Board", robots: { index: false } };

export default async function BoardPage({ params }: { params: Promise<{ id: string }> }) {
  return <HostRoom id={encodeURIComponent((await params).id)} />;
}
