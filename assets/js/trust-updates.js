(() => {
  "use strict";
  const make = (tag, cls, value) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (value !== undefined && value !== null) el.textContent = String(value);
    return el;
  };
  const safeUrl = (value) => {
    try {
      const url = new URL(String(value || ""), location.origin);
      return url.origin === location.origin || url.protocol === "https:" ? url.href : "";
    } catch { return ""; }
  };
  const dateLabel = (value) => {
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? String(value)
      : new Intl.DateTimeFormat("hi-IN", { day: "numeric", month: "short", year: "numeric" }).format(date);
  };
  async function init() {
    const anchor = document.querySelector("#seva");
    if (!anchor || document.querySelector("#trust-updates")) return;
    const section = make("section", "trust-public-updates");
    section.id = "trust-updates";
    const wrap = make("div", "wrap");
    wrap.append(make("span", "eyebrow", "Trust Updates • आधिकारिक सूचनाएँ"));
    const heading = make("h2");
    heading.append(make("span", "hindi", "ट्रस्ट की नवीनतम सूचनाएँ।"), document.createTextNode(" Latest Trust Updates"));
    wrap.append(heading, make("p", "lead", "गंगा सेवा संगत ट्रस्ट की प्रकाशित घोषणाएँ, सेवा कार्यक्रम और आवश्यक सूचनाएँ।"));
    const grid = make("div", "trust-update-grid");
    grid.setAttribute("aria-live", "polite");
    grid.append(make("p", "trust-update-state", "सूचनाएँ प्राप्त की जा रही हैं…"));
    wrap.append(grid);
    section.append(wrap);
    anchor.parentNode.insertBefore(section, anchor);
    const style = document.createElement("style");
    style.textContent = ".trust-public-updates{padding:30px 0 24px}.trust-public-updates h2{font-family:Fraunces,serif;color:var(--g);font-size:clamp(24px,3vw,36px);margin:8px 0}.trust-update-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:14px;margin-top:16px}.trust-update-card{min-width:0;padding:17px;border:1px solid rgba(185,151,63,.30);border-radius:19px;background:rgba(255,255,255,.78);backdrop-filter:blur(14px);box-shadow:0 12px 28px rgba(7,36,27,.07)}.trust-update-card h3{font:700 18px/1.35 Inter,'Noto Sans Devanagari',sans-serif;color:#07241B;margin:0 0 8px}.trust-update-card p{font-size:13px;color:#5A6A60;white-space:pre-wrap;overflow-wrap:anywhere}.trust-update-meta{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;color:#8A6D1F;font-size:11px;font-weight:700}.trust-update-card img{display:block;width:100%;max-height:190px;object-fit:cover;border-radius:12px;margin:0 0 12px}.trust-update-link{display:inline-block;margin-top:8px;color:#795914;font-size:12px;font-weight:700}.trust-update-state{grid-column:1/-1;padding:16px;border:1px solid #EADFC0;border-radius:14px;color:#5A6A60;background:rgba(255,255,255,.7);font-size:13px}.trust-form-status{font-size:12px;min-height:18px;margin:9px 0 0}.trust-form-status.success{color:#14633b}.trust-form-status.error{color:#a33b34}";
    document.head.append(style);
    try {
      const response = await fetch("/api/trust/updates?limit=8", {
        headers: { Accept: "application/json" }, credentials: "same-origin", cache: "no-store"
      });
      if (!response.ok) throw new Error("UPDATES_UNAVAILABLE");
      const payload = await response.json();
      const items = Array.isArray(payload.items) ? payload.items : [];
      grid.replaceChildren();
      if (!items.length) {
        grid.append(make("p", "trust-update-state", "नई सूचनाएँ शीघ्र प्रकाशित की जाएँगी।"));
        return;
      }
      for (const item of items.slice(0, 8)) {
        const card = make("article", "trust-update-card");
        const meta = make("div", "trust-update-meta");
        const eventDate = dateLabel(item.event_date || item.published_at);
        if (eventDate) meta.append(make("span", "", eventDate));
        if (item.event_time) meta.append(make("span", "", item.event_time));
        if (item.location) meta.append(make("span", "", item.location));
        const poster = safeUrl(item.poster_url);
        if (poster) {
          const image = document.createElement("img");
          image.src = poster; image.alt = item.title || "Trust update";
          image.loading = "lazy"; image.referrerPolicy = "no-referrer";
          card.append(image);
        }
        card.append(meta, make("h3", "", item.title), make("p", "", item.body));
        const link = safeUrl(item.external_url);
        if (link) {
          const a = make("a", "trust-update-link", "विस्तार से देखें →");
          a.href = link; a.target = "_blank"; a.rel = "noopener noreferrer";
          card.append(a);
        }
        grid.append(card);
      }
    } catch {
      grid.replaceChildren(make("p", "trust-update-state", "सूचनाएँ इस समय उपलब्ध नहीं हैं। कृपया कुछ समय बाद पुनः देखें।"));
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
