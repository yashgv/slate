/**
 * The brand in one place: name, promise, voice and colours. The landing
 * page, metadata and the share images all read from here, so the product
 * says the same thing everywhere.
 */
export const BRAND = {
  name: "Slate",
  tagline: "Know what your class is thinking before you start teaching.",
  promise:
    "A five-minute maths warm-up that groups your class by the mistake behind each answer, shows why it happens, and picks tomorrow's problem for you.",
  short: "A five-minute maths warm-up that shows you which mistake to teach today.",
  /** The product's principle, in one line. */
  philosophy: "Don't just explain something. Make people experience why it works.",
  /** The experiences, classroom first. */
  experiences: [
    { id: "classroom", name: "Classroom", line: "A five-minute warm-up that shows what your class is thinking." },
    { id: "explore", name: "Explore", line: "Ask about anything. Slate picks the clearest way to show it." },
    { id: "trace", name: "Trace", line: "Show your working. Find the exact step that breaks, with evidence." },
    { id: "motion", name: "Motion", line: "Manim animations built from a checked scene plan, not a guess." },
    { id: "lab", name: "Lab", line: "Move the variables and watch the idea respond, instantly." },
    { id: "practice", name: "Practice", line: "New problems, checked. Progress only from work you did yourself." },
    { id: "studio", name: "Studio", line: "Edit scenes, captions and timing. Share privately or publicly." },
  ],
} as const;
