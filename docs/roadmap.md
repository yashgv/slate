# Roadmap

Ranked by how much each makes Slate useful to many people at once.

1. **Model budget guard + bring-your-own key.** The shared OpenRouter free tier is about
   50 requests a day for the whole site and a video takes 8 to 25. Add a site-wide daily
   budget, a per-person daily video quota, and an optional personal OpenRouter key in
   Settings (encrypted at rest) that lifts that person off the shared budget.
2. **See your mistake.** When Trace finds a failed step, animate the learner's line
   against the correct one, diverging at the counterexample. Templates only, no model call.
3. **Snap your working.** Photo of handwritten working → transcription
   (`lib/trace/interpret.ts`) → the first wrong step circled on the photo. Installable PWA.
4. **Narrated lessons with captions.** Local text-to-speech (Piper or Kokoro, free, CPU)
   synced to storyboard beats; WebVTT captions; other languages.
5. **Interactive-first playback.** Play the storyboard live in the browser while the
   Manim video renders, so nobody waits on the render queue.
6. **Classroom mode.** A teacher shares a collection code and sees which named
   misconceptions the class hits most.
7. **Due today.** A five-minute review drawn from the practice ledger (no streaks).
