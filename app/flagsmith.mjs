const cloudSdkUrl = "https://edge.api.flagsmith.com/api/v1/";

async function identityFlags(identifier, {
  key = process.env.FLAGSMITH_ENVIRONMENT_KEY,
  apiUrl = process.env.FLAGSMITH_SDK_API_URL,
  traits,
  request = fetch,
} = {}) {
  if (!key) return null;
  const base = apiUrl || cloudSdkUrl;
  const options = {
    headers: { "X-Environment-Key": key },
    signal: AbortSignal.timeout(1800),
    redirect: "error",
  };
  if (traits) {
    options.method = "POST";
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify({
      identifier,
      transient: true,
      traits: Object.entries(traits).map(([trait_key, trait_value]) => ({ trait_key, trait_value })),
    });
  }

  try {
    const url = new URL("identities/", base.endsWith("/") ? base : `${base}/`);
    if (!traits) url.searchParams.set("identifier", identifier);
    const response = await request(url, options);
    if (!response.ok) return null;
    const { flags } = await response.json();
    return Array.isArray(flags) ? flags : null;
  } catch {
    return null;
  }
}

const getFlag = (flags, name) => flags?.find(flag => flag?.feature?.name === name);

export async function freeShipping(identifier, key) {
  const flags = await identityFlags(identifier, { key });
  return getFlag(flags, "free_shipping")?.enabled === true;
}

export async function evaluateCheckout(identifier, traits, options) {
  const flags = await identityFlags(identifier, { ...options, traits });
  const checkout = getFlag(flags, "checkout_flow");
  const value = checkout?.feature_state_value;
  const hasLayout = checkout?.enabled === true && (value === "two_step" || value === "one_page");
  return {
    flow: hasLayout ? value : "two_step",
    free: getFlag(flags, "free_shipping")?.enabled === true,
    usingFallback: !hasLayout && checkout?.enabled !== false,
  };
}
