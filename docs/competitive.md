# Competitive position (researched 2026-10-28)

What was checked: public product pages, app-store copy and news coverage, found
by web search on the date above. Nothing here was measured by using the
products. "Not found" means we found no public evidence; it does not mean the
feature does not exist.

| | How a student submits | Explains intermediate steps | Reads *the student's own* working | Manipulable visuals | How correctness is established | Checks transfer to a new problem |
|---|---|---|---|---|---|---|
| **ChatGPT, study mode** | Chat, photos | Yes, Socratic (questions, hints) | Yes (model reads it) | Not found | Language model | Quizzes and open tasks |
| **Khanmigo** | Chat inside Khan Academy | Yes, guides rather than answers | Code yes; maths work not documented | Khan exercises | Language model, over Khan's content | Khan's practice system |
| **Photomath** | Camera, typed | Yes, free; animated steps in Plus | Not found (it solves the problem) | "Interactive graphs" listed | Solver | Not found |
| **Wolfram\|Alpha Pro** | Typed, photo in app | Yes: step-by-step, hints, alternative methods | Not found (it solves the problem) | Computed plots | Computer algebra | Not found |
| **Brilliant** | Its own problem sets | Hints on wrong answers | Its own exercises only | Yes, authored interactives | Authored | Yes, adaptive practice |
| **Desmos** | Its own activities, any expression | No | No | Yes, sliders, free | Exact graphing | Teacher-made activities |
| **Step checkers** (OpenEduCat error analysis, MathMistake Checker, MathCheck) | Photo or typed working | Flags the first wrong step | Yes, that is the point | Not found | LLM (OpenEduCat, MathMistake Checker), formal checking (MathCheck) | Not found |

## What this means for Slate

Finding the first wrong step is **not unique**: research tools and at least
one product claim to do it. Socratic tutoring (ChatGPT, Khanmigo), step-by-step
solving (Photomath, Wolfram|Alpha) and manipulable maths (Desmos, Brilliant)
are all well served on their own.

The position Slate takes is narrower and checkable. One loop, starting from the
student's own working:

1. **The first wrong step, established by deterministic code**, not asserted by
   a language model. Polynomial steps are compared exactly; others are sampled
   and labelled as such (the Math Evidence Ledger).
2. **A named misconception only when the wrong step provably equals what that
   mistake produces**, otherwise just the evidence (a value where the step and
   the truth disagree).
3. **An interactive picture of that specific mistake**: the missing tiles of a
   square, the tangent's true slope against the student's formula, the sign in
   a power. Computed in the browser from the same expressions.
4. **A different problem, checked**, with the same misconception recognised if
   it recurs, and progress recorded only from that.

It is free to run, self-hostable on one small server, and its explanations can
be shared and embedded.

## Known gaps compared with the field

- No handwriting or photo input to Trace yet. Photomath, Wolfram|Alpha, ChatGPT
  and OpenEduCat accept photos.
- Narrow scope: fractions, linear equations, expansion, factoring, simplification,
  substitution and derivatives. Wolfram|Alpha and Photomath cover far more of school and
  university maths.
- No authored course path like Brilliant's or Khan Academy's.
- The classroom warm-up is new and unproven with real classes; Desmos and Khanmigo have
  established teacher tools.

## Sources

- Photomath, App Store listing: https://apps.apple.com/ZA/app/id919087726
- Khanmigo: https://blog.khanacademy.org/you-help-make-khanmigo-better-how-we-enhanced-our-ai-tutor-with-your-feedback/ and https://www.techlearning.com/news/what-is-khanmigo-the-gpt-4-learning-tool-explained-by-sal-khan
- ChatGPT study mode: https://techcrunch.com/2025/07/29/openai-launches-study-mode-in-chatgpt
- Wolfram|Alpha step-by-step: https://WolfRamAlpha.com/pro/step-by-step-math-solver
- Brilliant: https://brilliant.org/help/why-brilliant
- Desmos: https://www.kentuckyteacher.org/?p=32336 (secondary; most results were low quality, so verify on desmos.com)
- Step checkers: https://openeducat.org/de/ai/tools/math-problem-solver/ , https://arxiv.org/html/2503.04291v2 , https://www.sefi.be/wp-content/uploads/2017/09/valmari-mathcheck-67_a.pdf
