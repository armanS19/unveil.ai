/**
 * Google Gemini analysis of an extracted legal document.
 *
 * Runs entirely client-side from the extension's service worker with the
 * user's own Gemini API key, calling the Generative Language REST API
 * directly (no SDK — keeps the extension bundle small and sidesteps any
 * service-worker compatibility surprises). The key never leaves the device
 * except to generativelanguage.googleapis.com.
 */
import type { AnalysisResult, AnalyzeResponse, Bullet, Severity } from "../shared/types";

/**
 * Free-tier friendly: flash-lite is the lightest, fastest Gemini model and
 * carries the most generous free-tier quota — a ToS scan doesn't need more.
 */
const MODEL = "gemini-2.5-flash-lite";
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
const MAX_BULLETS = 5;

const SYSTEM_PROMPT = `You are unveil.ai, a careful consumer-rights reviewer of legal documents (terms of service, privacy policies, EULAs, user agreements). You receive text extracted from a web page and surface only the genuinely concerning clauses — the things a reasonable person would want to know before clicking "I agree".

Look specifically for:
- selling, sharing, or broadly licensing personal data to third parties
- mandatory arbitration, class-action waivers, or jury-trial waivers
- automatic renewal, cancellation traps, or non-refundable charges
- broad ownership or license grabs over user content
- unilateral changes to terms without meaningful notice
- unusually broad liability waivers or user indemnification duties
- account termination or content deletion without recourse
- invasive collection (precise location, biometrics, contacts, cross-site tracking)

Rules:
- Each bullet is ONE plain-English sentence a non-lawyer instantly understands, describing what the clause actually does to the user.
- severity is "concerning" for clauses that meaningfully affect the user's rights, money, or privacy; "notable" for things worth knowing but common and milder.
- Do NOT manufacture concerns. Standard, harmless boilerplate (governing law, ordinary service disclaimers, changes with reasonable notice) is not a finding. If the document is genuinely benign, return concerning=false with an empty bullets array and a reassuring verdict.
- At most ${MAX_BULLETS} bullets, ordered most to least concerning.
- verdict is one calm sentence summarizing the document overall — precise, not alarmist.
- documentType is a short label such as "terms of service" or "privacy policy".
- If the text is not actually a legal document, return concerning=false and documentType="not a legal document".`;

/** Gemini responseSchema — OpenAPI subset, uppercase Type enum, no additionalProperties. */
const RESULT_SCHEMA = {
  type: "OBJECT",
  properties: {
    concerning: { type: "BOOLEAN" },
    documentType: { type: "STRING" },
    verdict: { type: "STRING" },
    bullets: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          text: { type: "STRING" },
          severity: { type: "STRING", enum: ["notable", "concerning"] },
        },
        required: ["text", "severity"],
        propertyOrdering: ["severity", "text"],
      },
    },
  },
  required: ["concerning", "documentType", "verdict", "bullets"],
  propertyOrdering: ["concerning", "documentType", "verdict", "bullets"],
} as const;

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
}

interface GeminiError {
  error?: { code?: number; message?: string; status?: string };
}

function sanitize(raw: AnalysisResult): AnalysisResult {
  const bullets: Bullet[] = (raw.bullets ?? [])
    .filter((b) => typeof b?.text === "string" && b.text.trim().length > 0)
    .map((b) => ({
      text: b.text.trim(),
      severity: (b.severity === "concerning" ? "concerning" : "notable") as Severity,
    }))
    .slice(0, MAX_BULLETS);
  return {
    concerning: Boolean(raw.concerning) && bullets.length > 0,
    documentType: raw.documentType?.trim() || "document",
    verdict: raw.verdict?.trim() || "",
    bullets,
  };
}

export async function analyzeDocument(
  apiKey: string,
  url: string,
  title: string,
  text: string,
  truncated = false,
): Promise<AnalyzeResponse> {
  const truncationNote = truncated
    ? "\n\n[Note: the document was truncated at the extraction size limit — analyze what is present.]"
    : "";

  const body = {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `Page title: ${title}\nURL: ${url}\n\nDocument text:\n\n${text}${truncationNote}`,
          },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: RESULT_SCHEMA,
      maxOutputTokens: 2048,
      temperature: 0,
      // This is structured extraction, not reasoning — disable thinking so
      // it stays fast/cheap and thinking tokens can't crowd out the answer.
      thinkingConfig: { thinkingBudget: 0 },
    },
  };

  let response: Response;
  try {
    response = await fetch(`${ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return {
      ok: false,
      error: "network_error",
      message: "Couldn’t reach the Gemini API. Check your connection.",
    };
  }

  if (!response.ok) {
    let apiMessage = "";
    try {
      const errBody = (await response.json()) as GeminiError;
      apiMessage = errBody.error?.message ?? "";
    } catch {
      /* non-JSON error body */
    }
    if (response.status === 429) {
      return {
        ok: false,
        error: "rate_limited",
        message: "Rate limited by the API. Try again in a minute.",
      };
    }
    if (response.status === 403 || (response.status === 400 && /api[\s_]?key/i.test(apiMessage))) {
      return {
        ok: false,
        error: "auth_error",
        message: "The API key was rejected. Check it in unveil.ai settings.",
      };
    }
    return {
      ok: false,
      error: "api_error",
      message: apiMessage || `Gemini API error (${response.status}).`,
    };
  }

  let data: GeminiResponse;
  try {
    data = (await response.json()) as GeminiResponse;
  } catch {
    return {
      ok: false,
      error: "api_error",
      message: "The Gemini API returned an unreadable response.",
    };
  }

  const partText = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (data.promptFeedback?.blockReason || !partText) {
    return {
      ok: false,
      error: "api_error",
      message: "The model returned no analysis for this document.",
    };
  }

  try {
    const result = sanitize(JSON.parse(partText) as AnalysisResult);
    return { ok: true, result, fromCache: false, analyzedAt: Date.now() };
  } catch {
    return {
      ok: false,
      error: "api_error",
      message: "The model’s response wasn’t valid JSON.",
    };
  }
}
