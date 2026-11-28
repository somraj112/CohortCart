# Run the checkout demo

Start the app with `npm start` and open [CohortCart](http://127.0.0.1:3000/checkout). Use **Preview layout** or open a layout directly.

- [Two-step](http://127.0.0.1:3000/checkout?flow=two_step) opens the shipping form. Select **Continue to review** to verify the address and total. You can edit the shipping details or select **Place demo order**.
- [One-page](http://127.0.0.1:3000/checkout?flow=one_page) shows shipping and the order summary together. Select **Place demo order** directly.

Use made-up address details and enter your country or territory. Both layouts accept local postal codes. Leave the region or postal code blank if it doesn’t apply.

To demonstrate validation, enter **India** and PIN `83210`. The form flags the PIN and keeps your other details. Change it to `832101` and proceed to the confirmation. For a US address, try ZIP `941` and then `94103`.

## Delivery pricing

The $32 canvas tote costs $36 with standard delivery or $41 with express. The summary updates when you change the delivery method. If the quoted price changes before you place an order, checkout shows the latest total for you to confirm.

Optional Flagsmith shipping offer: enable the boolean `free_shipping` flag for the intended identities. Copy `.env.example` to `.env`, set `FLAGSMITH_ENVIRONMENT_KEY`, and run `node --env-file=.env app/server.mjs`. A missing key or unavailable flag service uses the standard rate. To use Flagsmith to choose the layout too, follow the [Flagsmith setup guide](flagsmith.md).

## Track 4 targeting regression

Install with `npm ci`, sign into the management CLI with `npx --no-install flagsmith login`, and keep the staging SDK environment key in the ignored `.env.staging`. Run `npm run --silent check:staging`. The [agent skill](../skills/flagsmith-targeting-check/SKILL.md) inspects the live configuration and evaluates the four named cases in the [checkout policy](../demo/checkout-policy.yaml). It binds the staging key by its SHA-256 fingerprint. Transient evaluations send synthetic identities and boolean traits.

### Verified live walkthrough

In project 56892 the demo checked that segment 1207702 applied only to Checkout Staging's checkout_flow. After approval it temporarily removed the signed-in condition, recorded all four evaluations, restored the original rule tree and repeated the same checks.

| Identity | Signed in | Opted in | Baseline | With condition removed | Restored |
| --- | --- | --- | --- | --- | --- |
| guest | false | false | two_step | two_step | two_step |
| signed-in | true | false | two_step | two_step | two_step |
| guest-stale-opt-in | false | true | two_step | **one_page** | two_step |
| pilot | true | true | one_page | one_page | one_page |

The counterexample isolates the audience leak. The eligible pilot also verifies that the restoration preserved access. Coverage is limited to the four explicit identities with both traits present and boolean-valued.

Preview with `npm run demo:targeting`. Once the operator approves the temporary change and restoration, run `npm run demo:targeting -- --apply-and-restore`. The harness verifies the clean starting state, sole flag attachment, counterexample, original rule tree and restored evaluations. The checker itself is read-only. If the process is forcibly terminated during the temporary change, inspect checkout-staging-pilot and restore its ALL rule requiring both signed_in = true and pilot_opt_in = true before running another demo.

### Measured agent usage

The following read-only run passed a freshly generated staging report to Codex for interpretation. The CLI projections include only the override counts, segment IDs, rule trees and observed flag fields needed for the check. Codex reported **60,822 input tokens** (45,056 cached) and **192 output tokens**. These figures include the agent session context and cover the baseline interpretation. The mutation and restoration harness runs separately.

```sh
npm run --silent check:staging | codex exec --ephemeral --sandbox read-only --json \
  'Read skills/flagsmith-targeting-check/SKILL.md. Interpret the live staging checker report on stdin. State the verdict, coverage and layouts in one sentence. Do not change anything.' \
  | jq -c 'select(.type=="turn.completed" or .item.type=="agent_message" or .type=="turn.failed")'
```
