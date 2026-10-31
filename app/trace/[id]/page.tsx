import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TraceWorkspace } from "@/components/trace/TraceWorkspace";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Trace", robots: { index: false } };

/** The learner's own trace: diagnosis, exploration, practice, sharing. */
export default async function TracePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{12}$/.test(id)) notFound();
  return <TraceWorkspace id={id} />;
}
