import type { CardSpec } from "@stash/card-spec";
export function roomSamples(): CardSpec[] {
  return [
    {
      v: 1,
      id: "room-example-metric",
      revision: 1,
      title: "Prototype build",
      subtitle: "Prepared example · Build brief",
      blocks: [
        {
          kind: "metric_row",
          items: [
            { label: "Fabrication window", value: "9 days", emphasis: true },
            { label: "Previous", value: "14 days" },
          ],
        },
        { kind: "text", paragraphs: ["The revised window includes assembly and a fit check."] },
      ],
    },
    {
      v: 1,
      id: "room-example-visual",
      revision: 1,
      title: "Listening, made visible",
      subtitle: "Prepared example · Instrument study",
      blocks: [
        {
          kind: "image",
          url: new URL("/signal/listening-horn.svg", location.origin).href,
          alt: "Violet listening horn illustration",
        },
        { kind: "text", paragraphs: ["An acoustic study for the Stash Live instrument collection."] },
      ],
    },
    {
      v: 1,
      id: "room-example-note",
      revision: 1,
      title: "Before the next review",
      subtitle: "Prepared example · Working notes",
      blocks: [
        {
          kind: "bullets",
          items: [
            "Check the fit after assembly.",
            "Record the changes together.",
            "Agree on the next build window.",
          ],
        },
      ],
    },
  ];
}
