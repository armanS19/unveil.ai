// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  detectLegalPage,
  detectTextShape,
  findAgreeButton,
  matchesLegalUrl,
  mightBeLegalPage,
} from "../../src/content/detect";
import { legalText } from "../legal-text";

const button = document.createElement("button");

describe("matchesLegalUrl", () => {
  it.each([
    "https://example.com/terms",
    "https://example.com/legal/terms_of_service",
    "https://example.com/TermsOfService",
    "https://example.com/termsofservice",
    "https://example.com/privacypolicy.html",
    "https://policies.google.com/technologies",
    "https://example.com/view?page=terms",
    "https://example.com/#/privacy",
  ])("matches %s", (url) => expect(matchesLegalUrl(url)).toBe(true));

  it.each([
    "https://example.com/",
    "https://example.com/search?q=privacy+policy",
    "https://www.privacy.com/pricing",
    "https://example.com/blog/determination",
    "https://example.com/help#terms",
  ])("ignores %s", (url) => expect(matchesLegalUrl(url)).toBe(false));
});

describe("detectTextShape", () => {
  it("grades by length and vocabulary", () => {
    expect(detectTextShape("Welcome to our shop. ".repeat(500))).toBe("none");
    expect(detectTextShape(legalText(500).slice(0, 1000))).toBe("none");
    expect(detectTextShape(legalText(1_300))).toBe("weak");
    expect(detectTextShape(legalText(12_000))).toBe("strong");
  });

  it("does not mistake an article about privacy law for a policy", () => {
    const article =
      "The regulation defines personal data and personal information. A privacy policy must name third parties. Courts have considered arbitration, class action suits, governing law, jurisdiction, termination, data protection, cookies, the GDPR and the CCPA. ";
    expect(detectTextShape(article.repeat(60))).toBe("none");
    // Guides speak to the reader too, so "you" and "we" prove nothing.
    expect(detectTextShape(`We explain what you need to know. ${article}`.repeat(60))).toBe("none");
  });

  it("recognizes a contract that never says you or we", () => {
    const contract =
      "This Agreement governs the User's access. Termination, governing law, jurisdiction, arbitration, intellectual property, limitation of liability, warranties, disclaimers, data protection and personal data are covered below. User must indemnify the Company. ";
    expect(detectTextShape(contract.repeat(60))).toBe("strong");
  });
});

describe("detectLegalPage", () => {
  beforeEach(() => {
    document.title = "";
    document.body.innerHTML = "";
    history.replaceState({}, "", "/");
  });

  it("detects a long legal document with no help from the URL", () => {
    expect(detectLegalPage(legalText(12_000), null).detected).toBe(true);
  });

  it("detects a short document when the URL or heading backs it up", () => {
    const text = legalText(1_300);
    expect(detectLegalPage(text, null).detected).toBe(false);
    document.body.innerHTML = "<h1>Privacy Notice</h1>";
    expect(detectLegalPage(text, null).detected).toBe(true);
    document.body.innerHTML = "";
    history.replaceState({}, "", "/terms");
    expect(detectLegalPage(text, null).detected).toBe(true);
  });

  it("never fires without legal text, whatever the URL and buttons say", () => {
    history.replaceState({}, "", "/privacy/settings");
    document.title = "Privacy policy";
    const signals = detectLegalPage("Manage your account.", button);
    expect(signals.score).toBeGreaterThanOrEqual(3);
    expect(signals.detected).toBe(false);
  });
});

describe("findAgreeButton", () => {
  beforeEach(() => {
    const box = { width: 100, height: 30 } as DOMRect;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(box);
  });

  it.each(["I agree", "Accept", "Accept the terms", "Agree to terms and continue"])(
    "finds %s",
    (label) => {
      document.body.innerHTML = `<button>Cancel</button><button id="x">${label}</button>`;
      expect(findAgreeButton()?.id).toBe("x");
    },
  );

  it.each(["Accept all", "Accept cookies", "Accept only necessary", "Disagree", "Submit"])(
    "ignores %s",
    (label) => {
      document.body.innerHTML = `<button>${label}</button>`;
      expect(findAgreeButton()).toBeNull();
    },
  );
});

it("mightBeLegalPage lets ordinary pages skip extraction", () => {
  expect(mightBeLegalPage("News and weather. ".repeat(500))).toBe(false);
  expect(mightBeLegalPage(legalText(1_300))).toBe(true);
  const inlineScript = "window.data = 1;".repeat(20_000);
  expect(mightBeLegalPage(inlineScript + legalText(1_300))).toBe(true);
});
