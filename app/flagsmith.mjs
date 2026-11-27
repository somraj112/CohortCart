// Resolve the offer per shopper. The standard rate is the offline default.
export async function freeShipping(identifier, key = process.env.FLAGSMITH_ENVIRONMENT_KEY) {
  if (!key) return false;
  const url = new URL("https://edge.api.flagsmith.com/api/v1/identities/");
  url.searchParams.set("identifier", identifier);
  try {
    const response = await fetch(url, {
      headers: { "X-Environment-Key": key },
      signal: AbortSignal.timeout(1800),
    });
    if (!response.ok) return false;
    const { flags } = await response.json();
    return flags.some(flag => flag.feature.name === "free_shipping" && flag.enabled === true);
  } catch {
    return false;
  }
}
