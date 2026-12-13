import { afterEach, expect, it, vi } from "vitest";
import { publicFact, liveFact, searchPublicWeb, unsupportedCount } from "../generation/web-search.js";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("routes public facts to search but excludes internal prompts", () => {
  expect(publicFact("How many children does the actor have?")).toBe(true);
  expect(liveFact.test("How many children?")).toBe(true);
  expect(publicFact("What is our latest report?")).toBe(false);
  expect(publicFact("Read my uploaded document")).toBe(false);
});

it("rejects unsupported negatives and contradictory counts", () => {
  const q = "How many children does the actor have?";
  expect(unsupportedCount(q, "He has no children", "A film actor")).toBe(true);
  expect(unsupportedCount(q, "He has no children", "His daughter")).toBe(true);
  expect(unsupportedCount(q, "Two children", "| Children | 1 |")).toBe(true);
  expect(unsupportedCount(q, "One child", "| Children | 1 |")).toBe(false);
});

it("uses only HTTPS citation excerpts, never generated prose", async () => {
  vi.stubEnv("OPENROUTER_API_KEY", "test");
  const annotations = ["https://example.org/a", "javascript:alert(1)", "http://example.org"]
    .map(url => ({ url_citation: { url, content: "Evidence" } }));
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({choices:[{message:{content:"Guess", annotations}}]})));
  expect(await searchPublicWeb("test", 1200)).toEqual([
    expect.objectContaining({ extract: "Evidence", pageUrl: "https://example.org/a" }),
  ]);
});
