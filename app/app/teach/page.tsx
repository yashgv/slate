import type { Metadata } from "next";
import { TeachHome } from "@/components/class/TeachHome";

export const metadata: Metadata = { title: "Classroom" };

/** ?p=<problem>: a warm-up a colleague shared. The link carries the problem and nothing about their class. */
export default async function TeachPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  return <TeachHome shared={String((await searchParams).p ?? "").slice(0, 200)} />;
}
