import { publicView, type Lesson, type LessonView } from "./lesson";
import { isActive, queuePosition } from "./pipeline";

/** A lesson as the page receives it: no owner id, and no code or answers for a non-owner. */
export function view(lesson: Lesson, isOwner: boolean): LessonView {
  const base = isOwner ? lesson : (publicView(lesson) as Lesson);
  const { owner: _owner, ...rest } = base;
  return { ...rest, isOwner, active: isActive(lesson.id), queue: queuePosition(lesson.id) };
}
