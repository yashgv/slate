import type { Metadata } from "next";
import { DemoRoom } from "@/components/class/DemoRoom";
import { checkProblem } from "@/lib/class/model";

export const metadata: Metadata = { title: "Try it with a sample class", description: "Run a five-minute Slate warm-up with 28 pretend students." };

export default async function DemoPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const p = String((await searchParams).p ?? "").slice(0, 200);
  return <DemoRoom problem={checkProblem(p).ok ? p : "Expand (x + 3)^2"} />;
}
