import { createParser } from "@openuidev/react-lang";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildOpenUIAnswerProgram } from "./fromCardSpec";
import { orumiLibrary } from "./library";
import { OrumiOpenUIRenderer } from "./OrumiOpenUIRenderer";
import spec from "./orumi.spec.json";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: ReturnType<typeof createRoot>[] = [];
afterEach(() => {
  act(() => roots.forEach((r) => r.unmount()));
  roots.length = 0;
  document.body.replaceChildren();
});

describe("Orumi OpenUI library & renderer", () => {
  it("parses compiled OpenUI Lang answer programs with zero errors", () => {
    const parser = createParser(orumiLibrary.toJSONSchema(), "AnswerStack");
    const program = buildOpenUIAnswerProgram({
      mode: "studio",
      eyebrow: "Quarterly review",
      visibility: "private",
      card: {
        v: 1,
        id: "c1",
        revision: 1,
        title: "Q3 revenue",
        blocks: [
          {
            kind: "metric_row",
            items: [{ label: "Total", value: "$154k", delta: { value: "+45%", direction: "up" }, emphasis: true }],
          },
          { kind: "bullets", items: ["Jul: $42k", "Sep: $61k"] },
        ],
      },
      sources: [{ label: "Q3 report.pdf", location: "Page 2" }],
      followUps: ["Compare operating losses"],
    });

    const parsed = parser.parse(program);
    expect(parsed.root).not.toBeNull();
    expect(parsed.meta.incomplete).toBe(false);
    expect(parsed.meta.errors).toEqual([]);
    expect(parsed.meta.unresolved).toEqual([]);
    expect(parsed.meta.orphaned).toEqual([]);
    expect(spec.root).toBe("AnswerStack");
  });

  it("renders AnswerStack via OpenUI Renderer and fires follow-up actions", async () => {
    const onFollowUp = vi.fn();
    const program = buildOpenUIAnswerProgram({
      mode: "studio",
      eyebrow: "Demo",
      visibility: "room",
      card: {
        v: 1,
        id: "c2",
        revision: 1,
        title: "Operating margins",
        blocks: [{ kind: "text", paragraphs: ["Gross margin rose to 68%."] }],
      },
      sources: [{ label: "Board deck.pdf", location: "Slide 4" }],
      followUps: ["Show revenue trend"],
    });

    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    roots.push(root);

    await act(async () => {
      root.render(<OrumiOpenUIRenderer program={program} onFollowUp={onFollowUp} />);
    });

    expect(container.textContent).toContain("Operating margins");
    expect(container.textContent).toContain("Gross margin rose to 68%.");
    expect(container.textContent).toContain("Board deck.pdf");
    expect(container.textContent).toContain("Shared stage");

    const chip = container.querySelector<HTMLButtonElement>(".ou-followup-chip");
    expect(chip?.textContent).toContain("Show revenue trend");
    await act(async () => {
      chip?.click();
    });
    expect(onFollowUp).toHaveBeenCalledWith("Show revenue trend");
  });
});
