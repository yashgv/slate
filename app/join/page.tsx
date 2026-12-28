import type { Metadata } from "next";
import { CodeForm, Frame } from "@/components/class/StudentRoom";

export const metadata: Metadata = { title: "Join your class", robots: { index: false } };

export default function JoinPage() {
  return <Frame><CodeForm /></Frame>;
}
