import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { checkoutServer } from "../app/server.mjs";

const shipping = {
  name: "Maya Ellis",
  address: "17 Market Street",
  city: "San Francisco",
  region: "CA",
  country: "United States",
  postalCode: "94103",
  delivery: "express",
  standard_quote: "400",
  express_quote: "900",
};

async function startCheckout(t, resolveOffer, options) {
  const server = checkoutServer(resolveOffer, { mode: "preview", ...options });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const base = `http://127.0.0.1:${server.address().port}/checkout`;
  const response = await fetch(base);
  const cookie = response.headers.get("set-cookie").split(";")[0];
  await response.text();
  return (flowOrQuery, fields, cookieOverride = cookie) => fetch(
    `${base}?${flowOrQuery.includes("=") ? flowOrQuery : `flow=${flowOrQuery}`}`, {
    method: fields ? "POST" : "GET",
    body: fields ? new URLSearchParams(fields) : undefined,
    headers: { cookie: cookieOverride },
  });
}

test("Flagsmith receives the demo identity and boolean traits and selects checkout layouts", async t => {
  const identities = [];
  const assignedVariants = new Map();
  const checkout = await startCheckout(t, undefined, {
    mode: "flagsmith",
    key: "test-environment",
    request: async (url, options) => {
      assert.equal(url.href, "https://edge.api.flagsmith.com/api/v1/identities/");
      assert.equal(options.headers["X-Environment-Key"], "test-environment");
      assert.equal(options.method, "POST");
      const { identifier, transient, traits } = JSON.parse(options.body);
      assert.equal(transient, true);
      const profile = Object.fromEntries(traits.map(({ trait_key, trait_value }) => [trait_key, trait_value]));
      identities.push({ identifier, ...profile });
      const eligible = profile.signed_in === true && profile.pilot_opt_in === true;
      if (eligible && !assignedVariants.has(identifier)) {
        assignedVariants.set(identifier, assignedVariants.size === 0 ? "one_page" : "two_step");
      }
      return Response.json({ flags: [{
        feature: { name: "checkout_flow" },
        enabled: true,
        feature_state_value: assignedVariants.get(identifier) ?? "two_step",
      }] });
    },
  });
  const guest = await checkout("shopper=guest&flow=one_page");
  const guestHtml = await guest.text();
  assert.match(guestHtml, /data-checkout-flow="two_step"/);
  assert.doesNotMatch(guestHtml, /Preview layout/);
  assert.match(guestHtml, /Demo shopper/);
  for (const profile of ["signed-in", "guest-stale-opt-in"]) {
    const response = await checkout(`shopper=${profile}`);
    assert.match(await response.text(), /data-checkout-flow="two_step"/);
  }

  const firstPilot = await checkout("shopper=pilot");
  assert.match(await firstPilot.text(), /data-checkout-flow="one_page"/);
  const returningPilot = await checkout("shopper=pilot");
  assert.match(await returningPilot.text(), /data-checkout-flow="one_page"/);
  assert.equal(identities[4].identifier, identities[5].identifier);
  assert.deepEqual(identities.slice(1, 5).map(({ signed_in, pilot_opt_in }) => [signed_in, pilot_opt_in]), [
    [false, false], [true, false], [false, true], [true, true],
  ]);

  const secondPilot = await checkout("shopper=pilot", undefined, "shopper=12345678-1234-1234-1234-123456789abc");
  assert.match(await secondPilot.text(), /data-checkout-flow="two_step"/);
  assert.notEqual(identities[6].identifier, identities[5].identifier);
});

test("a live checkout keeps its assigned layout until confirmation even if Flagsmith changes", async t => {
  let publishedFlow = "one_page";
  const checkout = await startCheckout(t, undefined, {
    mode: "flagsmith",
    key: "test-environment",
    request: async () => Response.json({ flags: [{
      feature: { name: "checkout_flow" }, enabled: true, feature_state_value: publishedFlow,
    }] }),
  });
  const page = await checkout("shopper=pilot");
  const assignment = (await page.text()).match(/name="assignment" value="([^"]+)"/)[1];
  publishedFlow = "two_step";

  const tampered = await checkout("shopper=pilot", {
    ...shipping, action: "order", assignment: assignment.replace("one_page", "two_step"),
  });
  assert.equal(tampered.status, 409);
  const wrongProfile = await checkout("shopper=guest", { ...shipping, action: "order", assignment });
  assert.equal(wrongProfile.status, 409);

  const order = await checkout("shopper=pilot", { ...shipping, action: "order", assignment });
  assert.equal(order.status, 200);
  const receipt = await order.text();
  assert.match(receipt, /data-checkout-flow="one_page"/);
  assert.match(receipt, /<h1>Order confirmed<\/h1>/);
  const fresh = await checkout("shopper=pilot");
  assert.match(await fresh.text(), /data-checkout-flow="two_step"/);
});

test("an unavailable Flagsmith endpoint falls back to the original checkout layout", async t => {
  const checkout = await startCheckout(t, undefined, {
    mode: "flagsmith",
    key: "test-environment",
    request: async () => new Response(null, { status: 503 }),
  });
  const response = await checkout("shopper=pilot&flow=one_page");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /data-checkout-flow="two_step"/);
  assert.match(html, /Flagsmith did not return a checkout layout/);
});

