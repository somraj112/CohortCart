# Run the checkout demo

Start the app with `npm start` and open [CohortCart](http://127.0.0.1:3000/checkout). Use **Preview layout** or open a layout directly.

- [Two-step](http://127.0.0.1:3000/checkout?flow=two_step) opens the shipping form. Select **Continue to review** to verify the address and total. You can edit the shipping details or select **Place demo order**.
- [One-page](http://127.0.0.1:3000/checkout?flow=one_page) shows shipping and the order summary together. Select **Place demo order** directly.

Use made-up address details and enter your country or territory. Both layouts accept local postal codes. Leave the region or postal code blank if it doesn’t apply.

To demonstrate validation, enter **India** and PIN `83210`. The form flags the PIN and keeps your other details. Change it to `832101` and proceed to the confirmation. For a US address, try ZIP `941` and then `94103`.

## Delivery pricing

The $32 canvas tote costs $36 with standard delivery or $41 with express. The summary updates when you change the delivery method. If the quoted price changes before you place an order, checkout shows the latest total for you to confirm.

Optional Flagsmith shipping offer: enable the boolean `free_shipping` flag for the intended identities. Copy `.env.example` to `.env`, set `FLAGSMITH_ENVIRONMENT_KEY`, and run `node --env-file=.env app/server.mjs`. Each browser receives a shopper cookie. A missing key or unavailable flag service uses the standard rate. Checkout layout selection in this demo uses the local preview control.
