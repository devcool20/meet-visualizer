import assert from "node:assert/strict";
import { chromium } from "playwright";
import path from "node:path";
import os from "node:os";

const browser = await chromium.launch({ channel: "chrome" });
const base = process.env.STASH_PREVIEW_URL ?? "http://127.0.0.1:5173";
try {
  await Promise.all([390, 1366, 768].map(async width => {
    const reduced = width === 768;
    const page = await browser.newPage({ viewport:{width,height:width===1366?680:844},
      colorScheme:width===390?"light":"dark", reducedMotion:reduced?"reduce":"no-preference" });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const shot = name => page.screenshot({path:path.join(os.tmpdir(), "orumi-"+name+width+".jpg"),quality:75});
    await page.goto(base);
    await page.locator(".sky-hero").waitFor();
    await page.waitForTimeout(1200);
    await shot("hero");
    assert.ok((await page.locator(".demo-frame").boundingBox()).y >= page.viewportSize().height);
    await page.getByText("Try the demo",{exact:true}).click();
    await page.locator(".demo-stage").evaluate(el=>el.scrollIntoView({behavior:"instant",block:"center"}));
    await page.waitForTimeout(800);
    if (!reduced) {
      await page.keyboard.press("Shift");
      await page.locator(".mira-speech span").first().waitFor({timeout:4500});
      await shot("speaking");
      await page.keyboard.press("Shift");
    }
    await page.locator(".chart-insight").waitFor({timeout:4500});
    await page.waitForTimeout(750);
    await shot("demo");
    assert.equal(await page.locator(".demo-stage article").count(),2);
    await page.locator(".field-type").evaluate(el=>el.scrollIntoView({behavior:"instant"}));
    await page.waitForTimeout(950);
    await shot("footer");
    assert.deepEqual(errors, []);
    await page.close();
  }));
} finally { await browser.close(); }
