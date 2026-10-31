import { notFound } from "next/navigation";
import { Studio } from "@/components/studio/Studio";
import { LESSON_ID } from "@/lib/lesson";

export const dynamic = "force-dynamic";

/** The lesson studio: watch, explore, ask, practise. */
export default async function LessonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!LESSON_ID.test(id)) notFound();
  return <Studio id={id} />;
}
