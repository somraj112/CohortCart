---
name: flagsmith-targeting-check
description: Check a Flagsmith flag against a YAML audience policy with transient identities, inspect its segment rules, and report a reproducible counterexample. Use before a rollout or to verify a targeting repair.
---

Run the read-only checker from a project with Node, yaml and the official Flagsmith CLI available on PATH. In CohortCart, run `npm ci` at setup and `npm run --silent check:staging` for each check. Elsewhere run `node scripts/check.mjs PATH_TO_POLICY` from the skill directory with the intended SDK key in FLAGSMITH_ENVIRONMENT_KEY. Sign into the CLI for management reads.

The policy binds the project, feature and environment key fingerprint. Declare boolean trait names and one named identity, complete trait assignment and expected enabled/value pair for every combination. See CohortCart's demo/checkout-policy.yaml. The checker inspects the live flag and attached segments, then passes the specified traits to CLI evaluate. Each call uses a narrow jq projection. The report contains all cases for regression comparison.

- Exit 0 means the named cases passed. State the number evaluated and the boolean domain. Other identities, absent traits and different trait types are outside that claim.
- Exit 1 means a concrete mismatch. Show the counterexample's identity, traits, expectation and observation. Include any incomplete coverage.
- Exit 2 means inconclusive. Explain which configuration or case could not be checked. Check CLI sign-in, the environment fingerprint and unsupported targeting conditions.

Before any change, show the exact environment, rule edit, affected flag and intended restoration and obtain approval. Re-run the original policy with identical identities after a change. In CohortCart, verifying the eligible pilot still receives one_page catches an accidental global disable.

### Approved CohortCart repair

Run `npm run --silent repair:staging -- preview`. The command recognizes the specific stale-opt-in leak and checks the project-wide attachments of segment 1207702. Show its before and after rules, four case results and approval digest. A passing preview needs no action. For an unrecognized or incomplete result, inspect the evidence before proposing another change.

When the developer approves that exact preview, run `npm run --silent repair:staging -- apply APPROVED_DIGEST`. A different digest means the preview changed. Present the new evidence for a fresh decision. The command re-reads the rules before writing and saves a local JSON audit in .cohortcart/repairs. Read the verification results for both the failing guest and the unaffected identities. If verification fails after a write, inspect current state and the audit before taking further action.
