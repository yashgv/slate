/**
 * Free OpenRouter model registry.
 *
 * Every id here is on OpenRouter's `:free` tier. Each stage declares an ordered
 * fallback chain because free endpoints are rate-limited and occasionally cold
 * -- the client walks the chain until one returns a usable answer.
 */

export type ModelSpec = {
  id: string;
  label: string;
  /** Model accepts image parts (needed for the PLAN stage). */
  vision: boolean;
  /** Endpoint honours response_format: json_schema. Others get prompt-coaxed JSON. */
  jsonSchema: boolean;
  /** Emits <think>...</think> preambles we must strip before parsing. */
  reasoning?: boolean;
  note: string;
};

/**
 * PLAN stage: must read the user's images/PDFs and emit strict JSON.
 * Qwen3.8 leads -- it has native vision *and* json_schema structured output,
 * and it is fast enough for an interactive step. Every fallback has vision so
 * attachments never block the request.
 */
export const PLAN_MODELS: ModelSpec[] = [
  {
    id: "dots-studio/dots-3-note-preview:free",
    label: "Dots3-Note Preview",
    vision: true,
    jsonSchema: true,
    note: "280B MoE with vision and structured output, 512K ctx. Best free planner.",
  },
  {
    id: "nvidia/nemotron-3.5-super-vl:free",
    label: "Nemotron 3.5 Super VL",
    vision: true,
    jsonSchema: false,
    note: "1M ctx vision model, fast and reliable.",
  },
  {
    id: "google/gemma-4-31b-it:free",
    label: "Gemma 4 31B",
    vision: true,
    jsonSchema: false,
    note: "Good at reading diagrams, formulas and scanned pages.",
  },
  {
    id: "google/gemma-4-26b-a4b-it:free",
    label: "Gemma 4 26B A4B",
    vision: true,
    jsonSchema: false,
    note: "Light MoE vision fallback.",
  },
];

/**
 * CODE stage: pure Python generation. Coding-tuned models beat general chat
 * models on Manim by a wide margin -- they get the mobject API surface and
 * animation call signatures right far more often.
 */
export const CODE_MODELS: ModelSpec[] = [
  {
    id: "nvidia/nemotron-3-super-120b-a12b:free",
    label: "Nemotron 3 Super",
    vision: false,
    jsonSchema: false,
    note: "120B MoE. Fast, reliable Python and Manim CE coder.",
  },
  {
    id: "poolside/laguna-s-2.1:free",
    label: "Laguna S 2.1",
    vision: false,
    jsonSchema: false,
    note: "Poolside coding model, strong Python.",
  },
  {
    id: "cohere/north-mini-code:free",
    label: "North Mini Code",
    vision: false,
    jsonSchema: false,
    note: "Fast last-resort coder.",
  },
  {
    id: "nvidia/nemotron-3.5-lightning:free",
    label: "Nemotron 3.5 Lightning",
    vision: false,
    jsonSchema: false,
    note: "Fast fallback coder.",
  },
  {
    id: "nvidia/nemotron-3-ultra-550b-a55b:free",
    label: "Nemotron 3 Ultra",
    vision: false,
    jsonSchema: false,
    reasoning: true,
    note: "550B A55B MoE deep fallback (heavy queue).",
  },
];

/**
 * REPAIR stage: the error arrives pre-diagnosed (see REPAIR_HINTS in
 * prompts.ts), so speed matters more than depth here. Nemotron 3 Super leads:
 * in testing it returned correct minimal patches in ~1.5 min while Ultra
 * regularly ran past the timeout. Ultra stays as the deep fallback.
 */
export const FIX_MODELS: ModelSpec[] = [
  {
    id: "nvidia/nemotron-3-super-120b-a12b:free",
    label: "Nemotron 3 Super",
    vision: false,
    jsonSchema: false,
    note: "Fast, accurate patches for pre-diagnosed Manim errors.",
  },
  {
    id: "poolside/laguna-s-2.1:free",
    label: "Laguna S 2.1",
    vision: false,
    jsonSchema: false,
    note: "Fast surgical patches.",
  },
  {
    id: "cohere/north-mini-code:free",
    label: "North Mini Code",
    vision: false,
    jsonSchema: false,
    note: "Fast last-resort fixer.",
  },
  {
    id: "nvidia/nemotron-3-ultra-550b-a55b:free",
    label: "Nemotron 3 Ultra",
    vision: false,
    jsonSchema: false,
    reasoning: true,
    note: "Deep reasoning fallback for errors the others miss.",
  },
];

/**
 * GEMINI model registry (active when GEMINI_API_KEY or GOOGLE_API_KEY is present).
 */
