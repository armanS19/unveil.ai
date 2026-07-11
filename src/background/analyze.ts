/**
 * Claude API analysis of an extracted legal document.
 *
 * Runs entirely client-side from the extension's service worker with the
 * user's own API key (`dangerouslyAllowBrowser` is intentional: there is no
 * backend, and the key never leaves the device except to api.anthropic.com).
 */
import Anthropic from "@anthropic-ai/sdk";
import type { AnalysisResult, AnalyzeResponse, Bullet, Severity } from "../shared/types";

/** Fast + cheap; a ToS scan doesn't need a frontier model. */
const MODEL = "claude-haiku-4-5-20251001";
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

const RESULT_SCHEMA = {
  type: "object",
  properties: {
    concerning: { type: "boolean" },
    documentType: { type: "string" },
    verdict: { type: "string" },
    bullets: {
      type: "array",
      items: {
        type: "object",
        properties: {
          text: { type: "string" },
          severity: { type: "string", enum: ["notable", "concerning"] },
        },
        required: ["text", "severity"],
        additionalProperties: false,
      },
    },
  },
  required: ["concerning", "documentType", "verdict", "bullets"],
  additionalProperties: false,
} as const;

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
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });

  const truncationNote = truncated
    ? "\n\n[Note: the document was truncated at the extraction size limit — analyze what is present.]"
    : "";

  try {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      output_config: {
        format: { type: "json_schema", schema: RESULT_SCHEMA },
      },
      messages: [
        {
          role: "user",
          content: `Page title: ${title}\nURL: ${url}\n\nDocument text:\n\n${text}${truncationNote}`,
        },
      ],
    });

    const textBlock = response.content.find((b) => b.type === "text");
    if (!textBlock || response.stop_reason === "refusal") {
      return {
        ok: false,
        error: "api_error",
        message: "The model returned no analysis for this document.",
      };
    }

    const result = sanitize(JSON.parse(textBlock.text) as AnalysisResult);
    return { ok: true, result, fromCache: false, analyzedAt: Date.now() };
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      return {
        ok: false,
        error: "auth_error",
        message: "The API key was rejected. Check it in unveil.ai settings.",
      };
    }
    if (err instanceof Anthropic.RateLimitError) {
      return {
        ok: false,
        error: "rate_limited",
        message: "Rate limited by the API. Try again in a minute.",
      };
    }
    if (err instanceof Anthropic.APIConnectionError) {
      return {
        ok: false,
        error: "network_error",
        message: "Couldn’t reach the Claude API. Check your connection.",
      };
    }
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: "api_error", message };
  }
}
