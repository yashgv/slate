import type { Metadata } from "next";
import { Suspense } from "react";
import { Overview } from "@/components/dashboard/Overview";

export const metadata: Metadata = { title: "Home" };

export default function DashboardHome() {
  return (
    <Suspense>
      <Overview />
    </Suspense>
  );
}
