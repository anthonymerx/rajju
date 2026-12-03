// Direct manipulation of the cord grip on the field page, in Chromium and Firefox:
// a mouse drag along the taut cord, the catch at the source's twelve mark, keys, and
// the grip slider kept in step both ways.  Serves dist/ itself:
//   npm run build && node scripts/cord-drag.mjs        (SHOTS=<dir> saves mid-drag shots)
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, firefox } from "playwright";

const PORT = 4396;
const URL = `http://127.0.0.1:${PORT}/rajju/field.html?method=one&corner=en`;
const server = spawn(
  "npx",
  ["vite", "preview", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"],
  {
    stdio: "ignore",
    detached: true,
  },
);
const stop = () => {
  try {
    process.kill(-server.pid);
  } catch {}
};
process.on("exit", stop);
for (let i = 0; ; i++) {
  try {
    if ((await fetch(URL)).ok) break;
  } catch {}
  if (i > 100) throw new Error("vite preview did not start");
  await new Promise((r) => setTimeout(r, 200));
}
if (process.env.SHOTS) mkdirSync(process.env.SHOTS, { recursive: true });

const center = async (loc) => {
  const b = await loc.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

for (const type of [chromium, firefox]) {
  const browser = await type.launch();
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: width > 500 ? 900 : 844 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(URL);
    const knob = page.locator('[data-kit-drag][aria-label="Cord grip"]');
    const range = page.locator("#field-grip");
    await knob.scrollIntoViewIfNeeded();
    const now = async () => Number(await knob.getAttribute("aria-valuenow"));
    assert.equal(
      await now(),
      Number(await range.inputValue()),
      "the knob starts at the slider's grip",
    );

    // The knob sits on the drawn grip.
    const dot = page.locator('#field-plan [data-shape="grip"]');
    let k = await center(knob);
    let d = await center(dot);
    assert.ok(Math.hypot(k.x - d.x, k.y - d.y) < 2, "the knob sits on the drawn grip");

    // Where the grip would be at 12.20 units: read it off the drawing by setting the slider.
    // Recorded relative to the plan: on a phone the slider sits below the plan, so using it scrolls.
    const plan = page.locator("#field-plan");
    await range.fill("1220");
    await range.dispatchEvent("input");
    const at12 = await center(dot);
    const plan12 = await plan.boundingBox();
    await range.fill("1500");
    await range.dispatchEvent("input");
    assert.equal(await now(), 1500, "the slider moves the knob");
    await knob.scrollIntoViewIfNeeded();
    const planNow = await plan.boundingBox();
    const near12 = { x: at12.x - plan12.x + planNow.x, y: at12.y - plan12.y + planNow.y };
    const before = await page.textContent("#peg-result");

    k = await center(knob);
    await page.mouse.move(k.x, k.y);
    await page.mouse.down();
    await page.mouse.move(near12.x, near12.y, { steps: 10 });
    if (process.env.SHOTS)
      await page.screenshot({
        path: join(process.env.SHOTS, `${type.name()}-${width}-mid-drag.png`),
      });
    await page.mouse.up();
    assert.equal(await now(), 1200, "dragging near the twelve mark is caught at 12");
    assert.equal(await range.inputValue(), "1200", "the slider follows the drag");
    assert.notEqual(
      await page.textContent("#peg-result"),
      before,
      "the proposed peg follows the grip",
    );
    k = await center(knob);
    d = await center(dot);
    assert.ok(Math.hypot(k.x - d.x, k.y - d.y) < 2, "the knob stays on the redrawn grip");
    await page.waitForTimeout(400);
    assert.equal(
      await page.textContent("[data-kit-live]"),
      "Cord grip: held at 12 units",
      "the drag is announced",
    );

    await knob.focus();
    await page.keyboard.press("ArrowRight");
    assert.equal(await range.inputValue(), "1210", "an arrow key moves the grip a tenth");
    await page.keyboard.press("Shift+ArrowLeft");
    assert.equal(await range.inputValue(), "1110", "Shift moves a whole unit");
    await page.keyboard.press("End");
    assert.equal(
      await range.inputValue(),
      await range.getAttribute("max"),
      "End holds the cord at its far limit",
    );
    assert.deepEqual(errors, [], "no page errors");
    console.log(`${type.name()}-${width}: cord drag, catch at 12, keys and slider in step passed`);
    await page.close();
  }
  await browser.close();
}
stop();
