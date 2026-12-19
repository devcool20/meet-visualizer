import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { RoomCard } from "./RoomCard";
import type { CardSpec } from "@stash/card-spec";

it("shows the question and complete body with evidence only for a verifiable claim",()=>{
  const card:CardSpec={v:1,id:"example",revision:1,title:"Hidden title",blocks:[
    {kind:"text",paragraphs:["Here is the first sentence. Here is the second.","An additional detail."]},
    {kind:"status_list",rows:[{state:"info",text:"Source: Report"}]}
  ]};
  const render=()=>renderToStaticMarkup(<RoomCard onAir card={card} prompt="What changed?" />);
  const html=render();
  expect(html).toContain("What changed?");
  expect(html).toContain("Here is the second.");
  expect(html).toContain("An additional detail.");
  expect(html).not.toContain("Hidden title");
  expect(html).not.toContain("Source:");
  card.blocks.unshift({kind:"metric_row",items:[{label:"Growth",value:"15%"}]});
  expect(render()).toContain("Source: Report");
});

it("keeps all distinct identity facts and removes the repeated subject", () => {
  const card: CardSpec = { v: 1, id: "profile", revision: 1, title: "Hardik Pandya", blocks: [
    { kind: "text", paragraphs: ["Hardik Pandya is an Indian international cricketer known for his all-round skills as a right-handed batter."] },
    { kind: "bullets", items: ["Born on 11 October 1993", "All-rounder", "Right-handed bat", "India", "Extra"] },
  ] };
  const html = renderToStaticMarkup(<RoomCard onAir card={card} prompt="Who is Hardik Pandya? Hardik Pandya." />);
  expect(html).toContain("<h3>Who is Hardik Pandya?</h3>");
  expect(html.match(/<li>/g)).toHaveLength(7);
  expect(html).toContain("Indian cricketer");
  expect(html).toContain("Born 11 October 1993");
  expect(html).toContain("right-handed batter");
  expect(html).not.toMatch(/known for|Pandya is/);
});
