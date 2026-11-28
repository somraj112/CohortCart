import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { getSegment, setRules, verifyDedicatedSegment, project, segment } from "./staging.mjs";

const target = { project, environment: "Checkout Staging", feature: "checkout_flow", segment, name: "checkout-staging-pilot" };
function check() {
  const run = spawnSync(process.execPath, [fileURLToPath(new URL("./check.mjs", import.meta.url)), "demo/checkout-policy.yaml"],
    { encoding: "utf8", timeout: 120000 });
  if (run.error) throw run.error;
  return JSON.parse(run.stdout);
}
function complete(report) {
  assert.equal(report.project, Number(project));
  assert.equal(report.environment, target.environment);
  assert.equal(report.feature, target.feature);
  assert.deepEqual(report.issues, []);
  assert.equal(report.evaluated, 4);
  assert.equal(report.planned, 4);
}
const condition = property => ({ type: "ANY", conditions: [{ operator: "EQUAL", property, value: "true" }] });

export function preview(report, current) {
  complete(report);
  assert.equal(current.name, target.name);
  if (report.status === "pass") return { status: "already-passing", target, report };
  assert.equal(report.status, "fail", "Incomplete policy evidence");
  const failures = report.results.filter(row => row.status !== "pass");
  assert.equal(failures.length, 1, "Expected exactly one violation");
  const [witness] = failures;
  assert.deepEqual(witness.traits, { signed_in: false, pilot_opt_in: true });
  assert.equal(witness.identity, "guest-stale-opt-in");
  assert.deepEqual(witness.expected, { enabled: true, value: "two_step" });
  assert.deepEqual(witness.observed, { name: target.feature, enabled: true, value: "one_page" });
  const before = current.rules;
  const { $schema, ...tree } = before;
  assert.deepEqual(tree, { type: "ALL", rules: [condition("pilot_opt_in")] }, "Unrecognized rule tree; inspect before editing");
  const after = { ...before, rules: [condition("signed_in"), ...before.rules] };
  const { rules, ...segmentMetadata } = current;
  const plan = { target, segmentMetadata, before, after, report };
  const approval = createHash("sha256").update(JSON.stringify(plan)).digest("hex");
  return { status: "approval-required", approval, ...plan };
}

export async function apply(plan, approval, io) {
  assert.equal(plan.status, "approval-required");
  assert.equal(approval, plan.approval, "Preview changed. Review the new preview and obtain fresh approval.");
  io.scope();
  assert.deepEqual(io.read(), { ...plan.segmentMetadata, rules: plan.before }, "Segment changed. Preview again.");
  const audit = { started: new Date().toISOString(), status: "applying", plan };
  io.save(audit);
  try {
    io.write(plan.after);
    assert.deepEqual(io.read().rules, plan.after, "Written rules differ from the approved change");
    for (let i = 0; i < 8; i++) {
      audit.verification = io.check();
      if (audit.verification.status === "pass") {
        complete(audit.verification);
        const cases = report => report.results.map(({ identity, traits, expected }) => ({ identity, traits, expected }));
        assert.deepEqual(cases(audit.verification), cases(plan.report));
        audit.status = "verified";
        return audit;
      }
      if (i < 7) await delay(1500);
    }
    throw new Error("Original policy still fails or cannot be verified");
  } catch (error) {
    audit.status = "verification-required";
    audit.error = error.message;
    throw error;
  } finally {
    audit.finished = new Date().toISOString();
    io.save(audit);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [action = "preview", approval, ...extra] = process.argv.slice(2);
    assert((action === "preview" && !approval || action === "apply" && /^[a-f0-9]{64}$/.test(approval)) && !extra.length,
      "Use preview or apply APPROVED_DIGEST");
    verifyDedicatedSegment();
    const plan = preview(check(), getSegment());
    if (action === "preview" || plan.status === "already-passing" || plan.approval !== approval) {
      console.log(JSON.stringify(plan));
      if (action === "apply" && plan.status !== "already-passing") process.exitCode = 2;
    } else {
      const dir = ".cohortcart/repairs";
      mkdirSync(dir, { recursive: true });
      const path = join(dir, randomUUID() + ".json");
      const save = data => {
        writeFileSync(path + ".tmp", JSON.stringify(data, null, 2) + "\n", { mode: 0o600 });
        renameSync(path + ".tmp", path);
      };
      console.error("Repair audit:", path);
      const audit = await apply(plan, approval, { scope: verifyDedicatedSegment, read: getSegment, write: setRules, check, save });
      console.log(JSON.stringify({ status: audit.status, report: path, verification: audit.verification }));
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
