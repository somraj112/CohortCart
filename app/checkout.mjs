const subtotal = 3200;
const usd = cents => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const deliveryOptions = [
  { value: "standard", label: "Standard", estimate: "3–5 business days" },
  { value: "express", label: "Express", estimate: "1–2 business days" },
];

const addressFields = [
  { name: "name", label: "Full name", autocomplete: "name", max: 100 },
  { name: "address", label: "Street address", autocomplete: "street-address", max: 150, hint: "Include an apartment or unit number if needed." },
  { name: "city", label: "City or locality", autocomplete: "address-level2", max: 80 },
  { name: "region", label: "State or region", autocomplete: "address-level1", max: 80, optional: true, hint: "Optional" },
  { name: "country", label: "Country or territory", autocomplete: "country-name", max: 100 },
  { name: "postalCode", label: "Postal code", autocomplete: "postal-code", max: 24, optional: true, hint: "Optional. Use your local PIN, ZIP, or postcode." },
];

const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = value => value.replace(/[&<>"']/g, character => entities[character]);

export const checkoutFlows = ["two_step", "one_page"];
export const shopperProfiles = {
  guest: { label: "Guest", traits: { signed_in: false, pilot_opt_in: false } },
  "signed-in": { label: "Signed in", traits: { signed_in: true, pilot_opt_in: false } },
  pilot: { label: "Pilot", traits: { signed_in: true, pilot_opt_in: true } },
  "guest-stale-opt-in": { label: "Guest with stale opt-in", traits: { signed_in: false, pilot_opt_in: true } },
};

export function shippingCost(delivery, free) {
  if (delivery === "express") return 900;
  return free ? 0 : 400;
}

export function readCheckout(form) {
  const address = {};
  const errors = {};
  for (const { name, label, max, optional } of addressFields) {
    const value = (form.get(name) ?? "").trim();
    address[name] = value.slice(0, max);
    if (!value && !optional) errors[name] = `Enter your ${label.toLowerCase()}.`;
    else if (value.length > max) errors[name] = `Use ${max} characters or fewer.`;
  }
  if (address.postalCode && !errors.postalCode) {
    const country = address.country.toLowerCase().replaceAll(".", "");
    if (["india", "in"].includes(country) && !/^\d{3} ?\d{3}$/.test(address.postalCode)) {
      errors.postalCode = "Enter a six-digit Indian PIN code, such as 832101.";
    } else if (["united states", "united states of america", "us", "usa"].includes(country) &&
      !/^\d{5}(?:-\d{4})?$/.test(address.postalCode)) {
      errors.postalCode = "Enter a US ZIP code in the format 94103 or 94103-1234.";
    }
  }

  const delivery = form.get("delivery");
  if (!deliveryOptions.some(option => option.value === delivery)) {
    errors.delivery = "Choose a delivery method.";
  }
  return { address, delivery: errors.delivery ? "standard" : delivery, errors };
}

function renderField({ name, label, autocomplete, max, hint, optional }, address, errors) {
  const description = [hint && `${name}-hint`, errors[name] && `${name}-error`].filter(Boolean).join(" ");
  return `<div class="field field-${name}">
    <label for="${name}">${label}</label>
    <input id="${name}" name="${name}" value="${escapeHtml(address[name] ?? "")}"
      autocomplete="${autocomplete}" maxlength="${max}"${optional ? "" : " required"}
      ${description ? `aria-describedby="${description}"` : ""}
      ${errors[name] ? 'aria-invalid="true"' : ""}>
    ${hint ? `<p class="hint" id="${name}-hint">${hint}</p>` : ""}
    ${errors[name] ? `<p class="field-error" id="${name}-error">${errors[name]}</p>` : ""}
  </div>`;
}

function renderDeliveryOptions({ delivery, free, errors }) {
  return `<fieldset class="delivery-options"${errors.delivery ? ' aria-describedby="delivery-error"' : ""}>
    <legend>Delivery method</legend>
    ${deliveryOptions.map(({ value, label, estimate }) => `<label class="delivery-option">
      <input type="radio" name="delivery" value="${value}"${delivery === value ? " checked" : ""} required>
      <span><strong>${label}</strong><small>${estimate}</small></span>
      <span>${usd(shippingCost(value, free))}</span>
    </label>`).join("")}
    ${errors.delivery ? `<p class="field-error" id="delivery-error">${errors.delivery}</p>` : ""}
  </fieldset>`;
}

function renderPrice(delivery, free) {
  const shipping = shippingCost(delivery, free);
  const { label } = deliveryOptions.find(option => option.value === delivery);
  return `<dl class="price price-${delivery}">
    <dt>${label} delivery</dt><dd>${usd(shipping)}</dd>
    <dt class="total">Total</dt><dd class="total">${usd(subtotal + shipping)}</dd>
  </dl>`;
}

function renderSummary({ delivery, free, editable, action = "" }) {
  return `<aside class="card summary" aria-labelledby="order-summary">
    <h2 id="order-summary">Order summary</h2>
    <div class="product">
      <img src="/market-tote.jpg" alt="" width="72" height="72">
      <div><strong>Canvas market tote</strong><span>Natural canvas · Qty 1</span></div>
      <span>${usd(subtotal)}</span>
    </div>
    ${editable ? deliveryOptions.map(({ value }) => renderPrice(value, free)).join("") : renderPrice(delivery, free)}
    ${action}
  </aside>`;
}

function renderAddress({ address, delivery, free, errors, review }) {
  const heading = review ? "Shipping details" : "Shipping address";
  const locality = [address.city, address.region].filter(Boolean).join(", ");
  const localityAndPostalCode = [locality, address.postalCode].filter(Boolean).join(" ");
  return `<section class="card" aria-labelledby="shipping-heading">
    <h2 id="shipping-heading">${heading}</h2>
    ${review ? `<address>
      <strong>${escapeHtml(address.name)}</strong><br>
      ${escapeHtml(address.address)}<br>
      ${escapeHtml(localityAndPostalCode)}<br>
      ${escapeHtml(address.country)}
    </address>
    ${addressFields.map(({ name }) => `<input type="hidden" name="${name}" value="${escapeHtml(address[name])}">`).join("")}
    <input type="hidden" name="delivery" value="${delivery}">` :
    `<div class="fields">${addressFields.map(field => renderField(field, address, errors)).join("")}</div>
    ${renderDeliveryOptions({ delivery, free, errors })}`}
    ${deliveryOptions.map(({ value }) => `<input type="hidden" name="${value}_quote" value="${shippingCost(value, free)}">`).join("")}
  </section>`;
}

export function renderCheckout({
  flow, delivery = "standard", free, stage = "address", address = {}, errors = {}, notice, shopper,
}) {
  const review = stage === "review";
  const confirmed = stage === "confirmed";
  const onePage = flow === "one_page";
  const title = confirmed ? "Order confirmed" : review ? "Review your order" : "Checkout";
  const checkoutUrl = shopper ? `/checkout?shopper=${shopper.profile}` : `/checkout?flow=${flow}`;
  const hasErrors = Object.keys(errors).length > 0;
  const placeOrder = review || onePage;
  const action = `<div class="actions">
    <button class="primary" name="action" value="${placeOrder ? "order" : "review"}">
      ${placeOrder ? "Place demo order" : "Continue to review"}
    </button>
    ${review ? '<button name="action" value="edit">Edit shipping details</button>' : ""}
  </div>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} · CohortCart</title>
  <link rel="stylesheet" href="/checkout.css">
</head>
<body>
  <header class="site-header"><div class="header-inner">
    <a class="brand" href="${checkoutUrl}">CohortCart</a><span>Demo store</span>
  </div></header>
  <main data-checkout-flow="${flow}">
    <div class="page-header">
      <div>
        ${!confirmed && !onePage ? `<ol class="steps" aria-label="Checkout progress">
          <li${review ? "" : ' aria-current="step"'}>Address</li>
          <li${review ? ' aria-current="step"' : ""}>Review</li>
        </ol>` : ""}
        <h1>${title}</h1>
      </div>
      ${stage === "address" && shopper ? `<nav class="preview" aria-label="Demo shopper">
        <span>Demo shopper</span>
        <div>${Object.entries(shopperProfiles).map(([profile, { label }]) =>
          `<a href="/checkout?shopper=${profile}"${profile === shopper.profile ? ' aria-current="page"' : ""}>${label}</a>`).join("")}</div>
        <a class="new-shopper" href="${checkoutUrl}&amp;new=1">Start as a new shopper</a>
      </nav>` : stage === "address" ? `<nav class="preview" aria-label="Preview checkout layout">
        <span>Preview layout</span>
        <div>
          <a href="/checkout?flow=two_step"${onePage ? "" : ' aria-current="page"'}>Two-step</a>
          <a href="/checkout?flow=one_page"${onePage ? ' aria-current="page"' : ""}>One-page</a>
        </div>
      </nav>` : ""}
    </div>
    ${stage === "address" && shopper?.usingFallback ?
      '<p role="status" class="notice">Flagsmith did not return a checkout layout. Using two-step checkout.</p>' : ""}
    ${hasErrors || notice ? `<p role="alert" class="notice">${notice ?? "Check the highlighted fields and try again."}</p>` : ""}
    ${confirmed ? `<div class="layout">
      <section class="card receipt">
        <h2>Thank you, ${escapeHtml(address.name)}.</h2>
        <p>Your test order is complete. No payment was collected and nothing will be shipped.</p>
        <a href="${checkoutUrl}">Start another checkout</a>
      </section>
      ${renderSummary({ delivery, free })}
    </div>` :
    `<form class="layout${review ? "" : " editable"}" method="post" action="${checkoutUrl}">
      ${shopper ? `<input type="hidden" name="assignment" value="${shopper.assignment}">` : ""}
      ${renderAddress({ address, delivery, free, errors, review })}
      ${renderSummary({ delivery, free, editable: !review, action })}
    </form>
    <p class="demo-note">Demo orders don’t require payment.</p>`}
  </main>
</body>
</html>`;
}
