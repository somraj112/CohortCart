# CohortCart

CohortCart is a demo shop for comparing two-step and one-page checkout. Both layouts sell the same canvas tote and use the same shipping options and address validation.

## Run locally

Use Node.js 20.19 or newer.

```sh
npm ci
npm start
```

Open [the checkout](http://127.0.0.1:3000/checkout) and use **Preview layout** to switch between **Two-step** and **One-page**. Checkout confirms simulated orders without charging or shipping anything.

Run `npm test` to verify both checkout paths. See the [demo guide](docs/demo.md) for a walkthrough.

## Flagsmith targeting

Use `CHECKOUT_MODE=flagsmith` to assign layouts through `checkout_flow`. The [Flagsmith setup guide](docs/flagsmith.md) covers the experiment and staging environments and the demo shopper profiles.

See the [pilot checkout experiment](docs/experiment.md) for the observed results and reproduction commands.

## Check the staging audience

Run `npm run check:staging` to evaluate the checkout policy against Flagsmith. The [Track 4 walkthrough](docs/demo.md#track-4-targeting-regression) includes the live stale-opt-in counterexample, verified restoration and measured agent usage.

To preview a repair for the stale-opt-in violation, run `npm run repair:staging -- preview`. The [approval walkthrough](docs/demo.md#feature-5--approve-and-verify-a-repair) includes the commands and measured token usage. The [verified repair audit](docs/staging-repair.json) contains the four live before-and-after evaluations.
