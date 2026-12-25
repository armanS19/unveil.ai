import { describe, expect, it } from "vitest";
import { parseAnalysis } from "../../src/background/parse";
import { ARBITRATION, legalText, modelAnswer } from "../legal-text";

const DOC = legalText(1_000);
const parse = (answer: unknown) => parseAnalysis(JSON.stringify(answer), DOC);
const [finding] = modelAnswer.findings;

describe("parseAnalysis", () => {
  it("puts concerning findings first", () => {
    expect(parse(modelAnswer)?.findings.map((f) => f.severity)).toEqual([
      "concerning",
      "concerning",
      "notable",
    ]);
  });

  it.each([
    ["not JSON", "Sure! Here is"],
    ["cut-off JSON", JSON.stringify(modelAnswer).slice(0, 80)],
    ["null", "null"],
    ["an array", "[]"],
  ])("rejects %s", (_name, json) => expect(parseAnalysis(json, DOC)).toBeNull());

  it("rejects answers that would otherwise read as a clean bill of health", () => {
    expect(parse({ isLegalDocument: true, documentType: "terms", verdict: "" })).toBeNull();
    expect(parse({ ...modelAnswer, findings: "none" })).toBeNull();
    expect(parse({ ...modelAnswer, findings: [{ severity: "concerning" }, null, 7] })).toBeNull();
    expect(parse({ findings: [] })).toBeNull();
  });

  it("accepts a genuinely clean document", () => {
    expect(parse({ ...modelAnswer, findings: [] })?.findings).toEqual([]);
  });

  it("keeps findings even if the model says it isn't a legal document", () => {
    expect(parse({ ...modelAnswer, isLegalDocument: false })?.isLegalDocument).toBe(true);
  });

  it("keeps a quote only if the document really says it", () => {
    const quoteOf = (quote: unknown) => parse({ ...modelAnswer, findings: [{ ...finding, quote }] })?.findings[0]?.quote;
    expect(quoteOf(ARBITRATION)).toBe(ARBITRATION);
    expect(quoteOf(`“${ARBITRATION.toUpperCase().replace(/ /g, "\n ")}”`)).toBeTruthy();
    expect(quoteOf("You will hand over your firstborn child.")).toBeNull();
    expect(quoteOf("you")).toBeNull();
    expect(quoteOf(undefined)).toBeNull();
  });

  it("caps the list and tolerates odd fields", () => {
    const many = parse({ ...modelAnswer, documentType: 5, findings: Array(9).fill({ text: "x", severity: "??" }) });
    expect(many?.findings).toHaveLength(5);
    expect(many?.findings[0]).toEqual({ severity: "notable", title: "x", text: "x", quote: null });
    expect(many?.documentType).toBe("document");
  });
});
