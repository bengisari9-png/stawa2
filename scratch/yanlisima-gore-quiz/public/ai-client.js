/* Stawa — yapay zekâ istekleri için ortak istemci (Hatamı açıkla, Konuyu anlat).
 * Anahtar ve sağlayıcı bilgisi yalnızca sunucudadır; burada sadece kendi API'mize istek atılır.
 * Yapay zekâ cevap veremezse kayıtlı hazır açıklama gösterilir ve bu açıkça etiketlenir. */
(function () {
  "use strict";

  const ENDPOINTS = { feedback: "/api/ai/feedback", topic: "/api/ai/topic" };

  function minutes(sec) {
    const m = Math.max(1, Math.ceil(Number(sec || 60) / 60));
    return m + " dakika";
  }

  function reasonMessage(reason, retryAfter) {
    switch (reason) {
      case "consent_required": return "Yapay zekâ iznin kapalı; Profil sayfasından açabilirsin. Şimdilik kayıtlı hazır açıklamayı görüyorsun.";
      case "rate_limit": return "Kısa sürede çok fazla yapay zekâ isteği gönderdin. " + minutes(retryAfter) + " sonra tekrar deneyebilirsin. Şimdilik kayıtlı hazır açıklamayı görüyorsun.";
      case "quota": return "Yapay zekâ hizmetinin kullanım kotası şu an dolu. Biraz sonra tekrar deneyebilirsin. Şimdilik kayıtlı hazır açıklamayı görüyorsun.";
      case "timeout": return "Yapay zekâ zamanında cevap vermedi. Şimdilik kayıtlı hazır açıklamayı görüyorsun.";
      default: return "Yapay zekâ şu an kullanılamıyor. Kayıtlı hazır açıklamayı görüyorsun.";
    }
  }

  function sourceLabel(source) {
    if (source === "groq") return { text: "Yapay zekâ · GroqCloud", cls: "badge" };
    if (source === "ollama") return { text: "Yapay zekâ · bu bilgisayarda", cls: "badge" };
    return { text: "Kayıtlı hazır açıklama", cls: "badge draft" };
  }

  // kind: "feedback" | "topic". payload: yalnızca konu, soru, seçilen cevap, doğru cevap.
  async function ask(kind, payload, fallbackText, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs || 45000);
    try {
      const res = await fetch(ENDPOINTS[kind], {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      let data = {};
      try { data = await res.json(); } catch (_e) { data = {}; }
      if (res.ok && data.ok && data.explanation) {
        return { ok: true, text: data.explanation, source: data.source };
      }
      const reason = data.reason || data.source || "unavailable";
      return { ok: false, text: fallbackText, source: "fallback", note: reasonMessage(reason, data.retryAfter), reason };
    } catch (e) {
      const reason = e && e.name === "AbortError" ? "timeout" : "unavailable";
      return { ok: false, text: fallbackText, source: "fallback", note: reasonMessage(reason), reason };
    } finally {
      clearTimeout(timer);
    }
  }

  function esc(t) {
    return String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  // Sonuç kutusu: başlık, kaynak etiketi, metin ve (varsa) neden hazır açıklama gösterildiği
  function resultHtml(title, result, id) {
    const label = sourceLabel(result.source);
    return `
      <div class="ai-box" ${id ? `id="${id}"` : ""}>
        <div class="ai-box-head">
          <strong>${esc(title)}</strong>
          <span class="${label.cls}">${label.text}</span>
        </div>
        <p>${esc(result.text)}</p>
        ${result.note ? `<p class="ai-note">${esc(result.note)}${result.reason === "consent_required" ? ' <a class="text-link" href="/profil">İzni aç</a>' : ""}</p>` : ""}
      </div>
    `;
  }

  window.StawaAI = { ask, resultHtml, reasonMessage, sourceLabel };
})();
