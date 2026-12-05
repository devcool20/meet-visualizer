// Start Vite, then run node scripts/check-hero-motion.mjs with Chrome installed.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.STASH_PREVIEW_URL || "http://127.0.0.1:5173";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const metric = {
  v: 1,
  id: "typesetting",
  revision: 1,
  title: "M1301 Infantry Squad Vehicle",
  blocks: [
    { kind: "image", url: new URL("/signal/listening-horn.svg", base).href },
    { kind: "metric_row", items: [{ label: "Capacity", value: "9 soldiers" }] },
    {
      kind: "status_list",
      rows: [
        {
          state: "info",
          text: "Source: Wikipedia · M1301 Infantry Squad Vehicle",
        },
      ],
    },
  ],
};
let response = metric;
await page.route("**/api/demo/generate-card", (route) =>
  route.fulfill({ json: { card: response } }),
);
try {
  for (const [width, height] of [
    [1920, 900],
    [1536, 710],
    [1366, 768],
    [1280, 720],
    [900, 720],
    [768, 1024],
    [390, 844],
    [320, 680],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto(base);
    await page.locator(".botanical-proof").waitFor();
    await page.getByRole("button", { name: "Try an example" }).click();
    const result = page.getByRole("article", { name: "Generated answer" });
    await result.waitFor();
    if (width === 1920) {
      await page.waitForFunction(() => {
        const sheet = document.querySelector(".receiving-sheet");
        const developed = parseFloat(
          sheet.style.getPropertyValue("--developed"),
        );
        const canvas = document.querySelector(".signal-particles");
        return (
          developed > 0 &&
          developed < sheet.clientWidth &&
          getComputedStyle(
            document.querySelector(".press-answer"),
          ).maskImage.includes("ink-edge.png") &&
          canvas
            .getContext("2d")
            .getImageData(0, 0, canvas.width, canvas.height)
            .data.some((n, i) => i % 4 === 3 && n > 0)
        );
      });
    }
    await page.waitForFunction(
      () => !document.querySelector(".printing-bed").dataset.printing,
    );
    const checks = await page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      const sheet = box(".receiving-sheet"),
        controls = box(".listening-controls"),
        title = box(".press-answer h3");
      const figure = box(".listening-plate"),
        heading = document.querySelector(".press-answer h3");
      return {
        figureTop: figure.top,
        figureBottom: figure.bottom,
        headerBottom: box(".sr-header").bottom,
        scrollY,
        clearance: controls.top - sheet.bottom,
        contentWidth: document.documentElement.scrollWidth,
        fullTitle:
          heading.scrollHeight <= heading.clientHeight + 1 &&
          heading.scrollWidth <= heading.clientWidth + 1,
        fits:
          figure.top >= box(".sr-header").bottom &&
          figure.bottom <= innerHeight,
        titleWidth: title.width,
        paperWidth: sheet.width,
        intrinsicImage:
          document.querySelector(".press-fact img").naturalWidth > 0,
      };
    });
    assert(
      checks.clearance >= 12 && checks.fullTitle && checks.intrinsicImage,
      JSON.stringify({ width, checks }),
    );
    assert(
      checks.contentWidth <= width &&
        checks.titleWidth >= checks.paperWidth - 32,
      JSON.stringify({ width, checks }),
    );
    if (width >= 1280) assert(checks.fits, JSON.stringify({ width, checks }));
    console.log(
      width +
        " × " +
        height +
        ", clearance " +
        Math.round(checks.clearance) +
        "px",
    );
  }

  await page.emulateMedia({ reducedMotion: "reduce" });
  response = {
    ...metric,
    blocks: [
      { kind: "image", url: new URL("/missing-fixture-image.png", base).href },
      {
        kind: "text",
        paragraphs: [
          "One observation, printed on the sheet. A second sentence stays in the full card.",
        ],
      },
    ],
  };
  await page.getByLabel("Or type a thought").fill("Show the text version");
  await page.getByRole("button", { name: "Send thought" }).click();
  await page
    .getByText("One observation, printed on the sheet.", { exact: true })
    .waitFor();
  assert.equal(await page.locator(".press-fact img").count(), 0);
  assert.equal(await page.locator("[data-printing=true]").count(), 0);
  assert.equal(await page.locator(".hero-messenger").isVisible(), false);

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(base);
  await page.locator('.hero-messenger[data-active="true"]').waitFor();
  // Follow the rendered SVG at every frame through both passes and deliveries.
  const flight = await page.evaluate(async () => {
    const bird = document.querySelector(".courier-bird"),
      letter = document.querySelector(".dropped-mail");
    const blocked = [".sr-header", ".sr-hero-copy", ".listening-plate"].map(
      (s) => document.querySelector(s),
    );
    const sides = new Set();
    let wrongWay = 0,
      collisions = 0,
      turnsInView = 0,
      prev = null,
      carrying = true,
      dropsAttached = true;
    const until = performance.now() + 38000;
    while (performance.now() < until && sides.size < 2) {
      await new Promise(requestAnimationFrame);
      const b = bird.getBoundingClientRect(),
        matrix = new DOMMatrix(getComputedStyle(bird).transform);
      const facing = Math.sign(matrix.a),
        x = b.x + b.width / 2;
      if (
        prev &&
        x > 32 &&
        x < innerWidth - 32 &&
        Math.abs(x - prev.x) > 0.1 &&
        Math.sign(x - prev.x) !== facing
      )
        wrongWay++;
      if (prev && prev.facing !== facing && b.right > 0 && b.left < innerWidth)
        turnsInView++;
      for (const element of blocked) {
        const r = element.getBoundingClientRect();
        if (
          b.left < r.right &&
          b.right > r.left &&
          b.top < r.bottom &&
          b.bottom > r.top
        )
          collisions++;
      }
      if (carrying && bird.dataset.carrying === "false") {
        const l = letter.getBoundingClientRect(),
          lx = l.x + l.width / 2;
        sides.add(lx < innerWidth / 2 ? "left" : "right");
        const beak = new DOMPoint(0, 0).matrixTransform(
          bird.querySelector(".carried-mail").getScreenCTM(),
        );
        if (
          Math.min(lx, innerWidth - lx) > 25 ||
          Math.hypot(beak.x - lx, beak.y - l.y) > 4
        )
          dropsAttached = false;
      }
      prev = { x, facing };
      carrying = bird.dataset.carrying !== "false";
    }
    return {
      sides: [...sides].sort(),
      wrongWay,
      collisions,
      turnsInView,
      dropsAttached,
    };
  });
  assert.deepEqual(flight, {
    sides: ["left", "right"],
    wrongWay: 0,
    collisions: 0,
    turnsInView: 0,
    dropsAttached: true,
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  let release;
  const delayedResponse = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/api/demo/generate-card", async (route) => {
    await delayedResponse;
    await route.fulfill({ json: { card: metric } });
  });
  const submitted = page.waitForRequest("**/api/demo/generate-card");
  await page.getByRole("button", { name: "Try an example" }).click();
  await submitted;
  await page.clock.fastForward(25_000);
  assert.match(
    await page.locator(".listening-status").innerText(),
    /Still waiting/,
  );
  release();
  await page.getByRole("heading", { name: metric.title }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Both directions, safe lanes, envelope transfers, failed image and reduced motion passed.",
  );
} finally {
  await browser.close();
}
