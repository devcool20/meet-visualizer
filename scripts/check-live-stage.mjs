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
          start(track) {
            this.track = track;
            window.recognition = this;
            queueMicrotask(() => this.onstart?.());
          }
          stop() {
            if (this.finalize) {
              setTimeout(() => {
                this.onresult?.({ results: [this.finalize] });
                this.onend?.();
              }, 450);
            } else queueMicrotask(() => this.onend?.());
          }
          abort() {
            this.stop();
          }
        }
        window.SpeechRecognition = TestRecognition;
        window.detectors = {};
        window.WebSocket = new Proxy(window.WebSocket, {
          construct(target, args) {
            const socket = new target(...args);
            if (String(args[0]).includes("/ws/meeting"))
              window.meetingSocket = socket;
            return socket;
          },
        });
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
    page.on("pageerror", (error) => {
      errors.push(error.message);
      console.error(error.stack);
    });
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
  await host.getByRole("button", { name: "More meeting controls" }).click();
  await host.getByLabel("Names to recognize").fill("Ritik");
  await host.keyboard.press("Escape");
  await host.getByLabel("Names to recognize").waitFor({ state: "hidden" });
  await host.keyboard.press("Shift+Tab");
  assert.equal(await host.evaluate(() => !!window.recognition), false);
  await host.keyboard.press("Shift");
  await host.waitForFunction(() => !!window.recognition);
  assert.equal(await host.evaluate(() => window.recognition.lang), "en-IN");
  assert.equal(await host.evaluate(() => window.recognition.track === undefined), true);
  await host.evaluate(() => window.recognition.onerror({ error: "audio-capture" }));
  await host.waitForFunction(() => window.recognition.track?.kind === "audio");
  let heldRequest;
  await host.route("**/api/demo/generate-card", route => { heldRequest = route; });
  await host.evaluate(() => {
    window.recognition.onresult({
      results: [{
        isFinal: true,
        length: 2,
        0: { transcript: "rhythmic", confidence: 0.35 },
        1: { transcript: "Ritik", confidence: 0.3 },
      }],
    });
    window.recognition.onspeechend();
  });
  await host.waitForTimeout(430);
  await host.keyboard.press("Shift");
  await host.getByText("Double-tap Shift to cancel.", { exact: true }).waitFor();
  for (let i = 0; !heldRequest && i < 40; i++) await host.waitForTimeout(20);
  assert(heldRequest, "Voice should request a card without confirmation");
  assert.equal(heldRequest.request().postDataJSON().transcript, "Ritik");
  assert.equal(await host.getByLabel("Check what we heard").count(), 0);
  const canceled = host.waitForEvent("requestfailed", request => request.url().includes("/generate-card"));
  await host.keyboard.press("Shift");
  await canceled;
  await heldRequest.abort().catch(() => {});
  await host.unroute("**/api/demo/generate-card");
  assert.equal(await guest.locator(".stage-fact-position").count(), 0);
  await host.waitForTimeout(430);
  await host.keyboard.press("Shift");
  await host.evaluate(() => {
    window.firstRecognizer = window.recognition;
    window.recognition.onresult({
      results: [{ isFinal: true, 0: { transcript: "Ginkgo", confidence: 0.9 } }],
    });
    window.recognition.onend();
  });
  await host.waitForFunction(() => window.firstRecognizer !== window.recognition);
  assert.equal(await guest.locator(".stage-fact-position").count(), 0);
  const generation = host.waitForRequest(request =>
    request.method() === "POST" && request.url().includes("/generate-card"),
    { timeout: 1700 },
  );
  await host.evaluate(() => {
    window.recognition.finalize = { isFinal: true, 0: { transcript: "biloba", confidence: 0.9 } };
    window.recognition.onresult({
      results: [{ isFinal: false, 0: { transcript: "below", confidence: 0.3 } }],
    });
    window.recognition.onspeechend();
  });
  assert.equal((await generation).postDataJSON().transcript, "Ginkgo biloba");
  const shared = guest.locator(".stage-fact-position");
  await shared
    .getByRole("heading", { name: /Ginkgo/i })
    .waitFor({ timeout: 26000 });
  assert.equal(await shared.getByRole("button").count(), 0);
  const picture = shared.locator(".stage-fact-image");
  if (await picture.count()) {
    assert(await picture.evaluate(img =>
      img.compareDocumentPosition(img.parentElement.querySelector("h3")) & Node.DOCUMENT_POSITION_FOLLOWING));
    assert.equal(await picture.evaluate(img => getComputedStyle(img).objectFit), "contain");
  }
  assert.equal(await host.getByRole("button", { name: "People", exact: true }).count(), 0);
  await host.getByRole("button", { name: "More meeting controls" }).click();
  await host.getByRole("button", { name: /People 2/ }).waitFor();
  await host.keyboard.press("Escape");
  await guest.waitForFunction(() => window.detectors.face?.frame, undefined, {
    timeout: 25000,
  });
  const own = host.locator(".stage-fact-position");
  await guest.setViewportSize({ width: 820, height: 1010 });
  await guest.waitForFunction(() => document.querySelector('.stage-fact-position')?.clientWidth < 180);
  assert((await shared.boundingBox()).width < (await own.boundingBox()).width);
  await guest.setViewportSize({ width: 390, height: 844 });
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
    window.emitHand = (dx, closed = true, model = false, label = "Right") => {
      const entry = window.detectors.hand;
      entry.injected = true;
      const point = { x: window.testPoint.x + dx, y: window.testPoint.y };
      const points = Array.from({ length: 21 }, () => ({ ...point }));
      points[0].y += 0.16;
      if (!closed || model) for (const tip of [8, 12, 16, 20]) points[tip].y -= 0.14;
      points[4].x += closed ? 0.003 : 0.19;
      entry.worker.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "hand", hands: [points], labels: [label],
            gestures: model ? [{ categoryName: closed ? "Closed_Fist" : "Open_Palm", score: 0.84 }] : [],
          },
        }),
      );
    };
    window.emitHand(0, false);
    window.emitHand(0, true, true);
  });
  await own.and(host.locator('[data-grabbed="true"]')).waitFor();
  await host.waitForFunction(() => window.detectors.face?.frame, undefined, { timeout: 25000 });
  await host.evaluate(() => {
    window.emitOwnerFace = boxes => {
      window.detectors.face.injected = true;
      window.detectors.face.worker.dispatchEvent(
        new MessageEvent("message", { data: { type: "faces", boxes } }),
      );
    };
    window.emitOwnerFace([{ x: 0, y: 0, w: 1, h: 1 }]);
  });
  await own.and(host.locator('[data-face-covered="true"]')).waitFor();
  await host.waitForFunction(() => {
    const held = document.querySelector('[data-grabbed="true"]');
    return held && Number(getComputedStyle(held).opacity) > 0;
  });
  await host.evaluate(() => {
    window.emitHand(0, true, true);
    window.detectors.hand.worker.dispatchEvent(
      new MessageEvent("message", { data: { type: "hand", hands: [] } }),
    );
  });
  await host.evaluate(() => window.emitHand(0.18, true, true, "Left"));
  assert.equal(await own.getAttribute("data-grabbed"), "true");
  await host.evaluate(() => window.emitHand(0.18, false, true, "Left"));
  await host.waitForTimeout(480);
  await host.evaluate(() => window.emitOwnerFace([]));
  await guest.waitForFunction(
    (value) =>
      Boolean(
        document.querySelector(".stage-fact-position") &&
          document.querySelector(".stage-fact-position").style.left !== value,
      ),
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
  assert.notEqual(await own.getAttribute("data-face-covered"), "true");
  await guest.waitForTimeout(500);
  await guest.evaluate(() =>
    window.detectors.face.worker.dispatchEvent(
      new MessageEvent("message", { data: { type: "faces", boxes: [] } }),
    ),
  );
  assert.equal(await shared.getAttribute("data-face-covered"), "false");
  await host.evaluate(() => {
    window.aimAtCard = () => {
      const stage = document.querySelector(".room-card-layer").getBoundingClientRect();
      const card = document.querySelector(".stage-fact-position").getBoundingClientRect();
      window.testPoint = {
        x: 1 - (card.x + card.width / 2 - stage.x) / stage.width,
        y: (card.y + card.height / 2 - stage.y) / stage.height,
      };
    };
    window.aimAtCard();
  });
  await host.waitForTimeout(560);
  await host.evaluate(() => { window.emitHand(0, false); window.emitHand(0, false); });
  await host.waitForTimeout(220);
  await host.evaluate(() => window.emitHand(0));
  await host.getByRole("button", { name: "Drop here to remove" }).waitFor();
  await host.waitForTimeout(480);
  await host.evaluate(() => window.emitHand(0, false));
  await shared.and(guest.locator('[data-presentation="minimized"]')).waitFor();
  assert.equal(await shared.locator(".stage-fact-image").count(), 0);

  await host.waitForTimeout(560);
  await host.evaluate(() => {
    window.aimAtCard();
    window.emitHand(0, false);
    window.emitHand(0);
  });
  await host.waitForTimeout(480);
  await host.evaluate(() => window.emitHand(0, false));
  await shared.and(guest.locator('[data-presentation="expanded"]')).waitFor();
  await host.evaluate(() => {
    window.aimAtCard();
    window.emitHand(0);
  });
  await host.getByRole("button", { name: "Drop here to remove" }).waitFor();
  await host.evaluate(() => {
    const toRightEdge = 0.001 - window.testPoint.x;
    for (let i = 0; i < 5; i++) window.emitHand(toRightEdge);
  });
  await host.getByRole("button", { name: "Open your hand to remove" }).waitFor();
  await host.evaluate(() => window.emitHand(0.001 - window.testPoint.x, false));
  await shared.waitFor({ state: "detached" });
  await host.evaluate(() => window.emitHand(0, false));
  console.log("Video, voice and shared card placement passed.");
  function activeDraw(page) {
    return page.getByRole("button", { name: "Finish drawing", exact: true });
  }
  await host.getByLabel("Drawing tools", { exact: true }).click();
  for (const label of ["Drawing tools", "Room options"]) {
    const button = host.getByLabel(label, { exact: true });
    assert.equal(await button.evaluate(node => getComputedStyle(node, "::before").content), "none");
  }
  await host.getByRole("button", { name: "Draw", exact: true }).click();
  await activeDraw(host).click();
  await host.getByLabel("Drawing tools", { exact: true }).click();
  await host.getByRole("button", { name: "Draw", exact: true }).click();
  const ink = host.locator(".room-ink");
  const box = await ink.boundingBox();
  const right = 0.25 + 31 / box.width;
  const bottom = 0.28 + 30 / box.height;
  const points = [
    [0.25, 0.28],
    [right, 0.28],
    [right, bottom],
    [0.25, bottom],
    [0.25, 0.28],
  ];
  await host.mouse.move(
    box.x + points[0][0] * box.width,
    box.y + points[0][1] * box.height,
  );
  await host.mouse.down();
  for (const [x, y] of points.slice(1))
    await host.mouse.move(box.x + x * box.width, box.y + y * box.height, {
      steps: 9,
    });
  await host.mouse.up();
  await activeDraw(host).click();
  await host.locator(".own-meeting-solid canvas").waitFor();
  await guest.locator(".room-sketch-model canvas").waitFor();
  await host.getByLabel("Drawing tools", { exact: true }).click();
  await host.getByRole("button", { name: "Turn 3D sketch" }).click();
  await host.getByRole("button", { name: "Clear", exact: true }).click();
  await guest.locator(".room-sketch-model").waitFor({ state: "detached" });

  // Write DEV with separate index-finger strokes through the worker boundary.
  await host.getByRole("button", { name: "Draw", exact: true }).click();
  await host.evaluate(() => {
    window.emitPen = (x, y, drawing) => {
      const tip = { x: 1 - x, y };
      const points = Array.from({ length: 21 }, () => ({ x: tip.x + 0.04, y: y + 0.14 }));
      points[0] = { x: tip.x + 0.04, y: y + 0.28 };
      points[4] = { x: tip.x + 0.13, y: y + 0.12 };
      points[8] = tip;
      const world = Array.from({ length: 21 }, () => ({x: 0, y: 0, z: 0}));
      world[6] = {x: 0, y: 0, z: 0.03};
      world[7] = {x: 0, y: 0, z: 0.055};
      world[8] = drawing ? {x: 0, y: 0, z: 0.08} : {x: 0.025, y: 0, z: 0.027};
      const entry = window.detectors.hand;
      entry.injected = true;
      entry.worker.dispatchEvent(new MessageEvent("message", { data: {
        type: "hand", hands: [points], world: [world], labels: ["Right"],
        gestures: [{ categoryName: "None", score: 0.94 }],
      } }));
    };
  });
  await host.evaluate(() => window.emitPen(0.5, 0.4, false));
  await host.locator('.room-pencil-tip[data-inking="false"]').waitFor();
  assert.equal(await host.locator(".room-ink path").count(), 0);
  const letters = [
    [[0.30, 0.30], [0.30, 0.56], [0.35, 0.56], [0.39, 0.50], [0.39, 0.36], [0.35, 0.30], [0.30, 0.30]],
    [[0.49, 0.30], [0.43, 0.30], [0.43, 0.56], [0.49, 0.56]],
    [[0.43, 0.42], [0.48, 0.42]],
    [[0.54, 0.30], [0.58, 0.56], [0.63, 0.30]],
  ];
  for (const waypoints of letters) {
    await host.evaluate(([x, y]) => { window.emitPen(x, y, true); window.emitPen(x, y, true); }, waypoints[0]);
    for (let i = 1; i < waypoints.length; i++) {
      const [x0, y0] = waypoints[i - 1], [x1, y1] = waypoints[i];
      for (let step = 1; step <= 10; step++)
        await host.evaluate(([x, y]) => window.emitPen(x, y, true), [x0+(x1-x0)*step/10, y0+(y1-y0)*step/10]);
    }
    await host.evaluate(([x, y]) => {
      window.emitPen(x, y, false); window.emitPen(x, y, false);
    }, waypoints.at(-1));
    await host.locator('.room-pencil-tip[data-inking="false"]').waitFor();
  }
  assert.equal(await host.locator(".room-ink path").count(), 4);
  if (process.env.STASH_CAPTURE_DIR) await host.screenshot({ path: path.join(process.env.STASH_CAPTURE_DIR, "stash-dev-board.png") });
  await activeDraw(host).click();
  await host.locator('.own-meeting-solid [data-strokes="4"] canvas').waitFor();
  await guest.locator('.room-sketch-model [data-strokes="4"] canvas').waitFor();
  assert.equal(await host.locator('.own-meeting-solid').evaluate(node => getComputedStyle(node).backgroundColor), 'rgba(0, 0, 0, 0)');
  if (process.env.STASH_CAPTURE_DIR) await host.locator('.own-meeting-solid').screenshot({ path: path.join(process.env.STASH_CAPTURE_DIR, "stash-dev-3d.png") });

  // Roll the local solid using circular thumb/index landmarks, then release.
  const model = host.locator(".own-meeting-solid .meeting-solid-view");
  const startTurn = await model.getAttribute("data-orientation");
  await host.evaluate(() => {
    const stage = document
      .querySelector(".room-card-layer")
      .getBoundingClientRect();
    const figure = document
      .querySelector(".own-meeting-solid")
      .getBoundingClientRect();
    window.emitOrbit = (angle, pinching) => {
      const local = {
        x:
          1 -
          (figure.x + figure.width / 2 + Math.cos(angle) * 75 - stage.x) /
            stage.width,
        y:
          (figure.y + figure.height / 2 + Math.sin(angle) * 75 - stage.y) /
          stage.height,
      };
      const points = Array.from({ length: 21 }, () => ({ ...local }));
      points[0].y += 0.19;
      points[4].x += pinching ? 0.004 : 0.16;
      for (const tip of [12, 16, 20]) points[tip].y -= 0.16;
      const entry = window.detectors.hand;
      entry.worker.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "hand", hands: [points], labels: ["Right"] },
        }),
      );
    };
    window.emitOrbit(0, false);
    window.emitOrbit(0, true);
  });
  for (let i = 1; i <= 36; i++)
    await host.evaluate(
      (angle) => window.emitOrbit(angle, true),
      (i * Math.PI) / 18,
    );
  const afterTurn = await model.getAttribute("data-orientation");
  assert.notEqual(afterTurn, startTurn);
  await host.evaluate(() => window.emitOrbit(0, false));
  assert.equal(await model.getAttribute("data-orientation"), afterTurn);

  const guestModel = guest.locator(".room-sketch-model .meeting-solid-view");
  await guestModel
    .and(guest.locator('[data-orientation="' + afterTurn + '"]'))
    .waitFor();

  // Grab opposite sides with two pinches. Twist the grip around its centre.
  await host.evaluate(() => {
    const area = document
      .querySelector(".room-card-layer")
      .getBoundingClientRect();
    const rect = document
      .querySelector(".own-meeting-solid")
      .getBoundingClientRect();
    window.emitTwist = (angle, closed) => {
      const hands = [-1, 1].map((direction) => {
        const x =
          1 -
          (rect.x +
            rect.width / 2 +
            direction * Math.cos(angle) * 62 -
            area.x) /
            area.width;
        const y =
          (rect.y +
            rect.height / 2 +
            direction * Math.sin(angle) * 62 -
            area.y) /
          area.height;
        const points = Array.from({ length: 21 }, () => ({ x, y }));
        points[0].y += 0.2;
        points[4].x += closed ? 0.005 : 0.15;
        for (const tip of [12, 16, 20]) points[tip].y -= 0.15;
        return points;
      });
      window.detectors.hand.worker.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "hand", hands, labels: ["Left", "Right"] },
        }),
      );
    };
    window.emitTwist(0, true);
  });
  for (let i = 1; i <= 24; i++)
    await host.evaluate(
      (angle) => window.emitTwist(angle, true),
      (i * Math.PI) / 24,
    );
  const twisted = await model.getAttribute("data-orientation");
  assert.notEqual(twisted, afterTurn);
  await host.evaluate(() => window.emitTwist(Math.PI, false));
  await guestModel
    .and(guest.locator('[data-orientation="' + twisted + '"]'))
    .waitFor();

  const modelHandle = host.locator(".own-meeting-solid .meeting-solid-view");
  const moveBox = await modelHandle.boundingBox();
  const origin = moveBox.x + moveBox.width / 2;
  const beforeMove = await guest.locator(".room-sketch-model").evaluate(node => node.style.left);
  await host.keyboard.down("Alt");
  await host.mouse.move(origin, moveBox.y + moveBox.height / 2);
  await host.mouse.down();
  await host.mouse.move(origin + 85, moveBox.y + moveBox.height / 2 + 35, { steps: 8 });
  await host.mouse.up();
  await host.keyboard.up("Alt");
  await guest.waitForFunction(before => document.querySelector(".room-sketch-model")?.style.left !== before, beforeMove);
  await host.evaluate(() => {
    window.emitSketchGrip = (x, y, open = false) => {
      const stage = document.querySelector(".room-card-layer").getBoundingClientRect();
      const raw = { x: 1 - (x - stage.x) / stage.width, y: (y - stage.y) / stage.height };
      const points = Array.from({length:21}, () => ({ ...raw }));
      points[0] = { ...raw, y: raw.y + 0.09 };
      window.detectors.hand.worker.dispatchEvent(new MessageEvent("message", { data: {
        type: "hand", hands: [points], labels: ["Right"],
        gestures: [{ categoryName: open ? "Open_Palm" : "Closed_Fist", score: 0.94 }],
      } }));
    };
    const sketch = document.querySelector(".own-meeting-solid").getBoundingClientRect();
    window.sketchGripStart = [sketch.x + sketch.width / 2, sketch.y + sketch.height / 2];
    window.emitSketchGrip(...window.sketchGripStart);
  });
  const trash = await host.getByRole("button", { name: "Drop drawing here" }).boundingBox();
  const target = [trash.x + trash.width / 2, trash.y + trash.height / 2];
  for (let i = 1; i <= 16; i++)
    await host.evaluate(([x, y, fraction]) => {
      const [startX, startY] = window.sketchGripStart;
      window.emitSketchGrip(startX + (x - startX) * fraction, startY + (y - startY) * fraction);
    }, [...target, i / 16]);
  await host.getByRole("button", { name: "Release to delete drawing" }).waitFor();
  await host.evaluate(([x, y]) => window.emitSketchGrip(x, y, true), target);
  await guest.locator(".room-sketch-model").waitFor({ state: "detached" });

  await host.getByLabel("Drawing tools", { exact: true }).click();
  await host.getByText("Shapes", { exact: true }).click();
  await host.getByRole("button", { name: "Box", exact: true }).click();
  const depth = host.getByRole("slider", { name: "Figure depth" });
  assert.equal(await depth.inputValue(), "0.62");
  await depth.press("End");
  assert.equal(await depth.inputValue(), "0.9");
  await guestModel.and(guest.locator('[data-depth="0.9"]')).waitFor();
  await guestModel
    .and(guest.locator('[data-orientation="0.0000,0.0000,0.0000,1.0000"]'))
    .waitFor();
  console.log(
    "Both hand modes relayed the settled orientation. The Box starter supports adjustable depth.",
  );

  console.log("Finger-drawn DEV kept four separate 3D strokes. Sketch move and trash synced.");
  await host.evaluate(() => {
    window.callCanvas = document.querySelector(".call-canvas");
    window.meetingSocket.close();
  });
  await host.waitForFunction(
    () =>
      document.querySelector(".live-connection")?.getAttribute("aria-label") === "Connected" &&
      window.meetingSocket.readyState === 1,
  );
  assert(
    await host.evaluate(
      () => window.callCanvas === document.querySelector(".call-canvas"),
    ),
  );
  await guest.getByRole("button", { name: "More meeting controls" }).click();
  await guest.getByRole("button", { name: /People 2/ }).click();
  await guest
    .getByRole("button", { name: "End meeting for everyone", exact: true })
    .click();
  await guest
    .getByRole("button", { name: "End for everyone", exact: true })
    .click();
  await host.getByRole("heading", { name: "The meeting has ended" }).waitFor();
  const late = await clients[0].newPage();
  await late.goto(host.url().split("?")[0]);
  await late.getByPlaceholder("How others will see you").fill("Late guest");
  await late.getByRole("button", { name: "Join now", exact: true }).click();
  await late.getByRole("heading", { name: "The meeting has ended" }).waitFor();

  const landing = await clients[0].newPage();
  await landing.goto(base);
  await landing.getByRole("button", { name: "Show shared card step" }).click();
  await landing.locator(".tour-card .stage-fact").waitFor();
  assert.equal(await landing.locator(".tour-card .stage-fact-live").count(), 0);
  assert.equal(await landing.locator(".idea-garden .garden-bird").count(), 0);
  assert.equal(
    await landing.locator(".idea-garden [data-three-subject]").count(),
    0,
  );
  assert.equal(await landing.locator(".juggle-ball").count(), 3);
  if (process.env.STASH_CAPTURE_DIR)
    await landing.locator(".idea-garden").screenshot({
      path: path.join(process.env.STASH_CAPTURE_DIR, "stage-preview.png"),
    });
  assert.deepEqual(errors, []);
  console.log(
    "Two-client video, voice, closed-palm card relay, drawing/3D, reconnect and ended-link checks passed.",
  );
} finally {
  await browser.close();
}
