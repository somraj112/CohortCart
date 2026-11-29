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

## Feature 5 · Approve and verify a repair

The [live repair audit](staging-repair.json) records the approved rule tree, failing evaluation and four post-write evaluations. At 18:23 UTC on 28 November 2026, the stale-opt-in guest went from one_page to two_step, the pilot retained one_page, and the ordinary guest and signed-in shopper without opt-in retained two_step.

1. Run `npm run repair:staging -- preview`. On a healthy environment the result is `already-passing`. To reproduce the bug for a demonstration, first obtain operator approval, then run `npm run demo:targeting -- --hold-for-repair` in a separate terminal. Leave it open during the walkthrough. Press Enter to restore the fixture or finish after verification.
2. Show the operator the target, counterexample and rule diff. The proposed edit adds signed_in=true to the ALL group that already requires pilot_opt_in=true.
3. After the operator approves the displayed digest, run `npm run repair:staging -- apply APPROVED_DIGEST`. The command reevaluates the cases, rebuilds the preview, checks the segment's attachments across environments, and re-reads the segment before writing. If a fresh preview differs, review it and obtain fresh approval. The CLI uses separate read and update requests, so an external write between those requests is still possible.
4. Open the reported JSON file in `.cohortcart/repairs/`. It records the preview before the write and adds the final status and verification afterwards. An applying or verification-required record calls for inspection of the live state. Retrying an already healthy target returns already-passing.

### Repeat the measured agent workflow

From the repository root, run `bash demo/measure-repair.sh preview` and, after human approval, `bash demo/measure-repair.sh apply APPROVED_DIGEST`. Each phase executes the live CLI workflow and supplies the skill and JSON result to a read-only Codex session. The host runs the Flagsmith commands. Codex presents the approval request and the verification summary. Read the usage object in each turn.completed JSON event. Counts depend on the agent version and session context.

| Successful live phase | Input tokens | Cached input (included in input) | Output tokens |
| --- | ---: | ---: | ---: |
| Preview and approval briefing | 25,844 | 13,952 | 463 |
| Apply and verification briefing | 25,613 | 13,952 | 305 |
| Total | 51,457 | 27,904 | 768 |

These counts cover both agent phases of the demonstrated repair. Fixture setup, engineering work and an earlier unsuccessful benchmark setup are excluded.

## Fresh-clone verification

On 29 November 2026 we cloned GitHub main at `3c521e5` into an empty temporary directory and ran `npm ci`, `npm test` and `npm start` using Node v25.4.0 and npm 11.19.0. All 17 tests passed. Through the running server on loopback port 43186, a synthetic Indian address reached **Order confirmed** in both layouts. The two-step order also reached **Review your order** before submission. These HTTP checks used the public preview with no project env file.

For the separate authenticated check, the clone temporarily referenced the maintainer's ignored `.env.staging` and existing Flagsmith CLI login. `npm run check:staging` passed all four named profiles with zero reported issues. `npm run repair:staging -- preview` returned `already-passing`. This rehearsal used read-only staging commands and the previously captured Track 1 results.
