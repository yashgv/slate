import type { Metadata } from "next";
import { StudentRoom } from "@/components/class/StudentRoom";

export const metadata: Metadata = { title: "Warm-up", robots: { index: false } };

export default async function StudentPage({ params }: { params: Promise<{ code: string }> }) {
  return <StudentRoom code={encodeURIComponent((await params).code)} />;
}
