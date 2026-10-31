/**
 * Model registry. OpenRouter is the primary provider (see activeProvider);
 * Gemini chains are used when it is the primary, or as the fallback when
 * every OpenRouter model fails and a Gemini key is present.
 *
 * Every OpenRouter id here is on the `:free` tier. Each stage declares an
 * ordered fallback chain because free endpoints are rate-limited and
 * occasionally cold -- the client walks the chain until one returns a usable answer.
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
const PLAN_MODELS: ModelSpec[] = [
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
const CODE_MODELS: ModelSpec[] = [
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
  {
    // Last: as of 2026-10-22 its free endpoint answers 404 ("Function not found
    // for account"). Kept in case NVIDIA restores it; a 404 parks it for an hour.
    id: "nvidia/nemotron-3-super-120b-a12b:free",
    label: "Nemotron 3 Super",
    vision: false,
    jsonSchema: false,
    note: "120B MoE Python coder; free endpoint currently failing.",
  },
];

/**
 * REPAIR stage: the error arrives pre-diagnosed (see REPAIR_HINTS in
 * prompts.ts), so speed matters more than depth here. Nemotron 3 Super used to
 * lead, but its free endpoint now returns 404; Ultra stays as the deep fallback.
 */
const FIX_MODELS: ModelSpec[] = [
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
  {
    id: "nvidia/nemotron-3-super-120b-a12b:free",
    label: "Nemotron 3 Super",
    vision: false,
    jsonSchema: false,
    note: "Patches; free endpoint currently failing (404), so last.",
  },
];

/**
 * GEMINI model registry (active when GEMINI_API_KEY or GOOGLE_API_KEY is present).
 */
const GEMINI_PLAN_MODELS: ModelSpec[] = [
  {
    id: "gemini-3-flash-preview",
    label: "Gemini 3 Flash",
    vision: true,
    jsonSchema: true,
    note: "Primary Gemini planner with native multimodal and JSON schema support.",
  },
  {
    id: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash Lite",
    vision: true,
    jsonSchema: true,
    note: "Ultra-fast lightweight vision and planning fallback.",
  },
  {
    id: "gemini-3.5-flash",
    label: "Gemini 3.5 Flash",
    vision: true,
    jsonSchema: true,
    note: "Reliable fast multimodal fallback.",
  },
  {
    id: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    vision: true,
    jsonSchema: true,
    note: "High-capability multimodal planner.",
  },
  {
    id: "gemini-flash-latest",
    label: "Gemini Flash (Latest)",
    vision: true,
    jsonSchema: true,
    note: "Tracks the latest stable multimodal flash model.",
  },
];

const GEMINI_CODE_MODELS: ModelSpec[] = [
  {
    id: "gemini-3-flash-preview",
    label: "Gemini 3 Flash",
    vision: false,
    jsonSchema: false,
    note: "Primary Gemini code generator, ultra-fast and accurate Manim CE Python.",
  },
  {
    id: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash Lite",
    vision: false,
    jsonSchema: false,
    note: "Lightweight sub-second code generation.",
  },
  {
    id: "gemini-3.5-flash",
    label: "Gemini 3.5 Flash",
    vision: false,
    jsonSchema: false,
    note: "Stable code generation fallback.",
  },
  {
    id: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    vision: false,
    jsonSchema: false,
    note: "Top-tier Manim CE Python coding.",
  },
  {
    id: "gemini-flash-latest",
    label: "Gemini Flash (Latest)",
    vision: false,
    jsonSchema: false,
    note: "Tracks latest stable flash model for Python generation.",
  },
];

const GEMINI_FIX_MODELS: ModelSpec[] = [
  {
    id: "gemini-3-flash-preview",
    label: "Gemini 3 Flash",
    vision: false,
    jsonSchema: false,
    note: "Fast, accurate surgical patches for Manim errors.",
  },
  {
    id: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash Lite",
    vision: false,
    jsonSchema: false,
    note: "Sub-second lightweight repair fallback.",
  },
  {
    id: "gemini-3.5-flash",
    label: "Gemini 3.5 Flash",
    vision: false,
    jsonSchema: false,
    note: "Stable repair fallback.",
  },
  {
    id: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    vision: false,
    jsonSchema: false,
    note: "Fast, accurate patches.",
  },
  {
    id: "gemini-flash-latest",
    label: "Gemini Flash (Latest)",
    vision: false,
    jsonSchema: false,
    note: "Latest flash model for surgical code repairs.",
  },
];

export type Provider = "openrouter" | "gemini" | "ollama";

export function hasOpenRouterKey(): boolean {
  return Boolean(process.env.OPENROUTER_API_KEY?.trim());
}

export function hasGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim());
}

/**
 * Which service answers model calls. LLM_PROVIDER picks one explicitly;
 * otherwise OpenRouter whenever its key is set, then Gemini. Ollama is opt-in
 * (LLM_PROVIDER=ollama) because it needs a local server.
 */
export function activeProvider(): Provider {
  const pick = process.env.LLM_PROVIDER?.trim().toLowerCase();
  if (pick === "openrouter" || pick === "gemini" || pick === "ollama") return pick;
  if (hasOpenRouterKey()) return "openrouter";
  if (hasGeminiKey()) return "gemini";
  return "openrouter";
}

/** Gemini is the primary provider (its model chains are used for every stage). */
function isGeminiActive(): boolean {
  return activeProvider() === "gemini";
}

/**
 * A chain from an env var, else `fallback`. Ids are looked up in this stage's
 * own list first (the same id can be listed with vision in PLAN and without in
 * CODE). Unknown ids in a plan chain are assumed to see images: the plan chain
 * exists to read attachments and contact sheets, and marking them blind would
 * make every one of them skip those requests.
 */
function override(envVar: string, fallback: ModelSpec[], vision = false): ModelSpec[] {
  const raw = process.env[envVar];
  if (!raw) return fallback;
  const ids = raw.split(",").map((s) => s.trim()).filter(Boolean);
  if (!ids.length) return fallback;
  const known = [
    ...fallback,
    ...PLAN_MODELS, ...CODE_MODELS, ...FIX_MODELS,
    ...GEMINI_PLAN_MODELS, ...GEMINI_CODE_MODELS, ...GEMINI_FIX_MODELS,
  ];
  return ids.map(
    (id) =>
      known.find((m) => m.id === id) ?? {
        id,
        label: id,
        vision,
        jsonSchema: false,
        note: "user override",
      },
  );
}

/** Per-provider chains with env overrides applied; also used for cross-provider fallback. */
export const openRouterPlanChain = () => override("OPENROUTER_PLAN_MODELS", PLAN_MODELS, true);
export const openRouterCodeChain = () => override("OPENROUTER_CODE_MODELS", CODE_MODELS);
export const geminiPlanChain = () => override("GEMINI_PLAN_MODELS", GEMINI_PLAN_MODELS, true);
export const geminiCodeChain = () => override("GEMINI_CODE_MODELS", GEMINI_CODE_MODELS);

export const planChain = () => (isGeminiActive() ? geminiPlanChain() : openRouterPlanChain());

export const codeChain = () => (isGeminiActive() ? geminiCodeChain() : openRouterCodeChain());

const fixChain = () =>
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
