/** Sample documents shared by unit and browser tests. */

export const ARBITRATION =
  "You agree that any dispute will be resolved by binding arbitration and you waive your right to a jury trial.";
export const SHARING =
  "We may share your personal information with third parties for their own marketing purposes.";

const CLAUSES = [
  "These terms of service are an agreement between you and us.",
  "Our privacy policy explains how we collect personal data when you use our service.",
  SHARING,
  ARBITRATION,
  "You also waive any right to take part in a class action.",
  "Limitation of liability: we are not responsible for your losses.",
  "The intellectual property in the service belongs to us.",
  "We may suspend your account, and termination takes effect at once.",
  "You will indemnify us against claims. The governing law is that of our home jurisdiction.",
  "The service comes without warranty of any kind.",
];

export function legalText(minChars: number): string {
  const text = CLAUSES.join(" ");
  return Array(Math.ceil(minChars / text.length)).fill(text).join("\n");
}

export const modelAnswer = {
  isLegalDocument: true,
  documentType: "terms of service",
  verdict: "You give up some ways to challenge the company, and your data can be shared.",
  findings: [
    {
      severity: "notable",
      title: "Accounts can be suspended",
      text: "Your account can be closed immediately.",
      quote: "We may suspend your account, and termination takes effect at once.",
    },
    {
      severity: "concerning",
      title: "Disputes go to arbitration",
      text: "You can’t take the company to court or have a jury decide.",
      quote: ARBITRATION,
    },
    {
      severity: "concerning",
      title: "Your data goes to marketers",
      text: "Other companies can use your information to advertise to you.",
      quote: SHARING,
    },
  ],
};

export function geminiBody(answer: unknown, finishReason = "STOP") {
  const text = typeof answer === "string" ? answer : JSON.stringify(answer);
  return { candidates: [{ content: { parts: [{ text }] }, finishReason }] };
}
