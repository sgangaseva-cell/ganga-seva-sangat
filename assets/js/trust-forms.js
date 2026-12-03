(() => {
  "use strict";
  const endpoints = {
    enquiries: "/api/trust/enquiries",
    volunteers: "/api/trust/volunteers",
    "seva-requests": "/api/trust/seva-requests"
  };
  const language = () => document.documentElement.lang === "en" ? "en" : "hi";
  const hasHindiFont = [...document.querySelectorAll('link[rel="stylesheet"]')]
    .some(link => link.href.includes("fonts.googleapis.com") && link.href.includes("Noto+Sans+Devanagari"));
  if (!hasHindiFont) {
    const fontLink = document.createElement("link");
    fontLink.rel = "stylesheet";
    fontLink.href = "https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;500;600;700;800&display=swap";
    document.head.append(fontLink);
  }
  if (!document.getElementById("gss-trust-form-font-style")) {
    const fontStyle = document.createElement("style");
    fontStyle.id = "gss-trust-form-font-style";
    fontStyle.textContent = 'html[lang="hi"] form[data-trust-form] button[type="submit"]{font-family:"Noto Sans Devanagari",sans-serif;letter-spacing:0}html[lang="en"] form[data-trust-form] button[type="submit"]{font-family:Inter,"Noto Sans Devanagari",sans-serif}';
    document.head.append(fontStyle);
  }
  const messages = {
    CONSENT_REQUIRED: ["कृपया सहमति दें।", "Please provide your consent."],
    NAME_AND_VALID_MOBILE_REQUIRED: ["नाम और सही मोबाइल नंबर भरें।", "Enter your name and a valid mobile number."],
    MESSAGE_REQUIRED: ["कृपया संदेश लिखें।", "Please enter a message."],
    SEVA_TYPE_REQUIRED: ["कृपया सेवा का प्रकार चुनें।", "Please select a seva type."]
  };
  document.querySelectorAll("form[data-trust-form]").forEach(form => {
    const status = form.querySelector("[data-trust-status]");
    const button = form.querySelector('button[type="submit"]');
    let state = "idle";
    let reference = "";
    let errorKey = "";
    const setButtonLabel = () => {
      if (!button) return;
      button.classList.add("trust-form-submit");
      button.textContent = language() === "en"
        ? "Send enquiry to the Trust →"
        : "ट्रस्ट को अनुरोध भेजें →";
    };
    setButtonLabel();
    const renderStatus = () => {
      if (!status) return;
      const en = language() === "en";
      if (state === "submitting") {
        status.textContent = en ? "Submitting your enquiry…" : "आपका अनुरोध भेजा जा रहा है…";
        status.className = "trust-form-status";
      } else if (state === "success") {
        status.textContent = en
          ? "Thank you. The Trust has received your enquiry. Reference: " + reference
          : "धन्यवाद। आपका अनुरोध ट्रस्ट तक पहुँच गया है। संदर्भ: " + reference;
        status.className = "trust-form-status success";
      } else if (state === "error") {
        const fallback = [
          "अभी अनुरोध भेजा नहीं जा सका। कृपया पुनः प्रयास करें।",
          "Your enquiry could not be sent. Please try again."
        ];
        status.textContent = (messages[errorKey] || fallback)[en ? 1 : 0];
        status.className = "trust-form-status error";
      } else {
        status.textContent = "";
        status.className = "trust-form-status";
      }
    };
    document.addEventListener("gss-language-change", () => {
      renderStatus();
      setButtonLabel();
    });
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (!status || !button) return;
      const data = Object.fromEntries(new FormData(form).entries());
      data.consent = Boolean(form.querySelector('[name="consent"]')?.checked);
      state = "submitting";
      renderStatus();
      button.disabled = true;
      try {
        const response = await fetch(endpoints[form.dataset.trustForm], {
          method: "POST",
          headers: { "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify(data),
          cache: "no-store",
          credentials: "same-origin"
        });
        const result = await response.json();
        if (!response.ok || result.success !== true) throw Error(result.error || "SUBMISSION_FAILED");
        form.reset();
        state = "success";
        reference = result.id || "";
        renderStatus();
      } catch (error) {
        state = "error";
        errorKey = error.message;
        renderStatus();
      } finally {
        button.disabled = false;
        setButtonLabel();
      }
    });
  });
})();