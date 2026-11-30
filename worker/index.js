export default {
  async fetch(request, env) {
    // Main Trust website staging is static-only. No Assistance APIs, D1, or secrets.
    if (new URL(request.url).pathname.startsWith("/api/")) {
      return new Response("Not Found", {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
      });
    }
    return env.ASSETS.fetch(request);
  }
};
