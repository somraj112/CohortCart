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

async function startCheckout(t, resolveOffer) {
  const server = checkoutServer(resolveOffer);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const base = `http://127.0.0.1:${server.address().port}/checkout`;
  const response = await fetch(base);
  const cookie = response.headers.get("set-cookie").split(";")[0];
  await response.text();
  return (flow, fields) => fetch(`${base}?flow=${flow}`, {
    method: fields ? "POST" : "GET",
    body: fields ? new URLSearchParams(fields) : undefined,
    headers: { cookie },
  });
}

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
