# Record the CohortCart demo

Aim for three minutes. This cut uses live checkout, the measured experiment, and a replay of the saved staging repair. It works while staging is healthy.

## Set up before recording

- **Browser, tabs 1 and 2.** Run `npm start` in VS Code. Open [two-step](http://127.0.0.1:3000/checkout?flow=two_step) and [one-page](http://127.0.0.1:3000/checkout?flow=one_page). Prefill both with Maya, 17 Demo Lane, Ranchi, India, PIN 832101 and Standard delivery.
- **Browser, tab 3.** Open [Flagsmith experiment 1548](https://app.flagsmith.com/project/56892/environment/NaCfqtQ2yK9raviqFSYQ6Z/experiments/1548) in **CohortCart → Checkout Experiment → Experiments**. Use the [captured results](experiment-results.jpg) when narrating the November 28 numbers if the live totals differ.
- **VS Code.** Open the README in Markdown Preview, the [policy](../demo/checkout-policy.yaml), the [skill](../skills/flagsmith-targeting-check/SKILL.md), and the [staging repair audit](staging-repair.json). Keep the [token table](demo.md#repeat-the-measured-agent-workflow) ready. For the terminal close-up below, run the commands once and leave their output visible. The live check uses your staging CLI login. Keep env files off camera.

## Shot list and voiceover

| Time | Show or do | Say |
| --- | --- | --- |
| 0:00–0:15 | VS Code README preview. Point to the two track names, then switch to the shop. | “CohortCart sells one canvas tote. We changed one thing: how many steps it takes to order. We wanted to know whether more shoppers would finish, and whether we could keep that change inside our pilot.” |
| 0:15–0:45 | Browser tab 1: click **Continue to review**, then **Place demo order**. Tab 2: point to the same tote, address and total, click **Place demo order**. | “Maya uses the same address and delivery option twice. In the original checkout, she reviews the order on a separate screen. In one-page checkout, she can place it here. Both paths finish with a server-confirmed demo order.” |
| 0:45–1:20 | Flagsmith **Checkout Experiment**. Point to the pilot audience, 50/50 weights, then the two rows under **Analysis**. | “Flagsmith split signed-in shoppers who opted in. Our simulated shoppers followed the same behavior rules in both layouts. In the recorded run, 88 of 118 finished two-step checkout, and 68 of 84 finished one-page. Flagsmith gave one-page an 85 percent chance to be best. The interval still included a decline, so our decision was to keep the pilot running.” |
| 1:20–1:42 | VS Code, checkout policy. Highlight the stale-opt-in guest and pilot. Briefly show the skill instructions. | “Now switch to Checkout Staging. Here every eligible pilot should get one-page. This guest still has an old opt-in, but is signed out. The policy says two-step. Our skill asks Flagsmith to evaluate all four profiles.” |
| 1:42–2:22 | Terminal, saved audit command below. Point to the failing row, the before/after rules, then the verified guest and pilot. | “This is the audit from our staging demo. The segment checked opt-in alone, and Flagsmith gave this guest one-page. The skill showed the exact edit: also require signed-in. I approved that preview. The repair command rechecked the segment, applied the rule, and tested the same identities again. The guest got two-step. The pilot kept one-page.” |
| 2:22–2:50 | Show the live staging check in the terminal, then the measured token table. | “Here’s the current staging check. All four profiles pass. Across the approval and verification briefings, Codex used 51,457 input tokens, including 27,904 cached, and 768 output tokens. The host ran the CLI commands, and Codex explained their results.” |
| 2:50–3:00 | Return to the GitHub README. Point to **Results and dashboard snapshot** and **Repair evidence**. | “You can try both checkouts locally. The README links to the experiment and the repair audit so you can check both outcomes yourself.” |

### Terminal close-ups

From the repo root, use these commands for compact output with `jq`:

```sh
jq '{guest: (.plan.report.results[] | select(.status=="fail") | {identity,traits,expected:.expected.value,observed:.observed.value}), before: [.plan.before.rules[].conditions[].property], after: [.plan.after.rules[].conditions[].property], status, verified: [.verification.results[] | {identity,layout:.observed.value}]}' docs/staging-repair.json

npm run --silent check:staging | jq '{environment,status,evaluated,profiles:[.results[]|{identity,layout:.observed.value}]}'
```

If you want new footage of the actual approval prompt, follow the [two-terminal staging walkthrough](demo.md#feature-5--approve-and-verify-a-repair) and record the preview, your approval and the verification as separate cuts. The saved-audit version above needs no staging edits.
