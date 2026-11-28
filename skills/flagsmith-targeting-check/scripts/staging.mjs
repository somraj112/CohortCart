import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

export const project = "56892";
export const segment = "1207702";
function cli(args, filter, input) {
  return JSON.parse(execFileSync("flagsmith", [...args, "--project", project, "--no-input", "--jq", filter],
    { encoding: "utf8", input, timeout: 30000 }));
}
export const getSegment = () => cli(["segment", "get", segment], "{id,name,description,feature,rules}");
export const setRules = rules => cli(["segment", "update", segment, "--rules", "-", "--yes"], ".rules", JSON.stringify(rules));

export function verifyDedicatedSegment() {
  const uses = [];
  for (const env of cli(["environment", "list"], "map({name,api_key})")) {
    for (const name of cli(["flag", "list", "--environment", env.api_key, "--segment", segment], "map(.feature)")) {
      uses.push([env.name, name]);
    }
  }
  assert.deepEqual(uses, [["Checkout Staging", "checkout_flow"]], "Expected a dedicated staging override");
}
