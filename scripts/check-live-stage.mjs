// Run alongside Vite and a local engine with real generation enabled.
import assert from "node:assert/strict";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.STASH_PREVIEW_URL ?? "http://127.0.0.1:5173";
const browser = await chromium.launch({
  channel: "chrome",
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
  ],
});
try {
  const clients = await Promise.all(
    [
      [1440, 900],
      [390, 844],
    ].map(([width, height]) =>
      browser.newContext({
        viewport: { width, height },
        permissions: ["camera", "microphone"],
      }),
    ),
  );
  const [host, guest] = await Promise.all(
    clients.map(async (context) => {
      await context.addInitScript(() => {
        class TestRecognition extends EventTarget {
          start() {
            window.recognition = this;
          }
          stop() {
            queueMicrotask(() => this.onend?.());
          }
          abort() {
            this.stop();
          }
        }
        window.SpeechRecognition = TestRecognition;
        window.detectors = {};
        window.Worker = new Proxy(window.Worker, {
          construct(target, args) {
            const worker = new target(...args);
            if (!String(args[0]).includes("hand.worker")) return worker;
            const post = worker.postMessage.bind(worker);
            worker.postMessage = (data, ...rest) => {
              if (data.type === "init")
                window.detectors[data.face ? "face" : "hand"] = { worker };
              post(data, ...rest);
            };
            worker.addEventListener("message", (event) => {
              const entry = Object.values(window.detectors).find(
                (entry) => entry.worker === worker,
              );
              if (event.data.type === "ready") entry.ready = true;
              else if (event.isTrusted && entry.injected)
                event.stopImmediatePropagation();
              else if (
                event.isTrusted &&
                ["hand", "faces"].includes(event.data.type)
              )
                entry.frame = true;
            });
            return worker;
          },
        });
      });
      return context.newPage();
    }),
  );
  const errors = [];
  for (const page of [host, guest])
    page.on("pageerror", (error) => errors.push(error.message));
  await host.goto(base + "/meet");
  await host.getByRole("button", { name: "New meeting", exact: true }).click();
  await host.getByPlaceholder("How others will see you").fill("Asha");
  await host
    .getByRole("button", { name: "Start meeting", exact: true })
    .click();
  await host.locator('.native-lead video[data-camera="self"]').waitFor();
  assert.equal(
    await host
      .locator(".native-lead video")
      .evaluate((v) => getComputedStyle(v).transform),
    "matrix(-1, 0, 0, 1, 0, 0)",
  );
  await guest.goto(host.url().split("?")[0]);
  await guest.getByPlaceholder("How others will see you").fill("Robin");
  await guest.getByRole("button", { name: "Join now", exact: true }).click();
  for (const page of [host, guest]) {
    await page.waitForFunction(
      () =>
        document.querySelector('.native-lead video[data-camera="peer"]')
          ?.readyState >= 2,
    );
    assert(
      await page.locator(".native-lead video").evaluate((v) => {
        const r = v.getBoundingClientRect();
        return (
          r.left === 0 &&
          r.top === 0 &&
          r.width === innerWidth &&
          r.height === innerHeight &&
          getComputedStyle(v).transform === "none"
        );
      }),
    );
  }
  await host.waitForFunction(() => window.detectors.hand?.frame, undefined, {
    timeout: 25000,
  });
  await host.keyboard.press("Shift+Tab");
  assert.equal(await host.evaluate(() => !!window.recognition), false);
  await host.keyboard.press("Shift");
  await host.waitForFunction(() => !!window.recognition);
  await host.evaluate(() =>
    window.recognition.onresult({
      results: [{ isFinal: true, 0: { transcript: "Ginkgo biloba" } }],
    }),
  );
  const shared = guest.locator(".stage-fact-position");
  await shared
    .getByRole("heading", { name: /Ginkgo/i })
    .waitFor({ timeout: 26000 });
  assert.equal(await shared.getByRole("button").count(), 0);
  await guest.waitForFunction(() => window.detectors.face?.frame, undefined, {
    timeout: 25000,
  });
  const own = host.locator(".stage-fact-position");
  const before = await shared.evaluate((el) => el.style.left);
  await host.evaluate(() => {
    const layer = document
      .querySelector(".room-card-layer")
      .getBoundingClientRect();
    const card = document
      .querySelector(".stage-fact-position")
      .getBoundingClientRect();
    window.testPoint = {
      x: 1 - (card.x + card.width / 2 - layer.x) / layer.width,
      y: (card.y + card.height / 2 - layer.y) / layer.height,
    };
    window.emitHand = (dx, closed = true) => {
      const entry = window.detectors.hand;
      entry.injected = true;
      const point = { x: window.testPoint.x + dx, y: window.testPoint.y };
      const points = Array.from({ length: 21 }, () => ({ ...point }));
      points[0].y += 0.16;
      points[4].x += closed ? 0.003 : 0.12;
      entry.worker.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "hand", hands: [points], labels: ["Right"] },
        }),
      );
    };
    window.emitHand(0, false);
    window.emitHand(0);
  });
  await host.locator(".room-finger-traces").waitFor();
  await host.evaluate(() =>
    window.detectors.hand.worker.dispatchEvent(
      new MessageEvent("message", { data: { type: "hand", hands: [] } }),
    ),
  );
  await host.evaluate(() => window.emitHand(0.18));
  await host.evaluate(() => window.emitHand(0.18, false));
  await guest.waitForFunction(
    (value) =>
      document.querySelector(".stage-fact-position").style.left !== value,
    before,
  );
  const remoteCard = await shared.boundingBox();
  for (const page of [host, guest]) {
    assert(
      await page.locator(".stage-fact-position").evaluate((card) => {
        const r = card.getBoundingClientRect();
        const dock = document
          .querySelector(".room-controls")
          .getBoundingClientRect();
        const header = document
          .querySelector(".live-room-header")
          .getBoundingClientRect();
        return (
          r.top >= header.bottom &&
          r.bottom <= dock.top &&
          card.clientWidth === card.scrollWidth
        );
      }),
    );
    if (process.env.STASH_CAPTURE_DIR)
      await page.screenshot({
        path: path.join(
          process.env.STASH_CAPTURE_DIR,
          page === host ? "stage-desktop.png" : "stage-mobile.png",
        ),
      });
  }
  await guest.evaluate((rect) => {
    const video = document.querySelector(".native-lead video");
    const tile = video.getBoundingClientRect(),
      scale = Math.max(
        tile.width / video.videoWidth,
        tile.height / video.videoHeight,
      );
    const w = video.videoWidth * scale,
      h = video.videoHeight * scale;
    const entry = window.detectors.face;
    entry.injected = true;
    entry.worker.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: "faces",
          boxes: [
            {
              x: (rect.x - tile.left - (tile.width - w) / 2) / w,
              y: (rect.y - tile.top - (tile.height - h) / 2) / h,
              w: rect.width / w,
              h: rect.height / h,
            },
          ],
        },
      }),
    );
  }, remoteCard);
  assert.equal(await shared.getAttribute("data-face-covered"), "true");
  assert.equal(await own.getAttribute("data-face-covered"), "false");
  await guest.waitForTimeout(500);
  await guest.evaluate(() =>
    window.detectors.face.worker.dispatchEvent(
      new MessageEvent("message", { data: { type: "faces", boxes: [] } }),
    ),
  );
  assert.equal(await shared.getAttribute("data-face-covered"), "false");
  const landing = await clients[0].newPage();
  await landing.goto(base);
  await landing.getByRole("button", { name: "Show shared card step" }).click();
  await landing.locator(".tour-card .stage-fact").waitFor();
  assert.equal(await landing.locator(".idea-garden .garden-bird").count(), 0);
  assert.equal(await landing.locator(".juggle-ball").count(), 3);
  if (process.env.STASH_CAPTURE_DIR)
    await landing
      .locator(".idea-garden")
      .screenshot({
        path: path.join(process.env.STASH_CAPTURE_DIR, "stage-preview.png"),
      });
  assert.deepEqual(errors, []);
  console.log(
    "Edge-to-edge video, local mirror, Shift, live card, both workers, pinch relay and local face clearance passed.",
  );
} finally {
  await browser.close();
}
