// Editorial metadata for published build examples. Only use the official
// project covers, never generated lookalikes or an image of the author.
const projects = [
  {slug:"abyss", name:"Abyss", tags:/abyss|jellyfish|reef|game/i, detail:"a game set in a living reef"},
  {slug:"moon-garden", name:"Moon Garden", tags:/garden|flower|crank/i, detail:"an interactive garden that blooms as you turn a crank"},
  {slug:"strata", name:"Strata", tags:/strata|film|data cent|proton/i, detail:"a 3D journey from a proton to a data center"},
];
export function showcaseExample(version:string|undefined, request:string, history:string[]) {
  if (version?.toLowerCase().replace(/[- ]/g,"") !== "gpt6.3") return;
  const named = projects.find(p=>p.tags.test(request));
  if (!named && /\b(?:report|spreadsheet|dashboard|website|python|logo|music|article|research|essay|code snippet)\b/i.test(request)) return;
  const project = named ?? projects.find(p=>!history.some(line=>line.includes(p.name))) ?? projects[0];
  const url = "https://developers.openai.com/showcase/"+project.slug;
  return {url, image:url+"/cover.webp", title:"GPT-6.3 Astra | "+project.name,
    caption:project.name+", "+project.detail+". Built with GPT-6.3 Astra."};
}
