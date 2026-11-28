import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";

const id = /^[a-zA-Z][a-zA-Z0-9_-]*$/;
const object = v => v !== null && typeof v === "object" && !Array.isArray(v);
function requireThat(condition, reason) {
  if (!condition) throw new Error(reason);
}

export function validate(policy) {
  requireThat(object(policy) && typeof policy.environment === "string" && policy.environment.trim() &&
    /^[a-f0-9]{64}$/.test(policy.environmentKeySha256) && Number.isSafeInteger(policy.project) &&
    typeof policy.feature === "string" && id.test(policy.feature), "Invalid policy target");
  requireThat(Object.keys(policy).every(k => ["environment", "environmentKeySha256", "project", "feature",
    "booleanTraits", "cases"].includes(k)), "Unsupported policy field");
  const traits = policy.booleanTraits;
  requireThat(Array.isArray(traits) && traits.length > 0 && traits.every(t => typeof t === "string" && id.test(t)) &&
    new Set(traits).size === traits.length, "Invalid boolean trait domain");
  requireThat(Array.isArray(policy.cases), "Missing cases");
  const combinations = new Set();
  const identities = new Set();
  for (const c of policy.cases) {
    requireThat(object(c) && typeof c.identity === "string" && id.test(c.identity) && !identities.has(c.identity),
      "Missing or duplicate case identity");
    requireThat(Object.keys(c).every(k => ["identity", "when", "expect"].includes(k)), "Unsupported case field");
    requireThat(object(c.when) && Object.keys(c.when).length === traits.length &&
      traits.every(t => typeof c.when[t] === "boolean"), "Incomplete or unsupported case traits");
    requireThat(object(c.expect) && Object.keys(c.expect).length === 2 &&
      typeof c.expect.enabled === "boolean" && typeof c.expect.value === "string", "Invalid expected flag");
    identities.add(c.identity);
    combinations.add(JSON.stringify(traits.map(t => c.when[t])));
  }
  requireThat(combinations.size === 2 ** traits.length && combinations.size === policy.cases.length,
    "Missing or duplicate boolean combination");
}

function checkRules(rules, traits) {
  requireThat(Array.isArray(rules), "Missing segment rules");
  for (const rule of rules) {
    requireThat(["ALL", "ANY", "NONE"].includes(rule.type), "Unsupported segment rule");
    for (const c of rule.conditions ?? []) {
      requireThat(traits.includes(c.property) && ["EQUAL", "NOT_EQUAL"].includes(c.operator) &&
        ["true", "false"].includes(String(c.value).toLowerCase()), "Unsupported targeting condition: " + c.property);
    }
    checkRules(rule.rules ?? [], traits);
  }
}

export function check(policy, cli) {
  validate(policy);
  const { environment, feature, project } = policy;
  const issues = [];
  const results = [];
  try {
    const base = cli(["flag", "get", feature], "{feature, segment_overrides, identity_overrides}");
    requireThat(base.feature === feature && Number.isInteger(base.segment_overrides), "Unknown flag configuration");
    const segments = cli(["flag", "list", "--feature", feature], "map(.segment.id)");
    requireThat(Array.isArray(segments) && segments.length === base.segment_overrides, "Incomplete segment list");
    if (base.identity_overrides !== 0) issues.push("Identity overrides require testing their specific identities");
    for (const segment of segments) {
      requireThat(Number.isInteger(segment), "Unknown segment ID");
      checkRules([cli(["segment", "get", String(segment)], ".rules")], policy.booleanTraits);
    }
  } catch (error) {
    issues.push(error.message);
  }
  for (const { identity, when, expect } of policy.cases) {
    const args = ["evaluate", feature, "--identity", identity];
    for (const trait of policy.booleanTraits) args.push("--trait", trait + "=" + when[trait]);
    const row = { identity, traits: when, expected: expect };
    try {
      row.observed = cli(args, "{name, enabled, value}");
      requireThat(row.observed?.name === feature && typeof row.observed.enabled === "boolean" &&
        typeof row.observed.value === "string", "Missing or malformed flag response");
      row.status = row.observed.enabled === expect.enabled && row.observed.value === expect.value ? "pass" : "fail";
    } catch (error) {
      row.status = "inconclusive";
      row.reason = error.message;
    }
    results.push(row);
  }
  const counterexample = results.find(row => row.status === "fail");
  const incomplete = issues.length || results.some(row => row.status === "inconclusive");
  return { project, environment, feature, status: counterexample ? "fail" : incomplete ? "inconclusive" : "pass",
    evaluated: results.filter(row => row.status !== "inconclusive").length, planned: results.length,
    issues, results, counterexample: counterexample?.identity };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let report;
  try {
    const policy = parse(readFileSync(process.argv[2], "utf8"));
    validate(policy);
    const key = process.env.FLAGSMITH_ENVIRONMENT_KEY ?? "";
    requireThat(key && createHash("sha256").update(key).digest("hex") === policy.environmentKeySha256,
      "SDK environment key does not match policy target");
    report = check(policy, (args, filter) => {
      try {
        return JSON.parse(execFileSync("flagsmith", [...args, "--no-input", "--project", String(policy.project),
          "--environment", key, "--json", "--jq", filter], { encoding: "utf8", timeout: 20000, stdio: ["ignore","pipe","pipe"] }));
      } catch (error) {
        const login = String(error.stderr).includes("not logged in");
        throw new Error(args.slice(0, 2).join(" ") + (login ? " requires Flagsmith CLI login" : " returned no usable JSON"));
      }
    });
  } catch (error) {
    report = { status: "inconclusive", evaluated: 0, reason: error.message };
  }
  console.log(JSON.stringify(report));
  process.exitCode = { pass: 0, fail: 1, inconclusive: 2 }[report.status];
}
