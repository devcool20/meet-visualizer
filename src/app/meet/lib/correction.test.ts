import { expect, it } from "vitest";
import { correctedQuestion } from "./correction";

it("recovers the new subject when the last turn failed or was unrelated", () => {
  expect(correctedQuestion("Not Arendra Modi. Narendra Modi.", ["Show an invoice"])).toBe("Who is Narendra Modi?");
  expect(correctedQuestion("not Arvind Modi Narendra Modi", [])).toBe("Who is Narendra Modi?");
});

it("keeps the original question when correcting a name", () => {
  expect(correctedQuestion("Not Arvind Modi, Narendra Modi", ["Something else","Where was Arvind Modi born? | Unknown"]))
    .toBe("Where was Narendra Modi born?");
  expect(correctedQuestion("Not only profit, show revenue", [])).toBeNull();
  expect(correctedQuestion("What about him?", [])).toBeNull();
});
