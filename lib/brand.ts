/**
 * The brand in one place: name, promise, voice and colours. The landing
 * page, metadata and the share images all read from here, so the product
 * says the same thing everywhere.
 */
export const BRAND = {
  name: "Slate",
  tagline: "Make the invisible understandable.",
  promise:
    "Slate turns complex ideas into visual explanations you can watch, experiments you can change, and reasoning you can check, then makes sure you can do it on your own.",
  short: "Watch it, change it, check it, then do it yourself.",
  /** The product's principle, in one line. */
  philosophy: "Don't just explain something. Make people experience why it works.",
  /** The six experiences, in the order a learner meets them. */
  experiences: [
    { id: "explore", name: "Explore", line: "Ask about anything. Slate picks the clearest way to show it." },
    { id: "trace", name: "Trace", line: "Show your working. Find the exact step that breaks, with evidence." },
    { id: "motion", name: "Motion", line: "Manim animations built from a checked scene plan, not a guess." },
    { id: "lab", name: "Lab", line: "Move the variables and watch the idea respond, instantly." },
    { id: "practice", name: "Practice", line: "New problems, checked. Progress only from work you did yourself." },
    { id: "studio", name: "Studio", line: "Edit scenes, captions and timing. Share privately or publicly." },
  ],
} as const;
