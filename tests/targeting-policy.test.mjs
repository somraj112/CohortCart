import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { check, validate } from "../skills/flagsmith-targeting-check/scripts/check.mjs";

const policy = parse(readFileSync(new URL("../demo/checkout-policy.yaml", import.meta.url), "utf8"));
function fixture({ stale = false, unknown = false, unavailable = false } = {}) {
  return args => {
    if (args[0] === "flag" && args[1] === "get") return { feature: "checkout_flow", segment_overrides: 1, identity_overrides: 0 };
    if (args[0] === "flag") return [12];
    if (args[0] === "segment") return { type: "ALL", conditions: [{ property: unknown ? "plan" : "signed_in", operator: "EQUAL", value: "true" }] };
    const identity = args[args.indexOf("--identity") + 1];
    if (unavailable && identity === "pilot") throw new Error("Unavailable");
    const treat = identity === "pilot" || (stale && identity === "guest-stale-opt-in");
    return { name: "checkout_flow", enabled: true, value: treat ? "one_page" : "two_step" };
  };
}
test("complete boolean policy passes and stale opt-in yields a named witness", () => {
  assert.equal(check(policy, fixture()).status, "pass");
  const report = check(policy, fixture({ stale: true }));
  assert.equal(report.status, "fail");
  assert.equal(report.counterexample, "guest-stale-opt-in");
});
test("unknown targeting conditions and missing evaluations are inconclusive", () => {
  assert.equal(check(policy, fixture({ unknown: true })).status, "inconclusive");
  const report = check(policy, fixture({ unavailable: true }));
  assert.equal(report.status, "inconclusive");
  assert.equal(report.evaluated, 3);
});
test("incomplete, overlapping and unsupported case definitions are rejected", () => {
  assert.throws(() => validate({ ...policy, cases: policy.cases.slice(1) }));
  assert.throws(() => validate({ ...policy, cases: [...policy.cases, policy.cases[0]] }));
  const invalid = structuredClone(policy);
  invalid.cases[0].when.signed_in = "false";
  assert.throws(() => validate(invalid));
});
