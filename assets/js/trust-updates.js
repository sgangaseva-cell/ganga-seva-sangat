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
    } catch {
      return "";
    }
  };

  const currentLanguage = () => document.documentElement.lang === "en" ? "en" : "hi";

  const dateLabel = (value) => {
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? String(value)
      : new Intl.DateTimeFormat(currentLanguage() === "en" ? "en-IN" : "hi-IN", {
          day: "numeric", month: "short", year: "numeric"
        }).format(date);
  };

  const getActionUrl = (item) => {
    const text = String((item?.title || "") + " " + (item?.body || ""));
    if (/kashi[\s-]*seva[\s-]*assistance/i.test(text)) {
      return "https://assist.gangasevasangat.com/";
    }
    return safeUrl(item?.external_url);
  };

  const excerpt = (value, maxLength = 260) => {
    const text = String(value || "").trim();
    if (text.length <= maxLength) return text;
    let cut = text.slice(0, maxLength);
    const boundary = cut.lastIndexOf(" ");
    if (boundary > maxLength * 0.72) cut = cut.slice(0, boundary);
    return cut.replace(/[\s,;:]+$/u, "") + "…";
  };

  async function init() {
    const anchor = document.querySelector("#seva");
    if (!anchor || document.querySelector("#trust-updates")) return;

    const section = make("section", "trust-public-updates");
    section.id = "trust-updates";

    const wrap = make("div", "wrap");
    const eyebrow = make("span", "eyebrow");
    const heading = make("h2");
    const lead = make("p", "lead");
    wrap.append(eyebrow, heading, lead);

    const grid = make("div", "trust-update-grid");
    grid.setAttribute("aria-live", "polite");

    const applyLanguage = (language) => {
      const en = language === "en";
      eyebrow.textContent = en ? "Trust Updates • Official Notices" : "ट्रस्ट अपडेट • आधिकारिक सूचनाएँ";
      heading.textContent = en ? "Latest Trust Updates" : "ट्रस्ट की नवीनतम सूचनाएँ";
      lead.textContent = en
        ? "Official announcements, seva programmes and important information published by Ganga Seva Sangat Trust."
        : "गंगा सेवा संगत ट्रस्ट की आधिकारिक घोषणाएँ, सेवा कार्यक्रम और आवश्यक सूचनाएँ।";

      grid.querySelectorAll(".trust-update-link").forEach(link => {
        link.textContent = en ? "Read details →" : "विस्तार से देखें →";
      });
      grid.querySelectorAll("[data-date-value]").forEach(date => {
        date.textContent = dateLabel(date.dataset.dateValue);
      });

      const state = grid.querySelector(".trust-update-state");
      if (state) {
        const stateType = state.dataset.updateState || "loading";
        const messages = {
          loading: ["सूचनाएँ प्राप्त की जा रही हैं…", "Loading Trust updates…"],
          empty: ["नई सूचनाएँ शीघ्र प्रकाशित की जाएँगी।", "New updates will be published here soon."],
          error: ["सूचनाएँ इस समय उपलब्ध नहीं हैं। कृपया कुछ समय बाद पुनः देखें。", "Updates are temporarily unavailable. Please try again later."]
        };
        state.textContent = messages[stateType][en ? 1 : 0];
      }
    };

    const dialog = make("dialog", "trust-update-dialog");
    dialog.setAttribute("aria-labelledby", "trust-update-detail-title");
    dialog.addEventListener("click", event => {
      if (event.target === dialog && typeof dialog.close === "function") dialog.close();
    });
    document.body.append(dialog);

    let returnFocus = null;
    dialog.addEventListener("close", () => {
      if (returnFocus && typeof returnFocus.focus === "function") returnFocus.focus();
      returnFocus = null;
    });

    const openDetails = (item, trigger) => {
      const en = currentLanguage() === "en";
      returnFocus = trigger;
      dialog.replaceChildren();

      const panel = make("div", "trust-update-detail-panel");
      const top = make("div", "trust-update-detail-top");
      const kicker = make("span", "trust-update-detail-kicker",
        en ? "GANGA SEVA SANGAT TRUST • UPDATE" : "गंगा सेवा संगत ट्रस्ट • सूचना");
      const close = make("button", "trust-update-detail-close", en ? "Close ✕" : "बंद करें ✕");
      close.type = "button";
      close.setAttribute("aria-label", en ? "Close details" : "विवरण बंद करें");
      close.addEventListener("click", () => {
        if (typeof dialog.close === "function") dialog.close();
        else dialog.removeAttribute("open");
      });
      top.append(kicker, close);

      const title = make("h2", "trust-update-detail-title", item.title || (en ? "Trust Update" : "ट्रस्ट सूचना"));
      title.id = "trust-update-detail-title";

      const meta = make("div", "trust-update-detail-meta");
      const eventDate = dateLabel(item.event_date || item.published_at);
      if (eventDate) meta.append(make("span", "", eventDate));
      if (item.event_time) meta.append(make("span", "", item.event_time));
      if (item.location) meta.append(make("span", "", item.location));

      const body = make("div", "trust-update-detail-body");
      body.textContent = String(item.body || "");

      panel.append(top, title);
      if (meta.childNodes.length) panel.append(meta);
      panel.append(body);

      const actionUrl = getActionUrl(item);
      if (actionUrl) {
        const actions = make("div", "trust-update-detail-actions");
        const action = make("a", "trust-update-detail-action",
          /assist\.gangasevasangat\.com/i.test(actionUrl)
            ? (en ? "Open Kashi Seva Assistance →" : "काशी सेवा असिस्टेंस खोलें →")
            : (en ? "View related information →" : "संबंधित जानकारी देखें →"));
        action.href = actionUrl;
        action.target = "_blank";
        action.rel = "noopener noreferrer";
        actions.append(action);
        panel.append(actions);
      }

      dialog.append(panel);
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
      close.focus();
    };

    const initialState = make("p", "trust-update-state");
    initialState.dataset.updateState = "loading";
    grid.append(initialState);
    wrap.append(grid);
    section.append(wrap);
    anchor.parentNode.insertBefore(section, anchor);

    const style = document.createElement("style");
    style.textContent = [
      ".trust-public-updates{padding:30px 0 24px}",
      ".trust-public-updates h2{font-family:Fraunces,serif;color:var(--g);font-size:clamp(24px,3vw,36px);margin:8px 0}",
      ".trust-update-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:14px;margin-top:16px}",
      ".trust-update-card{min-width:0;padding:17px;border:1px solid rgba(185,151,63,.30);border-radius:19px;background:rgba(255,255,255,.78);backdrop-filter:blur(14px);box-shadow:0 12px 28px rgba(7,36,27,.07)}",
      ".trust-update-card h3{font:700 18px/1.35 Inter,'Noto Sans Devanagari',sans-serif;color:#07241B;margin:0 0 8px}",
      ".trust-update-card p{font-size:13px;line-height:1.65;color:#5A6A60;white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0 0}",
      ".trust-update-meta{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;color:#8A6D1F;font-size:11px;font-weight:700}",
      ".trust-update-card img,.trust-update-card video{display:block;width:100%;max-height:240px;object-fit:cover;border-radius:12px;margin:0 0 12px;background:#071e18}",
      ".trust-update-card video{object-fit:contain;aspect-ratio:16/9}",
      ".trust-update-link{display:inline-block;margin-top:11px;padding:0;border:0;background:transparent;color:#795914;font:700 13px/1.5 Inter,'Noto Sans Devanagari',sans-serif;text-decoration:underline;text-underline-offset:3px;cursor:pointer}",
      ".trust-update-state{grid-column:1/-1;padding:16px;border:1px solid #EADFC0;border-radius:14px;color:#5A6A60;background:rgba(255,255,255,.7);font-size:13px}",
      ".trust-update-dialog{width:min(720px,calc(100vw - 24px));max-width:none;max-height:min(88vh,900px);padding:0;border:1px solid rgba(185,151,63,.42);border-radius:24px;background:rgba(250,248,241,.97);color:#34443B;box-shadow:0 28px 90px rgba(0,0,0,.32);overflow:auto}",
      ".trust-update-dialog::backdrop{background:rgba(3,22,16,.72);backdrop-filter:blur(5px)}",
      ".trust-update-detail-panel{padding:clamp(20px,4vw,34px)}",
      ".trust-update-detail-top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:18px}",
      ".trust-update-detail-kicker{color:#8A6D1F;font-size:11px;font-weight:800;letter-spacing:.12em}",
      ".trust-update-detail-close{flex:0 0 auto;padding:8px 12px;border:1px solid rgba(124,99,38,.25);border-radius:999px;background:rgba(255,255,255,.72);color:#5A4B2B;font-weight:700;cursor:pointer}",
      ".trust-update-detail-title{font:700 clamp(22px,4vw,32px)/1.3 Fraunces,'Noto Sans Devanagari',serif;color:#10382A;margin:0 0 12px}",
      ".trust-update-detail-meta{display:flex;flex-wrap:wrap;gap:8px 14px;margin:0 0 20px;color:#8A6D1F;font-size:12px;font-weight:700}",
      ".trust-update-detail-body{white-space:pre-wrap;overflow-wrap:anywhere;font-size:15px;line-height:1.85;color:#4C5B52}",
      ".trust-update-detail-actions{display:flex;justify-content:flex-start;margin-top:26px;padding-top:20px;border-top:1px solid rgba(185,151,63,.25)}",
      ".trust-update-detail-action{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:12px 19px;border-radius:999px;background:linear-gradient(135deg,#E8CE85,#C49D49);color:#2D281A;font-weight:800;text-decoration:none;box-shadow:0 8px 20px rgba(120,88,25,.16)}",
      "@media(max-width:560px){.trust-update-grid{grid-template-columns:1fr}.trust-update-card{padding:15px}.trust-update-detail-panel{padding:19px}.trust-update-detail-body{font-size:14px;line-height:1.8}}"
    ].join("");
    document.head.append(style);

    applyLanguage(currentLanguage());
    document.addEventListener("gss-language-change", event => {
      applyLanguage(event.detail?.language || currentLanguage());
    });

    try {
      const response = await fetch("/api/trust/updates?limit=8", {
        headers: { Accept: "application/json" },
        credentials: "same-origin",
        cache: "no-store"
      });
      if (!response.ok) throw new Error("UPDATES_UNAVAILABLE");

      const payload = await response.json();
      const items = Array.isArray(payload.items) ? payload.items : [];
      grid.replaceChildren();

      if (!items.length) {
        const emptyState = make("p", "trust-update-state");
        emptyState.dataset.updateState = "empty";
        grid.append(emptyState);
        applyLanguage(currentLanguage());
        return;
      }

      for (const item of items.slice(0, 8)) {
        const card = make("article", "trust-update-card");
        const meta = make("div", "trust-update-meta");
        const eventDate = dateLabel(item.event_date || item.published_at);
        if (eventDate) {
          const date = make("span", "", eventDate);
          date.dataset.dateValue = item.event_date || item.published_at;
          meta.append(date);
        }
        if (item.event_time) meta.append(make("span", "", item.event_time));
        if (item.location) meta.append(make("span", "", item.location));

        const media = safeUrl(item.media_url);
        const poster = safeUrl(item.poster_url);
        if (media && item.media_type === "VIDEO") {
          const video = document.createElement("video");
          video.src = media;
          video.controls = true;
          video.playsInline = true;
          video.preload = "metadata";
          video.setAttribute("aria-label", item.title || "Trust update video");
          if (poster) video.poster = poster;
          card.append(video);
        } else if (media || poster) {
          const image = document.createElement("img");
          image.src = media || poster;
          image.alt = item.title || "Trust update";
          image.loading = "lazy";
          image.decoding = "async";
          image.referrerPolicy = "no-referrer";
          card.append(image);
        }

        card.append(meta, make("h3", "", item.title), make("p", "", excerpt(item.body)));
        const link = make("button", "trust-update-link",
          currentLanguage() === "en" ? "Read details →" : "विस्तार से देखें →");
        link.type = "button";
        link.setAttribute("aria-haspopup", "dialog");
        link.addEventListener("click", () => openDetails(item, link));
        card.append(link);
        grid.append(card);
      }

      applyLanguage(currentLanguage());
    } catch {
      const errorState = make("p", "trust-update-state");
      errorState.dataset.updateState = "error";
      grid.replaceChildren(errorState);
      applyLanguage(currentLanguage());
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();