export const GEMINI_PLAN_MODELS: ModelSpec[] = [
  {
    id: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    vision: true,
    jsonSchema: true,
    note: "Primary Gemini planner with native multimodal and JSON schema support.",
  },
  {
    id: "gemini-flash-latest",
    label: "Gemini Flash (Latest)",
    vision: true,
    jsonSchema: true,
    note: "Tracks the latest stable multimodal flash model.",
  },
  {
    id: "gemini-3.7-flash",
    label: "Gemini 3.7 Flash",
    vision: true,
    jsonSchema: true,
    note: "High-capability multimodal planner fallback.",
  },
  {
    id: "gemini-3.6-flash",
    label: "Gemini 3.6 Flash",
    vision: true,
    jsonSchema: true,
    note: "Ultra-fast stable multimodal fallback.",
  },
  {
    id: "gemini-3.5-flash",
    label: "Gemini 3.5 Flash",
    vision: true,
    jsonSchema: true,
    note: "Reliable fast multimodal fallback.",
  },
  {
    id: "gemini-3.1-flash-lite",
    label: "Gemini 3.1 Flash Lite",
    vision: true,
    jsonSchema: true,
    note: "Ultra-fast lightweight fallback.",
  },
];

export const GEMINI_CODE_MODELS: ModelSpec[] = [
  {
    id: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    vision: false,
    jsonSchema: false,
    note: "Top-tier Manim CE Python coding, fast and accurate.",
  },
  {
    id: "gemini-flash-latest",
    label: "Gemini Flash (Latest)",
    vision: false,
    jsonSchema: false,
    note: "Tracks latest stable flash model for Python generation.",
  },
  {
    id: "gemini-3.7-flash",
    label: "Gemini 3.7 Flash",
    vision: false,
    jsonSchema: false,
    note: "Fast and reliable code generation fallback.",
  },
  {
    id: "gemini-3.6-flash",
    label: "Gemini 3.6 Flash",
    vision: false,
    jsonSchema: false,
    note: "Ultra-fast code generation fallback.",
  },
  {
    id: "gemini-3.5-flash",
    label: "Gemini 3.5 Flash",
    vision: false,
    jsonSchema: false,
    note: "Stable code generation fallback.",
  },
  {
    id: "gemini-3.1-flash-lite",
    label: "Gemini 3.1 Flash Lite",
    vision: false,
    jsonSchema: false,
    note: "Lightweight sub-second code generation fallback.",
  },
];

export const GEMINI_FIX_MODELS: ModelSpec[] = [
  {
    id: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    vision: false,
    jsonSchema: false,
    note: "Fast, accurate patches for pre-diagnosed Manim errors.",
  },
  {
    id: "gemini-flash-latest",
    label: "Gemini Flash (Latest)",
    vision: false,
    jsonSchema: false,
    note: "Latest flash model for surgical code repairs.",
  },
  {
    id: "gemini-3.7-flash",
    label: "Gemini 3.7 Flash",
    vision: false,
    jsonSchema: false,
    note: "Fast surgical patches fallback.",
  },
  {
    id: "gemini-3.6-flash",
    label: "Gemini 3.6 Flash",
    vision: false,
    jsonSchema: false,
    note: "Ultra-fast surgical repair fallback.",
  },
  {
    id: "gemini-3.5-flash",
    label: "Gemini 3.5 Flash",
    vision: false,
    jsonSchema: false,
    note: "Stable repair fallback.",
  },
  {
    id: "gemini-3.1-flash-lite",
    label: "Gemini 3.1 Flash Lite",
    vision: false,
    jsonSchema: false,
    note: "Sub-second lightweight repair fallback.",
  },
];

export function isGeminiActive(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim());
}

function override(envVar: string, fallback: ModelSpec[]): ModelSpec[] {
  const raw = process.env[envVar];
  if (!raw) return fallback;
  const ids = raw.split(",").map((s) => s.trim()).filter(Boolean);
  if (!ids.length) return fallback;
  const known = [
    ...PLAN_MODELS, ...CODE_MODELS, ...FIX_MODELS,
    ...GEMINI_PLAN_MODELS, ...GEMINI_CODE_MODELS, ...GEMINI_FIX_MODELS,
  ];
  return ids.map(
    (id) =>
      known.find((m) => m.id === id) ?? {
        id,
        label: id,
        vision: false,
        jsonSchema: false,
        note: "user override",
      },
  );
}

export const planChain = () =>
  isGeminiActive()
    ? override("GEMINI_PLAN_MODELS", GEMINI_PLAN_MODELS)
    : override("OPENROUTER_PLAN_MODELS", PLAN_MODELS);

export const codeChain = () =>
  isGeminiActive()
    ? override("GEMINI_CODE_MODELS", GEMINI_CODE_MODELS)
    : override("OPENROUTER_CODE_MODELS", CODE_MODELS);

export const fixChain = () =>
  isGeminiActive()
    ? override("GEMINI_FIX_MODELS", GEMINI_FIX_MODELS)
    : override("OPENROUTER_FIX_MODELS", FIX_MODELS);

/**
 * Repair models first, then any coder not already in that list.
 */
export const repairChain = () => {
  const fix = fixChain();
  const ids = new Set(fix.map((m) => m.id));
  return [...fix, ...codeChain().filter((m) => !ids.has(m.id))];
};
