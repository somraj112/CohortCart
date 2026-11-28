import test from "node:test";
import assert from "node:assert/strict";
import { evaluateExperiment } from "../app/flagsmith.mjs";
import { shopperProfiles } from "../app/checkout.mjs";

const pilot = shopperProfiles.pilot.traits;
const active = { enabled: true, value: "one_page", variant: "one_page", experiment: { id: 1548, inExperiment: true } };
function evaluate(traits, flag) {
  return evaluateExperiment({ getIdentityFlags: async () => ({ flags: { checkout_flow: flag } }) }, "demo", traits);
}

test("only enrolled pilot assignments with a matching variant produce exposure metadata", async () => {
  for (const { traits } of Object.values(shopperProfiles)) {
    const result = await evaluate(traits, active);
    if (traits === pilot) {
      assert.equal(result.flow, "one_page");
      assert.deepEqual(result.exposure, { identifier: "demo", traits, value: "one_page", metadata: { experiment_id: 1548 } });
    } else {
      assert.equal(result.flow, "two_step");
      assert.equal(result.exposure, null);
    }
  }
  const control = await evaluate(pilot, { ...active, value: "two_step", variant: "control" });
  assert.equal(control.exposure.value, "control");
  for (const flag of [undefined, { ...active, enabled: false }, { ...active, experiment: { inExperiment: false } },
    { ...active, value: "typo" }, { ...active, variant: undefined }]) {
    assert.equal((await evaluate(pilot, flag)).exposure, null);
  }
});