test("two-step checkout validates the address, supports editing, then confirms the reviewed order", async t => {
  const checkout = await startCheckout(t, () => false);
  const entry = await checkout("two_step");
  assert.match(await entry.text(), /Continue to review/);

  const invalid = await checkout("two_step", { ...shipping, action: "review", postalCode: "ABC" });
  assert.equal(invalid.status, 422);
  assert.match(await invalid.text(), /id="postalCode-error"/);

  const review = await checkout("two_step", { ...shipping, action: "review" });
  assert.equal(review.status, 200);
  assert.equal(review.headers.get("location"), null);
  const reviewHtml = await review.text();
  assert.match(reviewHtml, /<h1>Review your order<\/h1>/);
  assert.match(reviewHtml, /17 Market Street/);
  assert.match(reviewHtml, /\$41\.00/);
  assert.match(reviewHtml, /name="postalCode" value="94103"/);
  assert.match(reviewHtml, /name="country" value="United States"/);

  const edit = await checkout("two_step", { ...shipping, action: "edit" });
  const editHtml = await edit.text();
  assert.match(editHtml, /Continue to review/);
  assert.match(editHtml, /name="address" value="17 Market Street"/);
  assert.match(editHtml, /value="express" checked/);

  const order = await checkout("two_step", { ...shipping, action: "order" });
  assert.equal(order.status, 200);
  assert.match(await order.text(), /<h1>Order confirmed<\/h1>/);
});

test("one-page checkout accepts an Indian PIN and recovers from a malformed PIN", async t => {
  const checkout = await startCheckout(t, () => false);
  const entry = await checkout("one_page");
  const entryHtml = await entry.text();
  assert.match(entryHtml, /Shipping address/);
  assert.match(entryHtml, /Order summary/);
  assert.match(entryHtml, /Place demo order/);
  assert.doesNotMatch(entryHtml, /Continue to review/);

  const indianShipping = {
    ...shipping,
    address: '17 Market St. & <Unit "B">',
    city: "Baharagora",
    region: "Jharkhand",
    country: "India",
    postalCode: "832101",
  };
  const invalid = await checkout("one_page", { ...indianShipping, action: "order", postalCode: "83210" });
  assert.equal(invalid.status, 422);
  const invalidHtml = await invalid.text();
  assert.match(invalidHtml, /id="postalCode-error">Enter a six-digit Indian PIN code/);
  assert.match(invalidHtml, /17 Market St\. &amp; &lt;Unit &quot;B&quot;&gt;/);
  assert.match(invalidHtml, /name="country" value="India"/);
  assert.match(invalidHtml, /value="express" checked/);

  const order = await checkout("one_page", { ...indianShipping, action: "order" });
  assert.equal(order.status, 200);
  const receipt = await order.text();
  assert.match(receipt, /<h1>Order confirmed<\/h1>/);
  assert.match(receipt, /\$41\.00/);
  assert.match(receipt, /Start another checkout/);
});

test("two-step checkout preserves an alphanumeric postal code through review and edit", async t => {
  const checkout = await startCheckout(t, () => false);
  const details = { ...shipping, city: "London", region: "", country: "United Kingdom", postalCode: "SW1A 1AA" };
  const review = await checkout("two_step", { ...details, action: "review" });
  assert.equal(review.status, 200);
  assert.match(await review.text(), /London SW1A 1AA<br>\s*United Kingdom/);

  const edit = await checkout("two_step", { ...details, action: "edit" });
  const editHtml = await edit.text();
  assert.match(editHtml, /name="country" value="United Kingdom"/);
  assert.match(editHtml, /name="postalCode" value="SW1A 1AA"/);

  const order = await checkout("two_step", { ...details, action: "order" });
  assert.equal(order.status, 200);
  assert.match(await order.text(), /<h1>Order confirmed<\/h1>/);
});

test("one-page checkout accepts an address without a region or postal code", async t => {
  const checkout = await startCheckout(t, () => false);
  const order = await checkout("one_page", {
    ...shipping, city: "Kowloon", country: "Hong Kong", region: "", postalCode: "", action: "order",
  });
  assert.equal(order.status, 200);
  assert.match(await order.text(), /<h1>Order confirmed<\/h1>/);
});

for (const flow of ["two_step", "one_page"]) {
  test(`${flow} retains the shopper and asks them to review a changed delivery quote`, async t => {
    let offer = false;
    const shoppers = new Set();
    const checkout = await startCheckout(t, identifier => {
      shoppers.add(identifier);
      return offer;
    });
    const details = { ...shipping, delivery: "standard" };
    const initial = await checkout(flow);
    assert.match(await initial.text(), /\$36\.00/);
    if (flow === "two_step") {
      const review = await checkout(flow, { ...details, action: "review" });
      assert.match(await review.text(), /Review your order/);
    }

    offer = true;
    const stale = await checkout(flow, { ...details, action: "order" });
    assert.equal(stale.status, 409);
    const refreshed = await stale.text();
    assert.match(refreshed, /Your delivery price changed/);
    assert.match(refreshed, /name="standard_quote" value="0"/);
    assert.match(refreshed, /name="address" value="17 Market Street"/);
    assert.doesNotMatch(refreshed, /Order confirmed/);

    const order = await checkout(flow, { ...details, action: "order", standard_quote: "0" });
    assert.equal(order.status, 200);
    assert.match(await order.text(), /class="total">\$32\.00/);
    assert.equal(shoppers.size, 1);
  });
}
