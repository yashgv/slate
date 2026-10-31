/**
 * Apply the learner's answer to a clarification. An option with `from`
 * replaces that fragment (spacing ignored: "sin x^2" matches "sinx^2") in the
 * problem or the working; one without replaces the problem statement.
 */
export function applyClarification(input: { problem: string; attempt: string }, option: { text: string; from?: string }) {
  if (!option.from) return { problem: option.text, attempt: input.attempt };
  const re = new RegExp(option.from.replace(/\s+/g, "").split("").map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*"));
  if (re.test(input.problem)) return { problem: input.problem.replace(re, option.text), attempt: input.attempt };
  return { problem: input.problem, attempt: input.attempt.replace(re, option.text) };
}
