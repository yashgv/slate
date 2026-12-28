import type { Metadata } from "next";
import { ReportView } from "@/components/class/ReportView";

export const metadata: Metadata = { title: "Warm-up report" };

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  return <ReportView id={encodeURIComponent((await params).id)} />;
}
