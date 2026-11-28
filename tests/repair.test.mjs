import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { preview, apply } from "../skills/flagsmith-targeting-check/scripts/repair.mjs";

function fixture() {
  const policy = parse(readFileSync(new URL("../demo/checkout-policy.yaml", import.meta.url), "utf8"));
  const before = { type: "ALL", rules: [{ type: "ANY", conditions: [{ property: "pilot_opt_in", operator: "EQUAL", value: "true" }] }] };
  let state = { name: "checkout-staging-pilot", rules: before };
  const results = policy.cases.map(c => ({ identity: c.identity, traits: c.when, expected: c.expect,
    observed: { name: "checkout_flow", ...c.expect }, status: "pass" }));
  const clean = { project: 56892, environment: "Checkout Staging", feature: "checkout_flow",
    evaluated: 4, planned: 4, issues: [], status: "pass", results };
  const broken = structuredClone(clean);
  broken.status = "fail";
  broken.results[2].status = "fail";
  broken.results[2].observed.value = "one_page";
  const saves = [];
  const io = { scope() {}, read: () => state, write: rules => { state = { ...state, rules }; },
    check: () => clean, save: r => saves.push(structuredClone(r)) };
  return { plan: preview(broken, state), io, broken, saves };
}
test("approved edit is verified against the same named cases and journaled", async () => {
  const { plan, io, saves } = fixture();
  const result = await apply(plan, plan.approval, io);
  assert.equal(result.status, "verified");
  assert.deepEqual(saves.map(s => s.status), ["applying", "verified"]);
  assert.equal(preview(io.check(), io.read()).status, "already-passing");
});
test("wrong digest, scope drift and a last-moment segment edit prevent writes", async () => {
  const { plan, io, saves } = fixture();
  await assert.rejects(apply(plan, "incorrect", io), /fresh approval/);
  await assert.rejects(apply(plan, plan.approval, { ...io, scope() { throw Error("new attachment"); } }), /new attachment/);
  await assert.rejects(apply(plan, plan.approval, { ...io, read: () => ({ ...io.read(), description: "edited" }) }), /changed/);
  assert.deepEqual(saves, []);
});
test("unsupported configuration and incomplete evidence cannot produce a repair", () => {
  const { broken, io } = fixture();
  assert.throws(() => preview({ ...broken, issues: ["unknown trait"] }, io.read()));
  assert.throws(() => preview(broken, { ...io.read(), rules: { type: "ANY" } }));
});
test("post-write verification failure retains evidence for review", async () => {
  const { plan, io, saves } = fixture();
  const swapped = structuredClone(io.check());
  swapped.results[0].identity = "different-guest";
  await assert.rejects(apply(plan, plan.approval, { ...io, check: () => swapped }));
  assert.equal(saves.at(-1).status, "verification-required");
  assert.equal(saves.at(-1).verification.results[0].identity, "different-guest");
});
