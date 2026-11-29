/* Stawa — uygulama açıkken çalışan hatırlatıcı.
 * Sunucuda zamanlayıcı yoktur: sayfa açıkken dakikada bir /api/reminders sorulur.
 * Öğrenci: oturuma 5 dakika kala ve oturum saati gelince uyarı.
 * Veli: öğrenci 10 dakika geçmesine rağmen başlamadıysa uyarı.
 * Öğretmen: öğrenci bir odak oturumunda 3 kez uygulamadan çıkınca uyarı. */
(function () {
  "use strict";

  const POLL_MS = 60000;
  const SHOWN_KEY = "stawa_reminders_shown";

  function shownSet() {
    try { return new Set(JSON.parse(sessionStorage.getItem(SHOWN_KEY) || "[]")); } catch (_e) { return new Set(); }
  }
  function markShown(key) {
    const s = shownSet(); s.add(key);
    try { sessionStorage.setItem(SHOWN_KEY, JSON.stringify([...s])); } catch (_e) { /* yok say */ }
  }

  function go(path) {
    if (typeof window.stawaGo === "function") window.stawaGo(path); else window.location.href = path;
  }

  function region() {
    let el = document.getElementById("stawa-reminders");
    if (!el) {
      el = document.createElement("div");
      el.id = "stawa-reminders";
      el.className = "reminder-stack";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      document.body.appendChild(el);
    }
    return el;
  }

  function browserNotify(title, body) {
    try {
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification(title, { body, icon: "/favicon.svg", tag: "stawa-" + title });
      }
    } catch (_e) { /* bazı tarayıcılar sayfa içinden bildirime izin vermez */ }
  }

  function toast({ title, body, action, actionLabel, tone }) {
    const box = document.createElement("div");
    box.className = "reminder " + (tone || "");
    const canAsk = "Notification" in window && Notification.permission === "default";
    box.innerHTML = `
      <div class="reminder-text"><strong></strong><span></span></div>
      <div class="reminder-actions">
        ${action ? '<button type="button" class="btn btn-primary btn-small" data-act="go"></button>' : ""}
        ${canAsk ? '<button type="button" class="btn btn-outline btn-small" data-act="perm">Tarayıcı bildirimlerini aç</button>' : ""}
        <button type="button" class="btn btn-outline btn-small" data-act="close" aria-label="Uyarıyı kapat">Kapat</button>
      </div>`;
    box.querySelector("strong").textContent = title;
    box.querySelector("span").textContent = body;
    const goBtn = box.querySelector('[data-act="go"]');
    if (goBtn) { goBtn.textContent = actionLabel || "Aç"; goBtn.addEventListener("click", () => { box.remove(); action(); }); }
    const permBtn = box.querySelector('[data-act="perm"]');
    if (permBtn) permBtn.addEventListener("click", async () => {
      try { await Notification.requestPermission(); } catch (_e) { /* yok say */ }
      permBtn.remove();
    });
    box.querySelector('[data-act="close"]').addEventListener("click", () => box.remove());
    region().appendChild(box);
    browserNotify(title, body);
  }

  function handle(role, it) {
    const key = [it.day, it.scheduleId, it.state].join(":");
    const shown = shownSet();
    if (role === "student") {
      if (it.state === "upcoming" && it.minutesUntil <= 5 && it.minutesUntil >= 0) {
        const k = key + ":soon";
        if (shown.has(k)) return;
        markShown(k);
        toast({
          title: "Çalışma oturumun yaklaşıyor",
          body: `${it.title}, saat ${it.start}'da başlıyor (${it.minutesUntil > 0 ? it.minutesUntil + " dakika kaldı" : "birazdan"}).`,
          action: () => go("/ogrenci"), actionLabel: "Hazırlan"
        });
      } else if (it.state === "due" || it.state === "late") {
        if (shown.has(key)) return;
        markShown(key);
        toast({
          title: it.state === "late" ? "Çalışma oturumun başladı, geç kalıyorsun" : "Çalışma oturumun başladı",
          body: `${it.title} (${it.start}). Teste ya da odak zamanına başlayınca oturum başlamış sayılır.`,
          action: () => go("/ogrenci"), actionLabel: "Şimdi başla", tone: it.state === "late" ? "warn" : ""
        });
      }
    } else if (role === "teacher" && it.type === "focus_exit") {
      const k = "alert:" + it.id + ":" + it.leftCount;
      if (shown.has(k)) return;
      markShown(k);
      toast({
        title: "Odak bildirimi",
        body: `${it.studentName}, ${it.subject || "odak"} oturumunda uygulamadan ${it.leftCount} kez çıktı.`,
        action: () => go("/ogretmen#teacher-alerts"), actionLabel: "Paneli aç", tone: "warn"
      });
      try { window.dispatchEvent(new CustomEvent("stawa:teacher-alert")); } catch (_e) { /* yok say */ }
    } else if (role === "parent" && (it.state === "late" || it.state === "missed")) {
      if (shown.has(key)) return;
      markShown(key);
      toast({
        title: it.state === "late" ? "Çalışma oturumu başlamadı" : "Çalışma oturumu kaçırıldı",
        body: `${it.studentName}, ${it.start} ${it.subject} oturumuna ${it.state === "late" ? "10 dakika geçmesine rağmen başlamadı" : "bugün başlamadı"}.`,
        action: () => go("/veli"), actionLabel: "Paneli aç", tone: "warn"
      });
    }
  }

  async function poll() {
    if (document.hidden) return;
    try {
      const res = await fetch("/api/reminders", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      (data.items || []).forEach((it) => handle(data.role, it));
    } catch (_e) { /* bağlantı yoksa sessizce sonraki turu bekle */ }
  }

  // Öğrenci bir çalışmaya başladığında sunucuya bildir (veli gecikme uyarısı almasın)
  window.stawaStudyStarted = function (activity) {
    try {
      fetch("/api/student/study-start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activity: activity || "study" })
      });
    } catch (_e) { /* yok say */ }
  };

  document.addEventListener("DOMContentLoaded", () => {
    // Odak sırasında pencere içinde açılan sayfada uyarılar ana sayfadan gelir
    if (/[?&]gomulu=1/.test(location.search)) return;
    setTimeout(poll, 1500);
    setInterval(poll, POLL_MS);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });
  });
})();
