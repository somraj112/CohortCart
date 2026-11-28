# Configure Flagsmith checkout targeting

CohortCart sends a synthetic shopper identifier and two boolean traits to the Flagsmith SDK API. The signed-in and opt-in states are demo profiles. Each profile has its own Flagsmith identity, derived from the browser's shopper cookie. The checkout address stays in the app.

## Configure the project

In a Flagsmith project named **CohortCart**, create two non-production environments named **Checkout Experiment** and **Checkout Staging**. Create and enable the `checkout_flow` flag with a string default of `two_step` and a multivariate treatment with key and value `one_page`. Set the environment-wide allocation of `one_page` to **0%** in both environments. The default value supplies the control.

Create two distinct segments with an **ALL** rule requiring both `signed_in = true` and `pilot_opt_in = true`. Add the following overrides from the flag's **Segment Overrides** tab in each environment.

| Environment | Segment | `one_page` allocation for this segment |
| --- | --- | ---: |
| Checkout Experiment | `checkout-experiment-pilot` | No flag override. Select the segment as the experiment audience. |
| Checkout Staging | `checkout-staging-pilot` | 100% |

The staging allocation makes the future targeting regression demo deterministic. Keep each segment attached to its designated environment. Avoid identity overrides for these test shoppers, since identity overrides take precedence over segments.

[Create multivariate flags](https://docs.flagsmith.com/managing-flags/core-management) · [Configure segment overrides](https://docs.flagsmith.com/flagsmith-concepts/segments)

## Run the app against a Flagsmith environment

Copy `.env.example` to the ignored local file `.env`. Set `CHECKOUT_MODE=flagsmith` and put the environment's **SDK environment key** from **Environment Settings** in `FLAGSMITH_ENVIRONMENT_KEY`.

```sh
node --env-file=.env app/server.mjs
```

Open [checkout](http://127.0.0.1:3000/checkout) and select each profile under **Demo shopper**.

| Profile | `signed_in` | `pilot_opt_in` | Clean experiment | Clean staging |
| --- | --- | --- | --- | --- |
| Guest | false | false | `two_step` | `two_step` |
| Signed in | true | false | `two_step` | `two_step` |
| Guest with stale opt-in | false | true | `two_step` | `two_step` |
| Pilot | true | true | `two_step` or `one_page` | `one_page` |

On **Pilot** in Checkout Experiment, use **Start as a new shopper** to sample a new identity until both layouts appear. Reloading without that action reuses the cookie and identity. An open form retains its assigned layout through review and confirmation. Use a fresh checkout tab after restarting the server.

The manual layout links are available in the default `preview` mode. In Flagsmith mode, a missing or invalid flag response starts the shopper on the original layout and shows a status message. To check both real environments from the same machine, use separate ignored env files and a distinct `PORT` for each running instance.

## Evaluate a shopper with the CLI

With the [Flagsmith CLI](https://flagsmith.github.io/flagsmith-cli/) installed, set its `FLAGSMITH_ENVIRONMENT` to the chosen SDK environment key. These commands evaluate transient demo identities and print just the returned value.

```sh
flagsmith evaluate checkout_flow --identity guest-stale-opt-in-smoke \
  --trait signed_in=false --trait pilot_opt_in=true --jq .value
flagsmith evaluate checkout_flow --identity pilot-smoke \
  --trait signed_in=true --trait pilot_opt_in=true --jq .value
```

In clean staging the first command should print `two_step` and the second `one_page`. During experiment setup, use several distinct eligible identities to confirm the split returns both values. See [the experiment report](experiment.md) for SDK event collection and live results.

[Flagsmith CLI evaluation reference](https://flagsmith.github.io/flagsmith-cli/evaluate/)
