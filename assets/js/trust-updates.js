(() => {
  "use strict";
  const escapeText = (value) => String(value ?? "").trim();
  const formatDate = (value) => {
    if (!value) return "";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return escapeText(value);
    return new Intl.DateTimeFormat("hi-IN", { day: "numeric", month: "short", year: "numeric" }).format(parsed);
  };
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const init = async () => {
    const seva = document.querySelector("#seva");
    if (!seva || document.querySelector("#trust-updates")) return;
    const section = make("section");
    section.id = "trust-updates";
    section.style.cssText = "padding:24px 0 12px";
    const wrap = make("div", "wrap");
    const head = make("div", "reveal");
    head.append(make("span", "eyebrow", "Trust Updates • आधिकारिक सूचनाएँ"));
    const h2 = make("h2");
    const hindi = make("span", "hindi", "ट्रस्ट की नवीनतम सूचनाएँ।");
    h2.append(hindi, document.createTextNode("Latest Trust Updates"));
    head.append(h2, make("p", "lead", "गंगा सेवा संगत ट्रस्ट की प्रकाशित घोषणाएँ, सेवा कार्यक्रम और आवश्यक सूचनाएँ।"));
    const grid = make("div", "gss-updates-grid");
    grid.setAttribute("aria-live", "polite");
    grid.append(make("p", "gss-updates-state", "सूचनाएँ प्राप्त की जा रही हैं…"));
    head.append(grid);
    wrap.append(head);
    section.append(wrap);
    seva.parentNode.insertBefore(section, seva);
    const style = make("style");
    style.textContent = ".gss-updates-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:12px;margin-top:16px}.gss-update-card{min-width:0;padding:17px;border:1px solid rgba(185,151,63,.28);border-radius:18px;background:rgba(255,255,255,.76);backdrop-filter:blur(14px);box-shadow:0 10px 24px rgba(7,36,27,.06)}.gss-update-card h3{font:700 18px/1.35 Inter,'Noto Sans Devanagari',sans-serif;color:#07241B;margin:0 0 8px}.gss-update-card p{font-size:13px;color:#5A6A60;white-space:pre-wrap;overflow-wrap:anywhere}.gss-update-meta{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;color:#8A6D1F;font-size:11px;font-weight:700}.gss-updates-state{grid-column:1/-1;padding:16px;border:1px solid #EADFC0;border-radius:14px;color:#5A6A60;background:rgba(255,255,255,.7);font-size:13px}";
    document.head.append(style);
    try {
      const response = await fetch("/api/updates?limit=8", { headers: { Accept: "application/json" }, credentials: "same-origin" });
      if (!response.ok) throw new Error("Updates unavailable");
      const payload = await response.json();
      const items = Array.isArray(payload.items) ? payload.items : [];
      grid.replaceChildren();
      if (!items.length) {
        grid.append(make("p", "gss-updates-state", "नई सूचनाएँ शीघ्र प्रकाशित की जाएँगी।"));
        return;
      }
      for (const item of items.slice(0, 8)) {
        const card = make("article", "gss-update-card");
        const meta = make("div", "gss-update-meta");
        const date = formatDate(item.event_date || item.created_at);
        if (date) meta.append(make("span", "", date));
        if (item.location) meta.append(make("span", "", escapeText(item.location)));
        const title = make("h3", "", escapeText(item.title));
        const body = make("p", "", escapeText(item.body));
        card.append(meta, title, body);
        grid.append(card);
      }
    } catch {
      grid.replaceChildren(make("p", "gss-updates-state", "सूचनाएँ इस समय उपलब्ध नहीं हैं। कृपया कुछ समय बाद पुनः देखें।"));
    }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
