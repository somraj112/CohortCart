// Dedicated CohortCart fixture. Run through npm so the pinned flagsmith binary is on PATH.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

import { getSegment, setRules, verifyDedicatedSegment } from "../skills/flagsmith-targeting-check/scripts/staging.mjs";
const original = getSegment();
assert.equal(original.name, "checkout-staging-pilot");
const clean = original.rules;
assert.equal(clean.type, "ALL");
assert(!clean.conditions?.length);
assert.equal(clean.rules.length, 2);
for (const property of ["signed_in", "pilot_opt_in"]) {
  const node = clean.rules.find(r => r.conditions?.[0]?.property === property);
  assert.equal(node?.type, "ANY");
  assert(!node.rules?.length);
  assert.deepEqual(node.conditions, [{ operator: "EQUAL", property, value: "true" }]);
}
const broken = { ...clean, rules: clean.rules.filter(r => r.conditions[0].property === "pilot_opt_in") };
verifyDedicatedSegment();
console.log("Checkout Staging / checkout_flow / checkout-staging-pilot: temporarily remove signed_in=true, then restore.");
async function verify(status) {
  for (let i = 0; i < 8; i++) {
    const run = spawnSync(process.execPath, ["skills/flagsmith-targeting-check/scripts/check.mjs", "demo/checkout-policy.yaml"],
      { encoding: "utf8", timeout: 120000 });
    const report = JSON.parse(run.stdout);
    if (report.status === status && report.evaluated === 4 && !report.issues.length &&
        (status === "pass" || (report.counterexample === "guest-stale-opt-in" &&
          report.results.filter(r => r.status === "pass").length === 3))) {
      console.log(JSON.stringify(report));
      return;
    }
    if (i < 7) await delay(1500);
  }
  throw new Error("Could not verify expected staging status " + status);
}
const hold = process.argv.includes("--hold-for-repair");
if (hold || process.argv.includes("--apply-and-restore")) {
  await verify("pass");
  assert.deepEqual(getSegment().rules, clean);
  try {
    setRules(broken);
    await verify("fail");
    if (hold) {
      console.log("Fixture ready. Press Enter after the approved repair, or to restore now.");
      await new Promise(resolve => {
        function release() {
          process.stdin.off("data", release);
          process.stdin.off("end", release);
          process.off("SIGINT", release);
          process.off("SIGTERM", release);
          process.stdin.pause();
          resolve();
        }
        process.stdin.once("data", release);
        process.stdin.once("end", release);
        process.once("SIGINT", release);
        process.once("SIGTERM", release);
        process.stdin.resume();
      });
    }
  } finally {
    const current = getSegment().rules;
    if (JSON.stringify(current) !== JSON.stringify(clean)) {
      assert.deepEqual(current, broken, "Segment changed concurrently. Review before restoring.");
      setRules(clean);
    }
    assert.deepEqual(getSegment().rules, clean);
    await verify("pass");
  }
}
