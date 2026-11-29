# CohortCart

CohortCart is a one-item demo shop built for ToggleWar. One Flagsmith flag, `checkout_flow`, answers two questions: does removing the review step help shoppers finish checkout, and does the new layout reach only the intended pilot?

| Track | What we built | What we observed |
| --- | --- | --- |
| **1 · Checkout experiment** | Flagsmith split signed-in, opted-in identities between two-step and one-page checkout. | Across 202 simulated shoppers, 88/118 completed two-step checkout (74.6%) and 68/84 completed one-page checkout (81.0%). Flagsmith gave one-page an 85% chance to be best. We kept the pilot running because the credible interval included a decline. [Results and dashboard snapshot](docs/experiment.md) |
| **4 · Targeting skill** | A coding agent checks four shopper profiles through the Flagsmith CLI in a separate staging environment. | A guest with stale opt-in received one-page checkout. After an approved rule change, the same guest received two-step and the eligible pilot retained one-page. [Agent skill](skills/flagsmith-targeting-check/SKILL.md) · [Repair evidence](docs/staging-repair.json) |

## Try both checkouts

Use Node.js 20.19 or newer. The local preview works without a Flagsmith account.

```sh
git clone https://github.com/somraj112/CohortCart.git
cd CohortCart
npm ci
npm start
```

Open [the shop](http://127.0.0.1:3000/checkout). Use **Preview layout** to switch between **Two-step** and **One-page**. Enter a made-up address and place a demo order. Both layouts sell the same tote and accept international addresses.

Run `npm test` in another terminal to check both checkout flows, targeting and repair. For authenticated live checks, see the [Flagsmith setup](docs/flagsmith.md) and [staging walkthrough](docs/demo.md#track-4-targeting-regression).

[Fresh-clone verification](docs/demo.md#fresh-clone-verification) · [Three-minute demo script](docs/video.md)
