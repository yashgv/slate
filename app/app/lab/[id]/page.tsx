import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LabView } from "@/components/lab/LabView";
import { labById } from "@/lib/labs";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const lab = labById((await params).id);
  return { title: lab ? lab.title : "Lab" };
}

export default async function LabPage({ params }: Props) {
  const lab = labById((await params).id);
  if (!lab) notFound();
  return <LabView id={lab.id} />;
}
