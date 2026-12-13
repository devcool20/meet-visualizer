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
