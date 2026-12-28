# Request test: what Slate can make a video about

28 December 2026. Can a teacher type any school topic and get a video fit for a class?

**Not yet.** On topics Slate has its own pictures for, 29 of 30 videos pass. On
topics nobody prepared it for, 3 of the 21 that could be planned passed first time.

## How it is scored

The requests are in [bench/requests.json](../bench/requests.json), typed as a teacher
would type them. Every video is judged from 16 frames spread across it, by one reviewer
(the AI assistant that built the pictures, not a teacher). It passes only with all three marks:

- **On topic:** about what was asked, at school level.
- **Correct:** every number, label, arrow and sentence on screen is true.
- **Usable:** the picture itself shows the idea, nothing overlaps, nothing is drawn as the wrong thing.

Some first-try failures in the held-out sets were judged from the storyboard alone, when
it had no picture or a wrong one, and were never rendered.

## Results

| Set | Passed | What it tells you |
|---|---|---|
| 30 requests, before picture scenes | 2 of 30 (from storyboards) | The starting point |
| The same 30, now | 29 of 30 | How good the prepared topics are |
| Held-out set 1, first try | 2 of 10 (2 more never planned: quota) | Unprepared topics |
| Held-out set 2, first try | 1 of 11 (1 more never planned: quota) | Unprepared topics |
| Held-out set 2, second try | 2 of 10 (2 more never planned: quota) | The same topics after general fixes |

The 30 are not a fair measure of an arbitrary request: Slate's pictures and rules were
built while looking at them. Their storyboards come from an earlier run, with the current
rules applied and every video rendered again. A fresh storyboard could differ.

Set 1 was a fair test once. Its topics (place value, Moon phases, supply and demand and
so on) were then built, so it no longer is. No picture was built for a topic in set 2,
but its second try came after fixes prompted by its first.

## What still fails

**One of the 30.** Causes of the First World War dates Russia's mobilisation to
28 July 1914; it was 29 to 30 July. The model wrote that date and nothing checks it.

**Set 2, second try.** The fall of Rome and "what is an algorithm" pass. The rest:

| Request | Why it fails |
|---|---|
| Pythagoras | No triangle drawn; says 3² + 4² = 5² holds "for any right triangle" |
| Chance of two sixes | Shows the faces of one die, not why the answer is 1 in 36 |
| Lever | Three icons and arrows; no lever is drawn |
| Vaccines | A memory cell is drawn as a brain |
| Digestive system | The stomach is a flask, the intestine a cell |
| Coast wearing away | A crack in the rock is drawn as a door |
| Victorian children | Mostly words; icons joined by arrows |
| How a computer stores a picture | The red, green and blue bars do not match the pixel shown |
| Ice floating, earthquakes | No storyboard: model quota |

The new topics that passed used a timeline, a causes picture, a pyramid or simple
steps in order. Topics that need a drawing of their own did not pass.

## What the test changed

- A ready-made picture is refused in a lesson about something else. On its first try,
  the vaccine lesson was given a pond and a heart.
- The pile-and-spark picture is kept for past events. It had made a cliff explode.
- A storyboard with nothing to draw triggers one more question, for pictures only.
- A chart whose values are all equal is refused.
- Notes meant for the video's maker no longer appear on screen, a sort's count no longer
  covers the caption, and 8/3 in a sentence is no longer printed as 83.

## Limits

- Dates, amounts and sentences supplied by a model are not checked. Math Checks says so
  on each picture, and a teacher should read them before class.
- Storyboards came from free models: Gemini Flash and Flash-Lite, and Nemotron. A
  stronger planner has not been tried.
- One run per request. Free models vary, so expect different results another day.

## Running it again

```bash
node bench/request_test.mjs plan   --out <dir> --set heldOut2 --jobs 1   # 1 to 3 model calls each
node bench/request_test.mjs render --out <dir> --set heldOut2
```

For a fair score, write new requests first and do not build for them.
