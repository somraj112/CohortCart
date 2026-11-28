import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { checkoutServer } from "../app/server.mjs";

const [mode, runLabel, countText = "200"] = process.argv.slice(2);
const count = Number(countText);
assert(["smoke", "measure"].includes(mode) && runLabel && Number.isSafeInteger(count) && count > 0,
  "Usage: node --env-file=.env.experiment demo/seed-traffic.mjs smoke|measure UNIQUE_RUN_LABEL [pilotCount]");
assert(process.env.CHECKOUT_MODE === "flagsmith" && process.env.CHECKOUT_EXPERIMENT_ENABLED === "true",
  "Load the Checkout Experiment settings.");
// Public client-side environment ID, also present in the dashboard URL.
assert.equal(process.env.FLAGSMITH_ENVIRONMENT_KEY, "NaCfqtQ2yK9raviqFSYQ6Z", "Use Checkout Experiment");
const server = checkoutServer().listen(0, "127.0.0.1");
await once(server, "listening");
const base = `http://127.0.0.1:${server.address().port}/checkout`;
const result = {};
const digest = key => createHash("sha256").update(key).digest("hex");
async function visit(profile, index) {
  const label = `simulated/${mode}/${runLabel}/${index}`;
  const id = digest(label).slice(0, 32).replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5");
  const chance = step => parseInt(digest(label + "/" + step).slice(0, 8), 16) / 2 ** 32;
  const headers = { Cookie: "shopper=" + id };
  const url = base + "?shopper=" + profile;
  let page = await fetch(url, { headers });
  let html = await page.text();
  assert.equal(page.status, 200);
  assert(!html.includes('role="status" class="notice"'));
  const assignment = html.match(/name="assignment" value="([^"]+)"/)[1];
  const [flow, enrollment] = assignment.split(".");
  if (profile !== "pilot") {
    assert.equal(flow, "two_step");
    assert.equal(enrollment, "outside");
    console.log(profile, flow, enrollment);
    return;
  }
  assert.equal(enrollment, "1548", "Expected the approved CohortCart experiment assignment");
  const arm = result[flow] ??= { exposed: 0, completed: 0, errors: 0 };
  arm.exposed++;
  const body = new URLSearchParams({ assignment, name: "Demo Shopper", address: "1 Demo Lane",
    city: "Ranchi", country: "India", postalCode: "832101", delivery: "standard" });
  async function submit(action) {
    body.set("action", action);
    body.set("standard_quote", html.match(/name="standard_quote" value="(\d+)"/)[1]);
    page = await fetch(url, { method: "POST", headers, body });
    html = await page.text();
  }
  // Identical rules at every actionable screen. The control has an additional screen.
  const willing = step => mode === "smoke" || chance(step) < 0.85;
  if (!willing("address")) return;
  const action = flow === "two_step" ? "review" : "order";
  if (mode === "smoke" || chance("mistype") < 0.08) {
    body.set("postalCode", "123");
    await submit(action);
    assert.equal(page.status, 422);
    arm.errors++;
    if (!willing("retry")) return;
    body.set("postalCode", "832101");
  }
  await submit(action);
  assert.equal(page.status, 200);
  if (action === "review") {
    assert(html.includes("Review your order"));
    if (!willing("review")) return;
    await submit("order");
  }
  assert.equal(page.status, 200);
  assert(html.includes("Your test order is complete"));
  arm.completed++;
}
try {
  if (mode === "smoke") {
    for (const profile of ["guest", "signed-in", "guest-stale-opt-in"]) await visit(profile, 0);
    for (let i = 0; i < 24 && Object.keys(result).length < 2; i++) await visit("pilot", i);
    assert.equal(Object.keys(result).length, 2);
  } else {
    for (let i = 0; i < count; i += 4)
      await Promise.all(Array.from({ length: Math.min(4, count - i) }, (_, offset) => visit("pilot", i + offset)));
  }
  console.log(JSON.stringify({ mode, runLabel, result }, null, 2));
} finally {
  await new Promise(resolve => server.close(resolve));
  await server.closeExperiment();
}
