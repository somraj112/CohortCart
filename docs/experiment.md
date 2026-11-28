# Does one-page checkout increase completed demo orders?

[Flagsmith experiment 1548](https://app.flagsmith.com/project/56892/environment/NaCfqtQ2yK9raviqFSYQ6Z/experiments/1548) runs in **Checkout Experiment** in CohortCart project 56892. All traffic reported here was simulated on 28 November 2026.

## Audience and measurement

The hypothesis was that removing the separate review step would increase the proportion of exposed pilot shoppers who complete a demo order. Flagsmith copied the ALL rules of `checkout-experiment-pilot` at launch. Both `signed_in` and `pilot_opt_in` must be true. The rollout enrolls 100% of eligible identities and assigns equal weights to control (value `two_step`) and treatment (key and value `one_page`). The previous experiment-environment flag override was removed. Staging has a separate segment override for the targeting regression demo.

The Node SDK evaluates the profile-specific synthetic identity. The checkout records exposure after the server finishes sending the assigned checkout page, using Flagsmith's variant key and experiment ID. This measures page delivery, not browser attention. The app signs the enrollment and layout with the identity so review, edits and retries retain their assignment. Successful server-confirmed demo orders generate `checkout_completed`. Recoverable validation or delivery-price errors generate `checkout_error`. Address and order form contents stay out of telemetry. The connected Flagsmith warehouse receives all three event types.

The wizard supports one primary metric. **Completed demo order** is an occurrence metric, so repeat events count once per identity. **Recoverable checkout error** is a separate occurrence metric with lower preferred. The batch script counts distinct shoppers who experienced an error, including those who later completed their order.

## Smoke check

Before measured traffic, SDK evaluations in the live environment returned `two_step` and `inExperiment=false` for a guest, a signed-in shopper without opt-in, and a guest with stale opt-in. Each also received a signed outside-experiment assignment through the checkout. Two eligible shoppers saw opposite layouts, submitted a malformed Indian PIN, corrected it and completed an order. The warehouse received six events of three types. The experiment dashboard showed one exposure and 100% completion in each arm.

## Measured batch

Run label `pilot-batch-01`, fixed sample of 200 new pilot identities. Random draws are derived from the run label, shopper index and interaction name. Every shopper has an 85% probability of continuing at each actionable screen, an 8% chance of mistyping the PIN on the first submission, and the same 85% continuation probability when asked to retry. Only the two-step layout presents a separate review screen. Each successful order uses the quote rendered on its form. The real app handles all GETs and POSTs.

| Batch-only observations | Two-step | One-page |
| --- | ---: | ---: |
| Exposed shoppers | 117 | 83 |
| Completed orders | 87 (74.36%) | 67 (80.72%) |
| Shoppers with recoverable errors | 9 (7.69%) | 5 (6.02%) |

One-page completion was 6.37 percentage points higher and error incidence was 1.67 points lower. Under this simulator, an extra interaction creates an extra opportunity for abandonment. The run shows how the measurement works. Real shopper behavior and the true completion advantage remain uncertain. Equal assignment weights allow unequal group sizes. The dashboard also includes the two smoke shoppers.

## Verified Flagsmith results

At 10:03 UTC on 28 November, the dashboard reported 202 enrolled identities. Adding the two smoke shoppers to the batch gives exactly the observed denominators and rounded completion rates.

| Flagsmith primary metric | Exposures | Completion rate | Win probability |
| --- | ---: | ---: | ---: |
| Control | 118 | 74.6% (88 completed) | 15% |
| One-page | 84 | 81.0% (68 completed) | 85% |

Flagsmith reported +8.5% relative lift for one-page, with a 95% credible interval from −7.6% to +24.7%. Both a decline and an improvement remain plausible. Keep the pilot running before making a broader release decision.

![Flagsmith dashboard with the pilot audience, split and live analysis](experiment-results.jpg)

## Reproduce

Install dependencies with `npm ci`. In the ignored `.env.experiment`, use the Checkout Experiment SDK environment key, `CHECKOUT_MODE=flagsmith` and `CHECKOUT_EXPERIMENT_ENABLED=true`. Run the interactive checkout with `node --env-file=.env.experiment app/server.mjs`. Leave experiment collection disabled when running staging or preview.

```sh
node --env-file=.env.experiment demo/seed-traffic.mjs smoke example-smoke
# Check the warehouse and experiment dashboard before starting a measured batch.
node --env-file=.env.experiment demo/seed-traffic.mjs measure example-batch 200
```

The driver starts a loopback checkout server with the experiment settings and closes the SDK after the run. Each new label produces new synthetic identities. Reusing a label repeats the shopper identities and decisions and can add events to existing identities. Additional runs change the live dashboard totals.

[Official coding-agent setup guide](https://docs.flagsmith.com/experimentation/set-up-with-a-coding-agent)
