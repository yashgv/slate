import { Shell } from "@/components/dashboard/Shell";

/** The dashboard: home and library, inside the sidebar frame. */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <Shell>{children}</Shell>;
}
