import type { Metadata } from "next";
import { LibraryView } from "@/components/dashboard/LibraryView";

export const metadata: Metadata = { title: "Motion Studio" };

export default function StudioPage() {
  return <LibraryView defaultKind="lessons" />;
}
