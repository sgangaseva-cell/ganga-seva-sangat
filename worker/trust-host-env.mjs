const GSS_PRODUCTION_TRUST_HOSTS = new Set([
  "gangasevasangat.com",
  "www.gangasevasangat.com",
  "site.gangasevasangat.com"
]);

/**
 * Select Trust-only backend bindings by the actual request hostname.
 *
 * Production aliases must never fall back to the staging D1/R2/secret when a
 * production binding is missing. Returning undefined makes the existing
 * health/API guards fail closed. Every other host (including staging and
 * workers.dev preview URLs) keeps the existing staging bindings.
 */
export function trustEnvForRequest(request, env) {
  const hostname = new URL(request.url).hostname.toLowerCase();
  const production = GSS_PRODUCTION_TRUST_HOSTS.has(hostname);

  return {
    AI: env.AI,
    ASSETS: env.ASSETS,
    DB: production ? env.PRODUCTION_DB : env.DB,
    TRUST_ADMIN_KEY: production ? env.PRODUCTION_TRUST_ADMIN_KEY : env.TRUST_ADMIN_KEY,
    TRUST_MEDIA_BUCKET: production
      ? env.PRODUCTION_TRUST_MEDIA_BUCKET
      : env.TRUST_MEDIA_BUCKET,
    GSS_TRUST_ENVIRONMENT: production ? "production" : "staging"
  };
}

export function isProductionTrustHost(hostname) {
  return GSS_PRODUCTION_TRUST_HOSTS.has(String(hostname || "").toLowerCase());
}
