/* Stawa — karne, yanlışlarım, haftalık tekrar, asistan, odak ve veli haftalık raporu */
(function () {
  "use strict";

  const STAR = "811,0 997,575 1598,575 1113,930 1298,1502 811,1150 325,1502 510,930 24,575 626,575";
  const DAY_MS = 24 * 60 * 60 * 1000;

  // ---------- Yardımcılar ----------
  function esc(text) {
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  async function api(url, options) {
    const res = await fetch(url, options || {});
    let data = {};
    try { data = await res.json(); } catch (_e) { data = {}; }
    if (res.status === 401) {
      if (typeof window.stawaGo === "function") window.stawaGo("/"); else window.location.href = "/";
    }
    return { res, data };
  }

  function sendJson(url, method, body) {
    return api(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }

  function fmt(n, digits) {
    return Number(n).toLocaleString("tr-TR", { minimumFractionDigits: digits || 0, maximumFractionDigits: digits || 0 });
  }

  function daysBetween(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return Infinity;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const that = new Date(d); that.setHours(0, 0, 0, 0);
    return Math.round((today - that) / DAY_MS);
  }

  function relDay(iso) {
    const n = daysBetween(iso);
    if (n === 0) return "Bugün";
    if (n === 1) return "Dün";
    if (n < 7) return n + " gün önce";
    return new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "long" });
  }

  function inLastWeek(iso) { return daysBetween(iso) <= 6; }

  function starSvg(cls) {
    return `<svg class="${cls || ""}" viewBox="0 0 1622 1510" aria-hidden="true"><polygon points="${STAR}"/></svg>`;
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Karne hesapları: LGS'de 3 yanlış, YKS'de 4 yanlış 1 doğruyu götürür
  function penaltyOf(exam) { return Number(exam && exam.wrongPenalty) || 3; }

  function subjectTotals(sub, pen) {
    const t = { c: 0, w: 0, b: 0 };
    (sub.topics || []).forEach((tp) => { t.c += tp.c; t.w += tp.w; t.b += tp.b; });
    t.q = t.c + t.w + t.b;
    t.net = t.c - t.w / (pen || 3);
    return t;
  }

  function examTotals(exam) {
    let net = 0, q = 0, c = 0, w = 0, b = 0;
    (exam.subjects || []).forEach((s) => {
      const t = subjectTotals(s, penaltyOf(exam));
      net += t.net; q += t.q; c += t.c; w += t.w; b += t.b;
    });
    return { net, q, c, w, b };
  }

  function shortTitle(e) { return String(e.title || "").replace(" Deneme Sınavı", "").replace(" TYT-AYT Denemesi", ""); }

  // YKS denemesinde TYT ve AYT netleri ayrı ayrı
  function yksNets(exam) {
    const r = { tyt: 0, ayt: 0 };
    (exam.subjects || []).forEach((s) => {
      const n = subjectTotals(s, penaltyOf(exam)).net;
      if (s.section === "AYT") r.ayt += n; else r.tyt += n;
    });
    return r;
  }

  function sortExams(exams) {
    return (exams || []).slice().sort((a, b) => new Date(a.date) - new Date(b.date));
  }

  function topicStats(exam) {
    const list = [];
    (exam.subjects || []).forEach((s) => {
      (s.topics || []).forEach((tp) => {
        const q = tp.c + tp.w + tp.b;
        list.push({ subject: s.name, topic: tp.name, q, c: tp.c, w: tp.w, b: tp.b, pct: q ? Math.round((tp.c / q) * 100) : 0 });
      });
    });
    return list;
  }

  // ---------- İkonlar ----------
  const ICONS = {
    home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
    card: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    redo: '<path d="M4 12a8 8 0 1 0 3-6.2"/><path d="M4 4v5h5"/>',
    focus: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>',
    notes: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
    book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>',
    music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/>',
    games: '<rect x="2" y="7" width="20" height="10" rx="5"/><path d="M7 10v4M5 12h4M15 11h.01M18 13h.01"/>',
    social: '<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2"/><path d="M15 20a5 5 0 0 1 6-4"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>'
  };

  // ---------- Ödül sistemi: haftalık tekrar sayısına göre rozet ----------
  // Tekrar = haftalık tekrarda, Yanlışlarım'da ya da testte çözülen her tekrar sorusu.
  const TIERS = [
    { need: 3, name: "Tekrar Çırağı", note: "3 tekrar" },
    { need: 7, name: "Tekrar Ustası", note: "7 tekrar" },
    { need: 12, name: "Tekrar Şampiyonu", note: "12 tekrar" },
    { need: 20, name: "Tekrar Efsanesi", note: "20 tekrar" }
  ];

  function computeRewards(reviewLog) {
    const log = (reviewLog || []).filter((r) => r && r.date);
    const weekCounts = [0, 0, 0, 0]; // [3 hafta önce, 2, 1, bu hafta]
    log.forEach((r) => {
      const d = daysBetween(r.date);
      if (d >= 0 && d < 28) weekCounts[3 - Math.floor(d / 7)] += 1;
    });
    const thisWeek = weekCounts[3];
    let tier = -1;
    TIERS.forEach((t, i) => { if (thisWeek >= t.need) tier = i; });
    const next = TIERS[tier + 1] || null;
    // Seri: bugünden geriye, en az bir tekrar yapılan art arda gün sayısı (bugün henüz yoksa dünden başlar)
    const days = new Set(log.map((r) => daysBetween(r.date)));
    let streak = 0, start = days.has(0) ? 0 : 1;
    for (let d = start; days.has(d); d++) streak++;
    return { thisWeek, weekCounts, tier, next, toNext: next ? next.need - thisWeek : 0, streak, prevWeek: weekCounts[2] };
  }

  function badgesHtml(rw) {
    return `<div class="badges">${TIERS.map((t, i) => `
      <div class="badge-tile ${i <= rw.tier ? "earned" : ""}" title="${esc(t.name)}">
        ${starSvg()}<strong>${esc(t.name)}</strong><span>${i <= rw.tier ? "Kazanıldı" : esc(t.note)}</span>
      </div>`).join("")}</div>`;
  }

  // Bu hafta yeni rozet kazanıldıysa bir kez kutla
  function celebrateIfNew(rw) {
    if (rw.tier < 0) return;
    const monday = new Date(); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const key = "stawa_badge_" + monday.toISOString().slice(0, 10);
    let shown = -1;
    try { shown = Number(localStorage.getItem(key) || -1); } catch (_e) { shown = -1; }
    if (rw.tier <= shown) return;
    try { localStorage.setItem(key, String(rw.tier)); } catch (_e) { /* yok say */ }
    const box = document.createElement("div");
    box.className = "reminder-stack";
    box.innerHTML = `<div class="reminder"><div class="reminder-text"><strong>Yeni rozet: ${esc(TIERS[rw.tier].name)}</strong><span>Bu hafta ${rw.thisWeek} tekrar yaptın. ${rw.next ? "Bir sonraki rozete " + rw.toNext + " tekrar kaldı." : "En yüksek rozete ulaştın!"}</span></div><div class="reminder-actions"><button type="button" class="btn btn-primary btn-small">Harika</button></div></div>`;
    box.querySelector("button").addEventListener("click", () => box.remove());
    document.body.appendChild(box);
  }

  // ---------- Sunucudan gelen rozetler (çalışma + tekrar) ve sınıf sıralaması ----------
  function serverBadgesHtml(list) {
    return `<div class="badges">${(list || []).map((b) => `
      <div class="badge-tile ${b.earned ? "earned" : ""} ${b.group === "study" ? "study" : ""}" title="${esc(b.name)}">
        ${starSvg()}<strong>${esc(b.name)}</strong><span>${b.earned ? "Kazanıldı" : esc(b.note)}</span>
      </div>`).join("")}</div>`;
  }

  function hoursText(min) {
    const h = Math.floor(min / 60), m = min % 60;
    return h ? `${h} saat${m ? " " + m + " dk" : ""}` : `${m} dk`;
  }

  function nextStudyBadge(summary) {
    return (summary.badges || []).find((b) => b.group === "study" && !b.earned) || null;
  }

  function leaderboardHtml(rows, opts) {
    const o = opts || {};
    if (!rows || !rows.length) return '<p class="lead" style="margin:0">Sınıfında henüz kimse yok.</p>';
    const medal = (r) => (r === 1 ? "first" : r === 2 ? "second" : r === 3 ? "third" : "");
    return `<ol class="leaderboard">${rows.slice(0, o.limit || 50).map((r) => `
      <li class="${r.me ? "me" : ""}">
        <span class="lb-rank ${medal(r.rank)}" aria-label="${r.rank}. sıra">${r.rank}</span>
        <span class="lb-name">${esc(r.name)}${r.me ? " <em>(sen)</em>" : ""}</span>
        <span class="lb-badges">${starSvg()}${r.badges} rozet</span>
        <span class="lb-mins">${r.weekMinutes} dk bu hafta</span>
      </li>`).join("")}</ol>`;
  }

  // Panelde kısa özet: toplam çalışma, sonraki rozet, sınıftaki sıra
  function studyRewardHtml(bd) {
    if (!bd || !bd.summary) return "";
    const s = bd.summary;
    const next = nextStudyBadge(s);
    const prevNeed = ((s.badges || []).filter((b) => b.group === "study" && b.earned).slice(-1)[0] || { need: 0 }).need;
    const pct = next ? Math.min(100, ((s.totalMinutes - prevNeed) / (next.need - prevNeed)) * 100) : 100;
    const me = (bd.leaderboard || []).find((r) => r.me);
    const n = (bd.leaderboard || []).length;
    return `
      <div class="reward-row" style="margin-top:16px">
        <strong>Toplam ${esc(hoursText(s.totalMinutes))} çalıştın, ${s.count} rozetin var</strong>
        <a class="text-link" href="/ogrenci/hedeflerim#siralama">${me && n > 1 ? `Sınıfta ${me.rank}. sıradasın` : "Sıralama"}</a>
      </div>
      <div class="meter study" role="img" aria-label="Sonraki çalışma rozetine ilerleme yüzde ${Math.round(pct)}"><div style="width:${pct}%"></div></div>
      <p class="schedule-time" style="margin:6px 0 0">${next ? `"${esc(next.name)}" rozetine ${next.need - s.totalMinutes} dakika çalışma kaldı.` : "Bütün çalışma rozetlerini kazandın!"}</p>`;
  }

  // Yeni çalışma rozeti kazanıldıysa bir kez kutla
  function celebrateStudyBadge(summary) {
    const earned = (summary && summary.badges || []).filter((b) => b.group === "study" && b.earned);
    if (!earned.length) return;
    const top = earned[earned.length - 1];
    let shown = "";
    try { shown = localStorage.getItem("stawa_study_badge") || ""; } catch (_e) { shown = ""; }
    if (shown === top.key) return;
    try { localStorage.setItem("stawa_study_badge", top.key); } catch (_e) { /* yok say */ }
    const next = nextStudyBadge(summary);
    const box = document.createElement("div");
    box.className = "reminder-stack";
    box.innerHTML = `<div class="reminder"><div class="reminder-text"><strong>Yeni rozet: ${esc(top.name)}</strong><span>Toplam ${esc(hoursText(summary.totalMinutes))} çalıştın. ${next ? `"${esc(next.name)}" rozetine ${next.need - summary.totalMinutes} dakika kaldı.` : "En yüksek çalışma rozetine ulaştın!"}</span></div><div class="reminder-actions"><a class="btn btn-soft btn-small" href="/ogrenci/hedeflerim#siralama">Sıralamaya bak</a><button type="button" class="btn btn-primary btn-small">Harika</button></div></div>`;
    box.querySelector("button").addEventListener("click", () => box.remove());
    document.body.appendChild(box);
  }

  function icon(name, cls) {
    return `<svg class="${cls || ""}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ""}</svg>`;
  }

  // ---------- Öğrenci alt menüsü ----------
  function renderStudentTabbar(active) {
    const items = [
      { key: "panel", href: "/ogrenci", label: "Panel", icon: "home" },
      { key: "karne", href: "/ogrenci/karne", label: "Karne", icon: "card" },
      { key: "yanlis", href: "/ogrenci/yanlislarim", label: "Yanlışlar", icon: "redo" },
      { key: "hedef", href: "/ogrenci/hedeflerim", label: "Hedefler", icon: "target" },
      { key: "odak", href: "/ogrenci/odak", label: "Odak", icon: "focus" },
      { key: "asistan", href: "/ogrenci/asistan", label: "Asistan", icon: "chat" }
    ];
    const nav = document.createElement("nav");
    nav.className = "tabbar";
    nav.setAttribute("aria-label", "Öğrenci menüsü");
    nav.innerHTML = `<div class="tabbar-inner">${items.map((it) => `
      <a class="tab" href="${it.href}" ${it.key === active ? 'aria-current="page"' : ""}>${icon(it.icon)}<span>${it.label}</span></a>
    `).join("")}</div>`;
    document.body.appendChild(nav);
    document.body.classList.add("has-tabbar");
  }

  // ---------- Öğrenci paneli kısayolları ----------
  async function setupHub() {
    const hub = document.getElementById("student-hub");
    if (!hub) return;
    const [{ data: m }, { data: r }, { data: f }, { data: bd }] = await Promise.all([api("/api/student/mistakes"), api("/api/student/report-card"), api("/api/student/focus"), api("/api/student/badges")]);
    renderToday(f, m, bd);
    const open = (m.mistakes || []).filter((x) => x.status !== "learned").length;
    const reviewCount = (m.mistakes || []).filter((x) => inLastWeek(x.date)).length;
    const exams = sortExams(r.exams);
    const last = exams[exams.length - 1];
    const lastNet = last ? fmt(examTotals(last).net, 1) + " net" : "Henüz sınav yok";

    hub.innerHTML = `
      <a class="hub-tile" href="/ogrenci/karne">${icon("card", "hub-icon")}<strong>Sınav karnem</strong><span>${last ? esc(last.title) + ": " + lastNet : lastNet}</span></a>
      <a class="hub-tile ${open ? "attention" : ""}" href="/ogrenci/yanlislarim">${icon("redo", "hub-icon")}<strong>Yanlışlarım</strong><span>${open ? open + " soru seni bekliyor" : "Hepsini öğrendin"}</span></a>
      <a class="hub-tile" href="/ogrenci/tekrar">${icon("calendar", "hub-icon")}<strong>Haftalık tekrar</strong><span>${reviewCount ? reviewCount + " soruluk tekrar hazır" : "Bu hafta tekrar yok"}</span></a>
      <a class="hub-tile" href="/ogrenci/odak">${icon("focus", "hub-icon")}<strong>Odak zamanı</strong><span>Süreni ayarla, dikkatini topla</span></a>
      <a class="hub-tile" href="/ogrenci/hedeflerim">${icon("target", "hub-icon")}<strong>Hedeflerim</strong><span>Hedef okulun, rozetlerin, hedeflerin</span></a>
      <a class="hub-tile" href="/ogrenci/sunum">${icon("book", "hub-icon")}<strong>Konu sunumu</strong><span>Eksik olduğun konuyu söyle, sunum hazırlansın</span></a>
    `;
  }

  // ---------- Bugün: günlük çalışma süresi, hedef halkası, ders dağılımı, haftalık sütunlar, rozet ----------
  const SUBJECTS = ["Matematik", "Türkçe", "Fen Bilimleri", "Sosyal Bilgiler", "İngilizce", "Din Kültürü"];

  function dailyMinutes(sessions, daysAgo) {
    return (sessions || []).filter((s) => daysBetween(s.date) === daysAgo).reduce((a, s) => a + Number(s.minutes || 0), 0);
  }

  function weekBarItems(sessions) {
    const items = [];
    for (let d = 6; d >= 0; d--) {
      const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() - d);
      const mins = dailyMinutes(sessions, d);
      const label = date.toLocaleDateString("tr-TR", { weekday: "short" });
      items.push({ label, value: mins, highlight: d === 0, tip: `<strong>${esc(date.toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" }))}</strong><br>${mins} dakika çalışma` });
    }
    return items;
  }

  function renderToday(focusData, mistakesData, badgeData) {
    const box = document.getElementById("today-card");
    if (!box || !window.StawaCharts) return;
    const sessions = (focusData && focusData.sessions) || [];
    const settings = (focusData && focusData.settings) || {};
    const goal = Number(settings.dailyGoalMinutes) || 60;
    const today = dailyMinutes(sessions, 0);
    const bySubject = {};
    sessions.filter((s) => daysBetween(s.date) === 0).forEach((s) => { const k = s.subject || "Diğer"; bySubject[k] = (bySubject[k] || 0) + Number(s.minutes || 0); });
    const rw = computeRewards(mistakesData && mistakesData.reviewLog);
    const left = Math.max(0, goal - today);

    box.innerHTML = `
      <div class="today">
        <div id="today-ring"></div>
        <div class="today-text">
          <h2>Bugün ${today} dakika çalıştın</h2>
          <p>${left ? `Günlük hedefin ${goal} dakika; ${left} dakika kaldı.` : `Günlük ${goal} dakikalık hedefini tamamladın!`}</p>
          <div class="subject-chips">${Object.keys(bySubject).length ? Object.entries(bySubject).map(([k, v]) => `<span class="badge">${esc(k)}: ${v} dk</span>`).join("") : '<span class="schedule-time">Bugün henüz odak oturumu yok. Odak zamanından başlayabilirsin.</span>'}</div>
          <div class="choice-row" role="group" aria-label="Günlük hedef" style="margin:10px 0 0">
            <span class="schedule-time" style="align-self:center">Günlük hedef:</span>
            ${[30, 45, 60, 90, 120].map((v) => `<button type="button" class="chip" data-daily="${v}" aria-pressed="${v === goal}">${v} dk</button>`).join("")}
          </div>
        </div>
      </div>
      <h3>Son 7 gün</h3>
      <div class="chart" id="today-week"></div>
      <div class="reward-row" style="margin-top:14px">
        <strong>${rw.tier >= 0 ? "Rozetin: " + esc(TIERS[rw.tier].name) : "Bu hafta henüz rozet yok"}</strong>
        <a class="text-link" href="/ogrenci/hedeflerim#rozetler">Rozetlerim</a>
      </div>
      <div class="meter" role="img" aria-label="Bu hafta ${rw.thisWeek} tekrar"><div style="width:${Math.min(100, (rw.thisWeek / (rw.next ? rw.next.need : rw.thisWeek || 1)) * 100)}%"></div></div>
      <p class="schedule-time" style="margin:6px 0 0">Bu hafta ${rw.thisWeek} tekrar${rw.next ? `, "${esc(rw.next.name)}" rozetine ${rw.toNext} tekrar kaldı` : ", en yüksek rozettesin"}. ${rw.streak > 1 ? rw.streak + " gündür art arda tekrar yapıyorsun." : ""}</p>
      ${studyRewardHtml(badgeData)}
    `;
    window.StawaCharts.ring(box.querySelector("#today-ring"), { value: today, max: goal, center: today + " dk", sub: "hedef " + goal, ariaLabel: `Bugün ${today} dakika, günlük hedef ${goal} dakika` });
    window.StawaCharts.bar(box.querySelector("#today-week"), { items: weekBarItems(sessions), unit: "dk", goal: { value: goal, label: "Hedef " + goal + " dk" }, title: "Son 7 gün çalışma dakikaları", height: 150 });
    box.querySelectorAll("[data-daily]").forEach((b) => b.addEventListener("click", async () => {
      settings.dailyGoalMinutes = Number(b.getAttribute("data-daily"));
      await sendJson("/api/student/focus-settings", "PUT", { focusMinutes: settings.focusMinutes || 25, breakMinutes: settings.breakMinutes || 5, dailyGoalMinutes: settings.dailyGoalMinutes });
      renderToday({ sessions, settings }, mistakesData, badgeData);
    }));
    celebrateIfNew(rw);
    if (badgeData && badgeData.summary) celebrateStudyBadge(badgeData.summary);
  }

  // ---------- Sınav karnesi ----------
  async function setupReportCard() {
    const root = document.getElementById("report-card-root");
    if (!root) return;
    renderStudentTabbar("karne");
    const { data } = await api("/api/student/report-card");
    const exams = sortExams(data.exams);
    if (!exams.length) {
      root.innerHTML = `<div class="card empty-state">${starSvg()}<h2>Henüz sınav sonucu yok</h2><p>İlk deneme sınavından sonra karnen burada görünecek.</p></div>`;
      return;
    }
    let idx = exams.length - 1;

    function render() {
      const exam = exams[idx];
      const prev = idx > 0 ? exams[idx - 1] : null;
      const tot = examTotals(exam);
      const prevTot = prev ? examTotals(prev) : null;
      const delta = prevTot ? tot.net - prevTot.net : null;
      const classNet = (exam.subjects || []).reduce((s, x) => s + (x.classAverageNet || 0), 0);
      const topics = topicStats(exam).filter((t) => t.q >= 3);
      const weak = topics.slice().sort((a, b) => a.pct - b.pct).slice(0, 3);
      const strong = topics.slice().sort((a, b) => b.pct - a.pct).slice(0, 3);

      const subjectsHtml = (exam.subjects || []).map((s) => {
        const t = subjectTotals(s, penaltyOf(exam));
        const p = prev ? (prev.subjects || []).find((x) => x.name === s.name) : null;
        const pd = p ? t.net - subjectTotals(p, penaltyOf(prev)).net : null;
        const pct = Math.max(0, (t.net / t.q) * 100);
        const avgPct = Math.max(0, ((s.classAverageNet || 0) / t.q) * 100);
        const rows = (s.topics || []).map((tp) => {
          const q = tp.c + tp.w + tp.b;
          return `<tr><td>${esc(tp.name)}</td><td class="num">${q}</td><td class="num">${tp.c}</td><td class="num">${tp.w}</td><td class="num">${tp.b}</td><td class="num">%${q ? Math.round(tp.c / q * 100) : 0}</td></tr>`;
        }).join("");
        return `
          <div class="subject-row">
            <div class="subject-head">
              <h3>${esc(s.name)}</h3>
              <span class="subject-net">${fmt(t.net, 2)} net</span>
            </div>
            <div class="subject-counts">${t.q} soru: ${t.c} doğru, ${t.w} yanlış, ${t.b} boş${pd != null ? ` <span class="${pd >= 0 ? "delta-up" : "delta-down"}" style="font-weight:700;color:${pd >= 0 ? "var(--success)" : "var(--error)"}">(${pd >= 0 ? "+" : ""}${fmt(pd, 2)})</span>` : ""}</div>
            <div class="bar" role="img" aria-label="${esc(s.name)}: ${fmt(t.net, 2)} net, sınıf ortalaması ${fmt(s.classAverageNet || 0, 1)}">
              <div class="bar-fill" style="width:${pct.toFixed(1)}%"></div>
              <div class="bar-mark" style="left:calc(${avgPct.toFixed(1)}% - 1px)"></div>
            </div>
            <div class="bar-legend">Çizgi: sınıf ortalaması (${fmt(s.classAverageNet || 0, 1)} net)</div>
            <details class="topics">
              <summary>Konu konu gör</summary>
              <table class="topic-table">
                <thead><tr><th>Konu</th><th class="num">Soru</th><th class="num">D</th><th class="num">Y</th><th class="num">B</th><th class="num">Başarı</th></tr></thead>
                <tbody>${rows}</tbody>
              </table>
            </details>
          </div>
        `;
      }).join("");

      root.innerHTML = `
        <div class="seg" role="group" aria-label="Sınav seçimi">
          ${exams.map((e, i) => `<button type="button" data-exam="${i}" aria-pressed="${i === idx}">${esc(shortTitle(e))}</button>`).join("")}
        </div>

        <div class="score-hero">
          <div class="stat">
            <div class="stat-label">${esc(exam.title)}</div>
            <div class="stat-value">${fmt(tot.net, 2)} net</div>
            ${delta != null ? `<div class="${delta >= 0 ? "delta-up" : "delta-down"}">${delta >= 0 ? "Bir önceki sınava göre +" : "Bir önceki sınava göre "}${fmt(delta, 2)} net</div>` : '<div class="stat-label">İlk sınavın</div>'}
          </div>
          <div class="stat">
            <div class="stat-value">${tot.c}<span style="font-size:1rem;color:var(--muted)"> / ${tot.q}</span></div>
            <div class="stat-label">Doğru cevap</div>
          </div>
          <div class="stat">
            <div class="stat-value">${fmt(classNet, 1)}</div>
            <div class="stat-label">Sınıf ortalaması (net)</div>
          </div>
        </div>

        <section class="card">
          <h2>Net gelişimi</h2>
          <p class="lead">${(() => {
            if (exams.length < 2) return "İkinci denemenden sonra gelişimin burada çizgi olarak görünecek.";
            const dlt = examTotals(exams[exams.length - 1]).net - examTotals(exams[0]).net;
            return dlt >= 0 ? `İlk denemenden bu yana netini ${fmt(dlt, 1)} artırdın.` : `İlk denemene göre netin ${fmt(Math.abs(dlt), 1)} düştü; zayıf konularına bakalım.`;
          })()}</p>
          <div class="chart" id="net-trend"></div>
        </section>

        <section class="card">
          <h2>Analiz</h2>
          <p class="lead">Net hesabında ${penaltyOf(exam)} yanlış 1 doğruyu götürür${exam.type === "YKS" ? " (YKS)" : " (LGS)"}. En az 3 sorusu olan konulara bakıldı.</p>
          ${exam.type === "YKS" ? (() => { const n = yksNets(exam); return `<p style="margin:0 0 12px"><span class="badge">TYT ${fmt(n.tyt, 2)} net</span> <span class="badge">AYT ${esc(exam.field || "")} ${fmt(n.ayt, 2)} net</span></p>`; })() : ""}
          <h3 style="margin-top:0">En çok zorlandığın konular</h3>
          <ul class="insight-list">
            ${weak.map((t) => `<li class="weak"><span><strong>${esc(t.topic)}</strong><br><span class="schedule-time">${esc(t.subject)}, ${t.c}/${t.q} doğru</span><br><a class="text-link" href="/ogrenci/sunum?ders=${encodeURIComponent(t.subject.replace(/^(TYT|AYT) /, ""))}&konu=${encodeURIComponent(t.topic)}">Bu konuya sunum hazırla</a></span><span class="pct">%${t.pct}</span></li>`).join("")}
          </ul>
          <a class="btn btn-soft btn-go" style="margin-top:12px" href="/ogrenci/yanlislarim">Bu konulardaki yanlışlarımı çalış</a>
          <h3>En güçlü olduğun konular</h3>
          <ul class="insight-list">
            ${strong.map((t) => `<li><span><strong>${esc(t.topic)}</strong><br><span class="schedule-time">${esc(t.subject)}</span></span><span class="pct">%${t.pct}</span></li>`).join("")}
          </ul>
        </section>

        <section class="card">
          <h2>Ders ders sonuçlar</h2>
          ${subjectsHtml}
        </section>
      `;

      root.querySelectorAll("[data-exam]").forEach((b) => b.addEventListener("click", () => {
        idx = Number(b.getAttribute("data-exam"));
        render();
      }));

      const trendEl = root.querySelector("#net-trend");
      if (trendEl && window.StawaCharts) {
        window.StawaCharts.line(trendEl, {
          labels: exams.map((e) => shortTitle(e)),
          series: [
            { name: "Senin netin", values: exams.map((e) => examTotals(e).net), style: "main" },
            { name: "Sınıf ortalaması", values: exams.map((e) => (e.subjects || []).reduce((s, x) => s + (x.classAverageNet || 0), 0)), style: "ref" }
          ],
          unit: "net", digits: 1, title: "Deneme sınavlarındaki toplam net", height: 200
        });
      }
    }

    render();
  }

  // ---------- Soru bileşeni (yanlışlarım ve haftalık tekrar ortak) ----------
  function mountQuestion(container, { question, options, correctAnswer, hint, onDone }) {
    const tried = [];
    let solved = false;
    const shuffled = shuffle(options || []);

    function render() {
      container.innerHTML = `
        <div class="question-text">${esc(question)}</div>
        <div class="options-list">
          ${shuffled.map((opt) => {
            let cls = "option-btn", tag = "";
            if (solved && opt === correctAnswer) { cls += " is-correct"; tag = '<span class="badge ok">Doğru</span>'; }
            else if (tried.includes(opt)) { cls += " is-wrong"; tag = '<span class="badge err">Yanlış</span>'; }
            return `<button type="button" class="${cls}" data-opt="${esc(opt)}" ${solved || tried.includes(opt) ? "disabled" : ""}><span>${esc(opt)}</span>${tag}</button>`;
          }).join("")}
        </div>
        ${!solved && tried.length && hint ? `<div class="alert warn" style="margin:12px 0 0"><strong>İpucu:</strong> ${esc(hint)}</div>` : ""}
      `;
      container.querySelectorAll("[data-opt]").forEach((b) => b.addEventListener("click", () => {
        const opt = b.getAttribute("data-opt");
        const firstTry = tried.length === 0;
        if (opt === correctAnswer) {
          solved = true;
          render();
          onDone && onDone({ correct: true, firstTry });
        } else {
          tried.push(opt);
          render();
          if (firstTry) onDone && onDone({ correct: false, firstTry: true });
        }
      }));
    }
    render();
  }

  // ---------- Yanlışlarım ----------
  async function setupMistakes() {
    const root = document.getElementById("mistakes-root");
    if (!root) return;
    renderStudentTabbar("yanlis");
    const { data } = await api("/api/student/mistakes");
    const all = (data.mistakes || []).slice().sort((a, b) => new Date(b.date) - new Date(a.date));
    let filterSubject = "Tümü";
    let showLearned = false;

    if (!all.length) {
      root.innerHTML = `<div class="card empty-state">${starSvg()}<h2>Henüz yanlışın yok</h2><p>Test ve deneme sınavlarında yanlış yaptığın sorular burada toplanır.</p></div>`;
      return;
    }

    const subjects = ["Tümü"].concat([...new Set(all.map((m) => m.subject))]);

    function render() {
      const list = all.filter((m) => (filterSubject === "Tümü" || m.subject === filterSubject) && (showLearned || m.status !== "learned"));
      const openCount = all.filter((m) => m.status !== "learned").length;
      root.innerHTML = `
        <p class="lead">${openCount ? `${openCount} sorun seni bekliyor. Her birinde neden yanlış yaptığını oku, sonra benzerini çöz.` : "Bütün yanlışlarını tekrar sorusuyla öğrendin."}</p>
        <div class="filter-row" role="group" aria-label="Derse göre süz">
          ${subjects.map((s) => `<button type="button" class="chip" data-subject="${esc(s)}" aria-pressed="${s === filterSubject}">${esc(s)}</button>`).join("")}
          <button type="button" class="chip" id="toggle-learned" aria-pressed="${showLearned}">Öğrendiklerimi de göster</button>
        </div>
        <div id="mistake-list">
          ${list.length ? list.map((m) => `
            <article class="mistake" data-id="${esc(m.id)}">
              <div class="mistake-meta">
                <span class="badge">${esc(m.subject)}</span>
                <span>${esc(m.topic)}</span>
                <span>${esc(m.source)}, ${relDay(m.date).toLocaleLowerCase("tr-TR")}</span>
                ${m.status === "learned" ? '<span class="badge ok">Öğrenildi</span>' : ""}
              </div>
              <div class="question-text">${esc(m.question)}</div>
              <div class="answer-pair">
                <div class="yours">Senin cevabın<b>${esc(m.studentAnswer)}</b></div>
                <div class="right">Doğru cevap<b>${esc(m.correctAnswer)}</b></div>
              </div>
              <div class="why"><strong>Nerede karıştı?</strong>${esc(m.misconception || m.explanation)}</div>
              ${m.misconception && m.explanation ? `<p style="margin:0 0 12px">${esc(m.explanation)}</p>` : ""}
              ${window.StawaAI ? `<div class="ai-slot"><div class="ai-actions" style="margin:0 0 12px">
                <button type="button" class="btn btn-soft" data-ai="feedback">Hatamı açıkla</button>
                <button type="button" class="btn btn-soft" data-ai="topic">Konuyu anlat</button>
              </div><div class="ai-results"></div></div>` : ""}
              <p style="margin:0 0 12px"><a class="text-link" href="/ogrenci/sunum?ders=${encodeURIComponent(m.subject)}&konu=${encodeURIComponent(m.topic)}">Bu konuya sunum hazırla</a></p>
              ${m.similar && m.similar.question ? `
                <div class="practice-box">
                  <div class="practice-title">Benzerini dene</div>
                  <div class="practice-slot"></div>
                </div>` : ""}
            </article>
          `).join("") : `<div class="card empty-state">${starSvg()}<h2>Bu derste açık yanlışın yok</h2><p>Başka bir ders seç ya da öğrendiklerini göster.</p></div>`}
        </div>
      `;

      root.querySelectorAll("[data-subject]").forEach((b) => b.addEventListener("click", () => { filterSubject = b.getAttribute("data-subject"); render(); }));
      root.querySelector("#toggle-learned").addEventListener("click", () => { showLearned = !showLearned; render(); });

      // Yapay zekâ düğmeleri: modele yalnızca konu, soru, seçilen ve doğru cevap gider
      root.querySelectorAll(".mistake").forEach((card) => {
        const m = all.find((x) => x.id === card.getAttribute("data-id"));
        if (!m) return;
        card.querySelectorAll("[data-ai]").forEach((b) => b.addEventListener("click", async () => {
          const kind = b.getAttribute("data-ai");
          const idle = b.textContent;
          b.disabled = true;
          b.setAttribute("aria-busy", "true");
          b.textContent = kind === "feedback" ? "Hatana bakılıyor…" : "Konu hazırlanıyor…";
          const payload = kind === "feedback"
            ? { topic: m.subject + " - " + m.topic, question: m.question, selectedAnswer: m.studentAnswer, correctAnswer: m.correctAnswer }
            : { topic: m.subject + " - " + m.topic, question: m.question };
          const fallback = kind === "feedback"
            ? [m.misconception, m.explanation].filter(Boolean).join(" ")
            : (m.explanation || "Bu konu için kayıtlı bir özet yok.") + (m.similar && m.similar.hint ? " İpucu: " + m.similar.hint : "");
          const result = await window.StawaAI.ask(kind, payload, fallback);
          b.remove();
          card.querySelector(".ai-results").insertAdjacentHTML("beforeend",
            window.StawaAI.resultHtml(kind === "feedback" ? "Senin hatan" : "Konu: " + m.topic, result));
          void idle;
        }));
      });

      root.querySelectorAll(".mistake").forEach((card) => {
        const m = all.find((x) => x.id === card.getAttribute("data-id"));
        const slot = card.querySelector(".practice-slot");
        if (!m || !slot) return;
        mountQuestion(slot, {
          question: m.similar.question,
          options: m.similar.options,
          correctAnswer: m.similar.correctAnswer,
          hint: m.similar.hint,
          onDone: async ({ correct }) => {
            if (!correct) return;
            await sendJson("/api/student/mistakes/attempt", "POST", { id: m.id, correct: true, mode: "practice" });
            const wasOpen = m.status !== "learned";
            m.status = "learned";
            if (wasOpen) {
              const note = document.createElement("div");
              note.className = "feedback right";
              note.innerHTML = "<strong>Öğrendin!</strong><p>Bu soru haftalık tekrarında bir kez daha karşına çıkacak.</p>";
              slot.appendChild(note);
            }
          }
        });
      });
    }

    render();
  }

  // ---------- Haftalık tekrar ----------
  async function setupWeeklyReview() {
    const root = document.getElementById("review-root");
    if (!root) return;
    renderStudentTabbar("yanlis");
    const { data } = await api("/api/student/mistakes");
    const week = (data.mistakes || []).filter((m) => inLastWeek(m.date) && m.options && m.options.length);
    // Önce açık olanlar, sonra öğrenilenler; en fazla 6 soru
    const items = week.sort((a, b) => (a.status === "learned") - (b.status === "learned")).slice(0, 6);

    if (!items.length) {
      root.innerHTML = `<div class="card empty-state">${starSvg()}<h2>Bu hafta tekrar edilecek soru yok</h2><p>Yanlış yaptığın sorular, bir hafta içinde burada yeniden karşına çıkar.</p></div>`;
      return;
    }

    let i = 0;
    const results = [];

    function renderStart() {
      root.innerHTML = `
        <section class="quiz-surface">
          <div class="quiz-start">
            ${starSvg("quiz-start-star")}
            <div>
              <h2>${items.length} soruluk tekrar</h2>
              <p>Bu hafta yanlış yaptığın soruların aynısı, şıklar karışık sırayla. Unutmadığını görelim.</p>
            </div>
            <button type="button" class="btn btn-primary btn-go" id="review-start">Tekrara başla</button>
          </div>
        </section>
        <section class="card">
          <h2>Bu haftanın soruları</h2>
          ${items.map((m) => `<div class="result-row"><span>${esc(m.question)}</span><span class="badge ${m.status === "learned" ? "ok" : ""}">${esc(m.subject)}</span></div>`).join("")}
        </section>
      `;
      root.querySelector("#review-start").addEventListener("click", renderQuestion);
    }

    function renderQuestion() {
      const m = items[i];
      root.innerHTML = `
        <section class="quiz-surface">
          <div class="quiz-meta"><span>Soru ${i + 1} / ${items.length}</span><span class="badge">${esc(m.subject)}</span></div>
          <div class="progress-track"><div class="progress-fill" style="width:${(i / items.length) * 100}%"></div></div>
          <div id="review-q"></div>
          <div id="review-after"></div>
        </section>
      `;
      let recorded = false;
      mountQuestion(root.querySelector("#review-q"), {
        question: m.question,
        options: m.options,
        correctAnswer: m.correctAnswer,
        hint: m.misconception,
        onDone: async ({ correct, firstTry }) => {
          if (!recorded && firstTry) {
            recorded = true;
            results[i] = correct;
            sendJson("/api/student/mistakes/attempt", "POST", { id: m.id, correct, mode: "review" });
          }
          if (correct) {
            root.querySelector("#review-after").innerHTML = `
              <div class="feedback right"><strong>${results[i] ? "Hatırladın!" : "Şimdi oldu."}</strong><p>${esc(m.explanation || "")}</p></div>
              <button type="button" class="btn btn-primary btn-go" style="margin-top:14px" id="review-next">${i + 1 < items.length ? "Sonraki soru" : "Sonucu gör"}</button>
            `;
            const next = root.querySelector("#review-next");
            next.focus();
            next.addEventListener("click", () => {
              i += 1;
              if (i < items.length) renderQuestion(); else renderSummary();
            });
          }
        }
      });
    }

    function renderSummary() {
      const ok = results.filter(Boolean).length;
      root.innerHTML = `
        <section class="quiz-surface">
          <div class="summary-stars" role="img" aria-label="${ok} / ${items.length} ilk denemede doğru">${items.map((_, k) => starSvg(results[k] ? "earned" : "")).join("")}</div>
          <div class="summary-score">
            <div class="score">${ok} / ${items.length} hatırladın</div>
            <p>${ok === items.length ? "Harika, bu haftanın yanlışlarını kalıcı olarak öğrendin." : "Hatırlamadıkların Yanlışlarım listesinde açık kaldı."}</p>
          </div>
          <a class="btn btn-primary btn-go" href="/ogrenci/yanlislarim">Yanlışlarıma git</a>
        </section>
      `;
    }

    renderStart();
  }

  // ---------- Yapay zekâ asistanı ----------
  async function setupAssistant() {
    const root = document.getElementById("assistant-root");
    if (!root) return;
    renderStudentTabbar("asistan");

    const chat = root.querySelector("#chat");
    const form = root.querySelector("#chat-form");
    const input = root.querySelector("#chat-input");
    const sendBtn = root.querySelector("#chat-send");
    const history = [];
    let busy = false;

    const { data: me } = await api("/api/me");
    const consent = me.consentPreferences && me.consentPreferences.aiFeedbackConsent;

    function addMsg(role, text, extra) {
      const div = document.createElement("div");
      div.className = "msg " + role + (extra ? " " + extra : "");
      div.textContent = text;
      chat.appendChild(div);
      div.scrollIntoView({ block: "end", behavior: "smooth" });
      return div;
    }

    addMsg("bot", "Merhaba! Ben Stawa asistanıyım. Takıldığın bir soruyu ya da konuyu yaz; cevabı hemen söylemek yerine adım adım düşünmene yardım edeceğim.");

    if (!consent) {
      const note = addMsg("note", "");
      note.innerHTML = 'Asistanı kullanmak için yapay zekâ iznini açman gerekiyor. <a href="/profil">Profil sayfasından izin ver</a>.';
      input.disabled = true;
      sendBtn.disabled = true;
      root.querySelectorAll("[data-suggest]").forEach((b) => (b.disabled = true));
      return;
    }

    async function send(text) {
      if (busy || !text.trim()) return;
      busy = true;
      sendBtn.disabled = true;
      addMsg("user", text);
      history.push({ role: "user", content: text });
      input.value = "";
      const thinking = addMsg("bot", "Düşünüyorum…", "thinking");
      const slowTimer = setTimeout(() => {
        thinking.textContent = "Hâlâ düşünüyorum. Yapay zekâ bu bilgisayarda çalıştığı için biraz sürebilir…";
      }, 20000);
      const controller = new AbortController();
      const abortTimer = setTimeout(() => controller.abort(), 180000);
      try {
        const res = await fetch("/api/ai/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: history }),
          signal: controller.signal
        });
        let data = {};
        try { data = await res.json(); } catch (_e) { data = {}; }
        clearTimeout(slowTimer); clearTimeout(abortTimer);
        thinking.remove();
        if (res.ok && data.ok) {
          addMsg("bot", data.reply);
          history.push({ role: "assistant", content: data.reply });
        } else {
          const reasons = {
            rate_limit: "Kısa sürede çok fazla soru sordun. Birkaç dakika sonra tekrar dene.",
            quota: "Yapay zekâ hizmetinin kullanım kotası şu an dolu. Biraz sonra tekrar dene.",
            timeout: "Asistan zamanında cevap veremedi. Tekrar dene.",
            consent_required: "Yapay zekâ iznin kapalı. Profil sayfasından açabilirsin."
          };
          addMsg("note", data.source === "offline_demo" && data.error ? data.error : (reasons[data.reason] || "Asistan şu an cevap veremedi. Biraz sonra tekrar dene."));
          history.pop();
        }
      } catch (_e) {
        clearTimeout(slowTimer); clearTimeout(abortTimer);
        thinking.remove();
        addMsg("note", "Cevap çok uzun sürdü ya da bağlantı kurulamadı. Biraz sonra tekrar dene.");
        history.pop();
      }
      busy = false;
      sendBtn.disabled = false;
      input.focus();
    }

    form.addEventListener("submit", (e) => { e.preventDefault(); send(input.value); });
    root.querySelectorAll("[data-suggest]").forEach((b) => b.addEventListener("click", () => send(b.textContent)));
  }

  // ---------- Odak zamanı ----------
  const APP_CATALOG = [
    { key: "calculator", label: "Hesap makinesi", icon: "calc" },
    { key: "notes", label: "Notlarım", icon: "notes" },
    { key: "dictionary", label: "Sözlük", icon: "book", href: "https://sozluk.gov.tr" },
    { key: "mistakes", label: "Yanlışlarım", icon: "redo", href: "/ogrenci/yanlislarim" },
    { key: "assistant", label: "Yapay zekâ asistanı", icon: "chat", href: "/ogrenci/asistan" },
    { key: "music", label: "Müzik", icon: "music" },
    { key: "video", label: "Video", icon: "video" },
    { key: "games", label: "Oyunlar", icon: "games" },
    { key: "social", label: "Sosyal medya", icon: "social" }
  ];

  // Ders çalışmaya yardım eden araçlar odakta hiç kilitlenmez
  const ALWAYS_ALLOWED = ["mistakes", "assistant"];
  const LEAVE_LIMIT = 3;

  // Yanlışlarım / Asistan odaktan çıkmadan, sayfanın içinde açılır (sayaç durmaz)
  function openEmbedded(href, title) {
    const wrap = openModal(title, `<iframe class="embed-frame" src="${href}${href.includes("?") ? "&" : "?"}gomulu=1" title="${esc(title)}"></iframe>`);
    wrap.classList.add("embed-modal");
    return wrap;
  }

  async function setupFocus() {
    const root = document.getElementById("focus-root");
    if (!root) return;
    renderStudentTabbar("odak");
    const { data } = await api("/api/student/focus");
    const settings = data.settings || { focusMinutes: 25, breakMinutes: 5 };
    const allowed = [...new Set([...(data.allowedApps || []), ...ALWAYS_ALLOWED])];
    let sessionKey = "";
    let teacherNotified = null; // null: henüz değil, sayı: bildirilen öğretmen sayısı
    let skipNextLeave = false;  // izinli dış uygulama (sözlük) açılınca çıkış sayılmaz
    const sessions = data.sessions || [];

    let focusMin = Number(settings.focusMinutes) || 25;
    let breakMin = Number(settings.breakMinutes) || 5;
    let phase = "idle"; // idle | focus | break
    let remaining = focusMin * 60;
    let total = remaining;
    let timer = null;
    let leftCount = 0;
    let elapsedFocus = 0;
    let subject = "Matematik";

    const R = 120, CIRC = 2 * Math.PI * R;

    function weekHtml() {
      const days = [];
      for (let d = 6; d >= 0; d--) {
        const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() - d);
        const mins = sessions.filter((s) => daysBetween(s.date) === d).reduce((a, s) => a + Number(s.minutes || 0), 0);
        days.push({ label: date.toLocaleDateString("tr-TR", { weekday: "short" }), mins, today: d === 0 });
      }
      const sum = days.reduce((a, x) => a + x.mins, 0);
      const goal = Number(settings.dailyGoalMinutes) || 60;
      const hit = days.filter((x) => x.mins >= goal).length;
      return `
        <p class="lead" style="margin-bottom:4px">Son 7 günde toplam <strong>${sum} dakika</strong> odaklandın; ${hit} gün ${goal} dakikalık günlük hedefine ulaştın.</p>
        <div class="chart" id="focus-week"></div>
      `;
    }

    function appsHtml(running) {
      return APP_CATALOG.map((a) => {
        const ok = allowed.includes(a.key);
        const disabled = running && !ok;
        const tag = a.href && !disabled ? "a" : "button";
        const attrs = tag === "a" ? `href="${a.href}" ${a.href.startsWith("http") ? 'target="_blank" rel="noopener"' : ""}` : 'type="button"';
        return `<${tag} class="app-tile" data-app="${a.key}" ${attrs} ${disabled ? 'aria-disabled="true" tabindex="-1"' : ""}>
          ${icon(disabled ? "lock" : a.icon)}${esc(a.label)}${disabled ? "<small>Ders sırasında kapalı</small>" : ok ? "" : "<small>Odak dışında açık</small>"}
        </${tag}>`;
      }).join("");
    }

    function mm(sec) {
      const m = Math.floor(sec / 60), s = sec % 60;
      return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
    }

    function render() {
      const running = phase !== "idle";
      const offset = CIRC * (1 - remaining / total);
      root.innerHTML = `
        <section class="quiz-surface">
          ${running ? "" : `
            <label for="focus-subject">Hangi derse çalışacaksın?</label>
            <select id="focus-subject" style="margin-bottom:14px">
              ${["Matematik", "Türkçe", "Fen Bilimleri", "Sosyal Bilgiler", "İngilizce", "Din Kültürü"].map((s) => `<option ${s === subject ? "selected" : ""}>${s}</option>`).join("")}
            </select>
            <div class="section-label" style="margin-top:0">Odak süresi</div>
            <div class="choice-row" role="group" aria-label="Odak süresi">
              ${[15, 20, 25, 30, 45].map((v) => `<button type="button" class="chip" data-focus="${v}" aria-pressed="${v === focusMin}">${v} dk</button>`).join("")}
            </div>
            <div class="section-label" style="margin-top:4px">Mola</div>
            <div class="choice-row" role="group" aria-label="Mola süresi">
              ${[5, 10, 15].map((v) => `<button type="button" class="chip" data-break="${v}" aria-pressed="${v === breakMin}">${v} dk</button>`).join("")}
            </div>
          `}
          <div class="timer-wrap">
            <div class="timer ${phase === "break" ? "is-break" : ""}">
              <svg viewBox="0 0 280 280" aria-hidden="true">
                <circle class="track" cx="140" cy="140" r="${R}"/>
                <circle class="ring" cx="140" cy="140" r="${R}" stroke-dasharray="${CIRC.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"/>
              </svg>
              <div class="timer-label">
                <div class="timer-time" id="timer-time" role="timer" aria-live="off">${mm(remaining)}</div>
                <div class="timer-phase">${phase === "focus" ? esc(subject) + " odağı" : phase === "break" ? "Mola" : "Hazır"}</div>
              </div>
            </div>
          </div>
          ${phase === "focus" && leftCount ? `<div class="alert warn" role="status">${leftCount < LEAVE_LIMIT
            ? `Odak sırasında ${leftCount} kez uygulamadan çıktın. ${LEAVE_LIMIT}. çıkışta öğretmenine bildirim gider.`
            : teacherNotified ? `Odak sırasında ${leftCount} kez uygulamadan çıktın. Öğretmenine bildirim gönderildi.`
            : `Odak sırasında ${leftCount} kez uygulamadan çıktın. Bu, velinin haftalık raporunda görünür.`}</div>` : ""}
          <div class="timer-controls">
            ${phase === "idle" ? `<button type="button" class="btn btn-primary btn-go" id="focus-start" style="grid-column:1/-1">Odaklanmaya başla</button>`
              : `<button type="button" class="btn btn-primary" id="focus-pause">${timer ? "Duraklat" : "Devam et"}</button><button type="button" class="btn btn-outline" id="focus-stop">Bitir</button>`}
          </div>
        </section>

        <section class="card">
          <h2>Ders sırasında izinli uygulamalar</h2>
          <p class="lead">Yanlışlarım ve yapay zekâ asistanı odakta her zaman açık; sayaç durmadan bu sayfanın içinde açılır. Diğer araçları velin seçer. Uygulamadan ${LEAVE_LIMIT} kez çıkarsan öğretmenine bildirim gider.</p>
          <div class="apps-grid">${appsHtml(phase === "focus")}</div>
        </section>

        ${running ? "" : `<section class="card"><h2>Bu hafta</h2>${weekHtml()}</section>`}
      `;
      const wk = root.querySelector("#focus-week");
      if (wk && window.StawaCharts) {
        const goal = Number(settings.dailyGoalMinutes) || 60;
        window.StawaCharts.bar(wk, { items: weekBarItems(sessions), unit: "dk", goal: { value: goal, label: "Günlük hedef " + goal + " dk" }, title: "Son 7 gün odak dakikaları", height: 170 });
      }
      bind();
    }

    function updateClock() {
      const el = document.getElementById("timer-time");
      if (el) el.textContent = mm(remaining);
      const ring = root.querySelector(".ring");
      if (ring) ring.setAttribute("stroke-dashoffset", (CIRC * (1 - remaining / total)).toFixed(1));
      document.title = (phase === "focus" ? "Odak " : "Mola ") + mm(remaining) + " — Stawa";
    }

    function beep() {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        [0, 0.25, 0.5].forEach((t) => {
          const o = ctx.createOscillator(), g = ctx.createGain();
          o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
          g.gain.setValueAtTime(0.15, ctx.currentTime + t);
          g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2);
          o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.22);
        });
      } catch (_e) { /* ses kapalı olabilir */ }
    }

    function tick() {
      remaining -= 1;
      if (phase === "focus") elapsedFocus += 1;
      if (remaining <= 0) {
        clearInterval(timer); timer = null;
        beep();
        if (phase === "focus") {
          saveSession(true);
          phase = "break"; total = remaining = breakMin * 60;
          timer = setInterval(tick, 1000);
          exitFull();
          render();
        } else {
          finish();
        }
        return;
      }
      updateClock();
    }

    function enterFull() {
      document.body.classList.add("focus-running");
      if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
    }
    function exitFull() {
      document.body.classList.remove("focus-running");
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    }

    async function saveSession(completed) {
      const minutes = Math.round(elapsedFocus / 60);
      if (minutes < 1) return;
      sessions.push({ date: new Date().toISOString(), minutes, completed, leftCount });
      elapsedFocus = 0;
      const { data: sd } = await sendJson("/api/student/focus-session", "POST", { minutes, completed, leftCount, subject });
      if (sd && sd.summary) celebrateStudyBadge(sd.summary);
    }

    async function reportLeaves() {
      if (leftCount < LEAVE_LIMIT || !sessionKey) return;
      const { data: ad } = await sendJson("/api/student/focus-alert", "POST", { leftCount, subject, sessionKey });
      teacherNotified = ad && ad.ok ? Number(ad.notified || 0) : 0;
      if (phase === "focus") render();
    }

    function finish() {
      clearInterval(timer); timer = null;
      phase = "idle"; total = remaining = focusMin * 60; leftCount = 0;
      exitFull();
      document.title = "Odak Zamanı — Stawa";
      render();
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden && phase === "focus" && timer) {
        if (skipNextLeave) { skipNextLeave = false; return; }
        leftCount += 1;
        if (leftCount >= LEAVE_LIMIT) reportLeaves();
      }
      if (!document.hidden && phase === "focus") render();
    });

    function bind() {
      root.querySelectorAll("[data-focus]").forEach((b) => b.addEventListener("click", () => {
        focusMin = Number(b.getAttribute("data-focus")); total = remaining = focusMin * 60;
        sendJson("/api/student/focus-settings", "PUT", { focusMinutes: focusMin, breakMinutes: breakMin });
        render();
      }));
      root.querySelectorAll("[data-break]").forEach((b) => b.addEventListener("click", () => {
        breakMin = Number(b.getAttribute("data-break"));
        sendJson("/api/student/focus-settings", "PUT", { focusMinutes: focusMin, breakMinutes: breakMin });
        render();
      }));
      const subj = root.querySelector("#focus-subject");
      if (subj) subj.addEventListener("change", () => { subject = subj.value; });
      const start = root.querySelector("#focus-start");
      if (start) start.addEventListener("click", () => {
        if (typeof window.stawaStudyStarted === "function") window.stawaStudyStarted("focus");
        phase = "focus"; total = remaining = focusMin * 60; leftCount = 0; elapsedFocus = 0;
        sessionKey = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); teacherNotified = null;
        timer = setInterval(tick, 1000);
        enterFull();
        render();
      });
      const pause = root.querySelector("#focus-pause");
      if (pause) pause.addEventListener("click", () => {
        if (timer) { clearInterval(timer); timer = null; } else { timer = setInterval(tick, 1000); }
        render();
      });
      const stop = root.querySelector("#focus-stop");
      if (stop) stop.addEventListener("click", async () => {
        if (phase === "focus") await saveSession(false);
        finish();
      });
      root.querySelectorAll(".app-tile").forEach((t) => t.addEventListener("click", (e) => {
        if (t.getAttribute("aria-disabled") === "true") { e.preventDefault(); return; }
        const key = t.getAttribute("data-app");
        const href = t.getAttribute("href") || "";
        if (ALWAYS_ALLOWED.includes(key) && href.startsWith("/") && phase !== "idle") { e.preventDefault(); openEmbedded(href, (APP_CATALOG.find((a) => a.key === key) || {}).label || ""); }
        else if (href.startsWith("http")) { if (phase === "focus") skipNextLeave = true; }
        else if (key === "calculator") { e.preventDefault(); openCalculator(); }
        else if (key === "notes") { e.preventDefault(); openNotes(); }
        else if (!t.getAttribute("href")) { e.preventDefault(); openInfo(t.textContent.trim()); }
      }));
    }

    render();
  }

  // Basit pencere
  function openModal(title, bodyHtml) {
    const wrap = document.createElement("div");
    wrap.className = "modal-backdrop";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.innerHTML = `<div class="modal-box" style="max-width:420px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px">
        <h2 style="margin:0">${esc(title)}</h2>
        <button type="button" class="btn btn-outline btn-small" data-close>Kapat</button>
      </div>${bodyHtml}</div>`;
    document.body.appendChild(wrap);
    const close = () => wrap.remove();
    wrap.querySelector("[data-close]").addEventListener("click", close);
    wrap.addEventListener("click", (e) => { if (e.target === wrap) close(); });
    document.addEventListener("keydown", function onKey(e) { if (e.key === "Escape") { close(); document.removeEventListener("keydown", onKey); } });
    return wrap;
  }

  function openCalculator() {
    const keys = ["7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "−", "0", ",", "C", "+", "="];
    const w = openModal("Hesap makinesi", `<div class="calc"><div class="calc-display" aria-live="polite">0</div>${keys.map((k) => `<button type="button" class="${"÷×−+".includes(k) ? "op" : k === "=" ? "eq" : ""}" ${k === "=" ? 'style="grid-column:span 4"' : ""}>${k}</button>`).join("")}</div>`);
    const disp = w.querySelector(".calc-display");
    let expr = "";
    w.querySelectorAll(".calc button").forEach((b) => b.addEventListener("click", () => {
      const k = b.textContent;
      if (k === "C") expr = "";
      else if (k === "=") {
        try {
          const js = expr.replace(/÷/g, "/").replace(/×/g, "*").replace(/−/g, "-").replace(/,/g, ".");
          if (!/^[0-9+\-*/. ]+$/.test(js)) throw new Error();
          const v = Function('"use strict";return (' + js + ")")();
          expr = Number.isFinite(v) ? String(Math.round(v * 1e8) / 1e8).replace(".", ",") : "";
        } catch (_e) { expr = ""; disp.textContent = "Hata"; return; }
      } else expr += k;
      disp.textContent = expr || "0";
    }));
  }

  function openNotes() {
    let saved = "";
    try { saved = localStorage.getItem("stawa_notes") || ""; } catch (_e) { saved = ""; }
    const w = openModal("Notlarım", `<textarea id="notes-area" aria-label="Not" rows="8" placeholder="Ders sırasında aklına gelenleri yaz.">${esc(saved)}</textarea><p class="schedule-time" style="margin-top:8px">Notların yalnızca bu cihazda saklanır.</p>`);
    const ta = w.querySelector("textarea");
    ta.focus();
    ta.addEventListener("input", () => { try { localStorage.setItem("stawa_notes", ta.value); } catch (_e) { /* yok say */ } });
  }

  function openInfo(name) {
    openModal(name, `<p>${esc(name)} odak oturumu dışında kullanılabilir. Telefonundaki gerçek uygulamaları kilitlemek için Stawa'nın mobil sürümü gerekir; bu web sürümünde odaktan çıkışlar sayılarak veliye bildirilir.</p>`);
  }

  // ---------- Veli: erişilebilir haftalık rapor ----------
  const APP_LABELS = Object.fromEntries(APP_CATALOG.map((a) => [a.key, a.label]));

  async function setupWeeklyReport() {
    const root = document.getElementById("weekly-report-root");
    if (!root) return;
    const params = new URLSearchParams(location.search);
    const studentId = params.get("ogrenci");
    if (!studentId) { root.innerHTML = '<div class="alert error">Öğrenci seçilmedi. Veli panelinden raporu açın.</div>'; return; }

    const { res, data } = await api("/api/parent/weekly-report?studentId=" + encodeURIComponent(studentId));
    if (!res.ok || !data.ok) { root.innerHTML = `<div class="alert error">${esc(data.error || "Rapor yüklenemedi.")}</div>`; return; }

    const st = data.student;
    const name = st.firstName;
    const sessions = (data.focusSessions || []).filter((s) => inLastWeek(s.date));
    const focusTotal = sessions.reduce((a, s) => a + Number(s.minutes || 0), 0);
    const activeDays = new Set(sessions.map((s) => daysBetween(s.date))).size;
    const leftTotal = sessions.reduce((a, s) => a + Number(s.leftCount || 0), 0);
    const completedCount = sessions.filter((s) => s.completed).length;

    const mistakes = data.mistakes || [];
    const weekMistakes = mistakes.filter((m) => inLastWeek(m.date));
    const learnedWeek = mistakes.filter((m) => m.status === "learned" && m.learnedAt && inLastWeek(m.learnedAt)).length;
    const openAll = mistakes.filter((m) => m.status !== "learned");
    const reviews = (data.reviewLog || []).filter((r) => inLastWeek(r.date));
    const reviewOk = reviews.filter((r) => r.correct).length;

    const exams = sortExams(data.exams);
    const last = exams[exams.length - 1];
    const prev = exams.length > 1 ? exams[exams.length - 2] : null;
    const lastTot = last ? examTotals(last) : null;
    const delta = last && prev ? lastTot.net - examTotals(prev).net : null;
    const weakest = last ? topicStats(last).filter((t) => t.q >= 3).sort((a, b) => a.pct - b.pct)[0] : null;

    const openBySubject = {};
    openAll.forEach((m) => { openBySubject[m.subject] = (openBySubject[m.subject] || 0) + 1; });
    const topOpen = Object.entries(openBySubject).sort((a, b) => b[1] - a[1])[0];

    const sentences = [];
    sentences.push(`${name} bu hafta 7 günün ${activeDays} gününde çalıştı ve toplam ${focusTotal} dakika odaklandı.`);
    if (sessions.length) sentences.push(`${sessions.length} odak oturumunun ${completedCount} tanesini sonuna kadar tamamladı. Oturumlar sırasında ${leftTotal ? leftTotal + " kez uygulamadan çıktı" : "hiç uygulamadan çıkmadı"}.`);
    if (last) sentences.push(`Son deneme sınavında (${last.title}) toplam ${fmt(lastTot.net, 2)} net yaptı${delta != null ? `. Bu, bir önceki sınava göre ${fmt(Math.abs(delta), 2)} net ${delta >= 0 ? "artış" : "düşüş"} demek` : ""}.`);
    sentences.push(`Bu hafta ${weekMistakes.length} yanlış cevabı kaydedildi. Bu hafta ${learnedWeek} soruyu benzer bir soruyla tekrar çalışarak öğrendi. ${openAll.length ? openAll.length + " soru hâlâ tekrar bekliyor." : "Tekrar bekleyen sorusu yok."}`);
    if (reviews.length) sentences.push(`Haftalık tekrarda ${reviews.length} sorunun ${reviewOk} tanesini ilk denemede hatırladı.`);

    let advice = "Bu haftaki düzeni sürdürmesi için onu tebrik edebilirsiniz.";
    if (weakest) advice = `En çok zorlandığı konu ${weakest.subject} dersinde "${weakest.topic}" (başarı %${weakest.pct}). Bu konuda ${topOpen ? topOpen[1] : "birkaç"} sorusu tekrar bekliyor; birlikte 15 dakikalık bir tekrar planlayabilirsiniz.`;
    if (leftTotal >= 4) advice += " Odak sırasında telefonun başka uygulamalarına sık geçiyor; çalışma saatinde bildirimleri kapatmak yardımcı olabilir.";

    const days = [];
    for (let d = 6; d >= 0; d--) {
      const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() - d);
      const ds = sessions.filter((s) => daysBetween(s.date) === d);
      days.push({
        label: date.toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" }),
        mins: ds.reduce((a, s) => a + Number(s.minutes || 0), 0),
        left: ds.reduce((a, s) => a + Number(s.leftCount || 0), 0),
        n: ds.length
      });
    }

    const allowed = data.allowedApps || [];

    root.innerHTML = `
      <div class="page-intro">
        <h1>${esc(st.firstName)} ${esc(st.lastName)}: haftalık rapor</h1>
        <p>${new Date(Date.now() - 6 * DAY_MS).toLocaleDateString("tr-TR", { day: "numeric", month: "long" })} – ${new Date().toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" })}</p>
      </div>

      <div class="a11y-bar no-print" role="toolbar" aria-label="Okuma ayarları">
        <button type="button" class="btn btn-soft" id="read-aloud" aria-pressed="false">Sesli dinle</button>
        <button type="button" class="btn btn-outline" id="large-text" aria-pressed="false">Büyük yazı</button>
        <button type="button" class="btn btn-outline" id="high-contrast" aria-pressed="false">Yüksek kontrast</button>
        <button type="button" class="btn btn-outline" id="print-report">Yazdır</button>
      </div>

      <section class="card" aria-labelledby="sum-h" id="summary-section">
        <h2 id="sum-h">Bu haftanın özeti</h2>
        <ul class="plain-summary">${sentences.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>
        <div class="alert info" style="margin:12px 0 0"><strong>Öneri:</strong> ${esc(advice)}</div>
      </section>

      <div class="score-hero">
        <div class="stat"><div class="stat-value">${focusTotal} dk</div><div class="stat-label">Toplam odak süresi</div></div>
        <div class="stat"><div class="stat-value">${learnedWeek}</div><div class="stat-label">Öğrenilen yanlış</div></div>
        <div class="stat"><div class="stat-value">${leftTotal}</div><div class="stat-label">Odaktan çıkış</div></div>
      </div>

      <section class="card" aria-labelledby="focus-h">
        <h2 id="focus-h">Odak süresi</h2>
        <div class="chart" id="report-focus-chart" style="margin-bottom:12px"></div>
        <table class="report-table">
          <caption>Gün gün odak dakikaları ve uygulamadan çıkışlar</caption>
          <thead><tr><th scope="col">Gün</th><th scope="col" class="num">Oturum</th><th scope="col" class="num">Dakika</th><th scope="col" class="num">Çıkış</th></tr></thead>
          <tbody>${days.map((d) => `<tr><th scope="row" style="font-weight:400">${esc(d.label)}</th><td class="num">${d.n}</td><td class="num">${d.mins}</td><td class="num">${d.left}</td></tr>`).join("")}</tbody>
        </table>
      </section>

      ${last ? `
      <section class="card" aria-labelledby="exam-h">
        <h2 id="exam-h">Son sınav: ${esc(last.title)}</h2>
        <table class="report-table">
          <caption>Ders bazında net${prev ? " ve önceki sınava göre değişim" : ""}</caption>
          <thead><tr><th scope="col">Ders</th><th scope="col" class="num">Doğru</th><th scope="col" class="num">Yanlış</th><th scope="col" class="num">Net</th>${prev ? '<th scope="col" class="num">Değişim</th>' : ""}</tr></thead>
          <tbody>${(last.subjects || []).map((s) => {
            const t = subjectTotals(s, penaltyOf(last));
            const p = prev ? (prev.subjects || []).find((x) => x.name === s.name) : null;
            const dd = p ? t.net - subjectTotals(p, penaltyOf(prev)).net : null;
            return `<tr><th scope="row" style="font-weight:400">${esc(s.name)}</th><td class="num">${t.c}</td><td class="num">${t.w}</td><td class="num">${fmt(t.net, 2)}</td>${prev ? `<td class="num">${dd == null ? "-" : (dd >= 0 ? "+" : "−") + fmt(Math.abs(dd), 2)}</td>` : ""}</tr>`;
          }).join("")}</tbody>
        </table>
      </section>` : ""}

      <section class="card" aria-labelledby="mis-h">
        <h2 id="mis-h">Tekrar bekleyen yanlışlar</h2>
        ${openAll.length ? `<ul class="insight-list">${Object.entries(openBySubject).sort((a, b) => b[1] - a[1]).map(([s, n]) => `<li><span><strong>${esc(s)}</strong><br><span class="schedule-time">${esc([...new Set(openAll.filter((m) => m.subject === s).map((m) => m.topic))].join(", "))}</span></span><span class="pct">${n} soru</span></li>`).join("")}</ul>` : '<p class="lead" style="margin:0">Bekleyen yanlış yok.</p>'}
      </section>

      <section class="card no-print" aria-labelledby="apps-h">
        <h2 id="apps-h">Ders sırasında izinli uygulamalar</h2>
        <p class="lead">${esc(name)} odak oturumu başlattığında yalnızca işaretlediğiniz araçlar açılır. Diğerleri kilitli görünür.</p>
        <div id="apps-alert" class="alert hidden" role="status"></div>
        <form id="apps-form">
          ${APP_CATALOG.map((a) => `
            <label class="checkbox-card" for="app_${a.key}">
              <input type="checkbox" id="app_${a.key}" value="${a.key}" ${allowed.includes(a.key) || ALWAYS_ALLOWED.includes(a.key) ? "checked" : ""} ${ALWAYS_ALLOWED.includes(a.key) ? "disabled" : ""}>
              <span><span class="checkbox-title">${esc(a.label)}</span>${ALWAYS_ALLOWED.includes(a.key) ? '<span class="checkbox-desc">Ders çalışmaya yardım ettiği için odakta her zaman açık.</span>' : ""}</span>
            </label>`).join("")}
          <button type="submit" class="btn btn-primary">İzinleri kaydet</button>
        </form>
      </section>
    `;

    const rfc = root.querySelector("#report-focus-chart");
    if (rfc && window.StawaCharts) {
      const goal = Number(data.focusSettings && data.focusSettings.dailyGoalMinutes) || 60;
      window.StawaCharts.bar(rfc, { items: weekBarItems(sessions), unit: "dk", goal: { value: goal, label: "Günlük hedef " + goal + " dk" }, title: name + " son 7 gün odak dakikaları", height: 170 });
    }

    // Okuma ayarları (bu cihazda hatırlanır)
    const html = document.documentElement;
    function toggleClass(btnId, cls, storeKey) {
      const btn = root.querySelector("#" + btnId);
      let on = false;
      try { on = localStorage.getItem(storeKey) === "1"; } catch (_e) { on = false; }
      const apply = () => { html.classList.toggle(cls, on); btn.setAttribute("aria-pressed", String(on)); };
      apply();
      btn.addEventListener("click", () => {
        on = !on; apply();
        try { localStorage.setItem(storeKey, on ? "1" : "0"); } catch (_e) { /* yok say */ }
      });
    }
    toggleClass("large-text", "large-text", "stawa_large_text");
    toggleClass("high-contrast", "high-contrast", "stawa_high_contrast");

    const readBtn = root.querySelector("#read-aloud");
    if (!("speechSynthesis" in window)) {
      readBtn.disabled = true;
      readBtn.textContent = "Sesli dinleme bu tarayıcıda yok";
    } else {
      readBtn.addEventListener("click", () => {
        if (speechSynthesis.speaking) {
          speechSynthesis.cancel();
          readBtn.setAttribute("aria-pressed", "false");
          readBtn.textContent = "Sesli dinle";
          return;
        }
        const u = new SpeechSynthesisUtterance(sentences.join(" ") + " Öneri: " + advice);
        u.lang = "tr-TR";
        u.rate = 0.95;
        const trVoice = speechSynthesis.getVoices().find((v) => v.lang && v.lang.toLowerCase().startsWith("tr"));
        if (trVoice) u.voice = trVoice;
        u.onend = () => { readBtn.setAttribute("aria-pressed", "false"); readBtn.textContent = "Sesli dinle"; };
        readBtn.setAttribute("aria-pressed", "true");
        readBtn.textContent = "Okumayı durdur";
        speechSynthesis.speak(u);
      });
    }
    root.querySelector("#print-report").addEventListener("click", () => window.print());

    const appsForm = root.querySelector("#apps-form");
    const appsAlert = root.querySelector("#apps-alert");
    appsForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const chosen = [...appsForm.querySelectorAll("input:checked")].map((i) => i.value);
      const { res: r2, data: d2 } = await sendJson("/api/parent/app-policy", "PUT", { studentId, allowedApps: chosen });
      appsAlert.className = "alert " + (r2.ok && d2.ok ? "success" : "error");
      appsAlert.textContent = r2.ok && d2.ok
        ? "İzinler kaydedildi: " + (chosen.length ? chosen.map((k) => APP_LABELS[k]).join(", ") : "hiçbir uygulama") + "."
        : (d2.error || "İzinler kaydedilemedi.");
    });
  }

  // ---------- Hedeflerim: hedef okul, rozetler, fotoğraflı hedefler ----------
  // Fotoğraf yüklemeden önce telefonda küçültülür (en fazla 1000 px, JPEG)
  function compressImage(file, maxSide) {
    return new Promise((resolve, reject) => {
      if (!/^image\//.test(file.type)) { reject(new Error("type")); return; }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("read"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("decode"));
        img.onload = () => {
          const scale = Math.min(1, (maxSide || 1000) / Math.max(img.width, img.height));
          const c = document.createElement("canvas");
          c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL("image/jpeg", 0.82));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function setupGoals() {
    const root = document.getElementById("goals-root");
    if (!root) return;
    renderStudentTabbar("hedef");

    const [{ data }, { data: md }, { data: bd }] = await Promise.all([api("/api/student/goals"), api("/api/student/mistakes"), api("/api/student/badges")]);
    let goals = data.goals || [];
    let target = data.targetSchool || null;
    const catalog = data.schoolCatalog || [];
    const exams = sortExams(data.exams || []);
    let photoData = "";

    function schoolSection() {
      const nets = exams.map((e) => examTotals(e).net);
      const last = nets.length ? nets[nets.length - 1] : null;
      let body = '<p class="lead">Henüz hedef okul seçmedin.</p>';
      if (target && target.pastNets && target.pastNets.length) {
        const past = target.pastNets.slice().sort((a, b) => a.year - b.year);
        const latestReq = past[past.length - 1];
        const firstReq = past[0];
        const gap = last == null ? null : latestReq.net - last;
        const gain = nets.length > 1 ? (nets[nets.length - 1] - nets[0]) / (nets.length - 1) : null;
        const progressFrom = nets.length ? nets[0] : 0;
        const pct = last == null ? 0 : Math.max(0, Math.min(100, ((last - progressFrom) / Math.max(1, latestReq.net - progressFrom)) * 100));
        let projection = "";
        if (gap != null && gap <= 0) projection = `Son denemende ${latestReq.year} yılının netini geçtin. Bu seviyeyi korumaya çalış.`;
        else if (gain && gain > 0) projection = `Deneme başına ortalama ${fmt(gain, 1)} net artırıyorsun. Bu hızla yaklaşık ${Math.ceil(gap / gain)} deneme sonra ${latestReq.year} seviyesine ulaşırsın.`;
        else if (gain != null) projection = "Son denemelerde netin artmadı. Zayıf konularına odaklanmak farkı kapatmanın en hızlı yolu.";
        else projection = "İkinci denemenden sonra ne kadar hızla yaklaştığını da göstereceğim.";
        const trend = firstReq.year !== latestReq.year ? ` Bu okulun neti ${firstReq.year}'ten ${latestReq.year}'e ${fmt(latestReq.net - firstReq.net, 1)} net arttı.` : "";
        body = `
          <p style="margin:0 0 10px"><strong>${esc(target.schoolName)}</strong>${target.isExample ? ' <span class="badge draft">Örnek veri</span>' : ""}</p>
          <div class="score-hero">
            <div class="stat"><div class="stat-value">${last == null ? "-" : fmt(last, 1)}</div><div class="stat-label">Son denemedeki netin</div></div>
            <div class="stat"><div class="stat-value">${fmt(latestReq.net, 1)}</div><div class="stat-label">${latestReq.year} yılı neti</div></div>
            <div class="stat"><div class="stat-value">${gap == null ? "-" : gap <= 0 ? "Geçtin" : fmt(gap, 1)}</div><div class="stat-label">${gap != null && gap <= 0 ? "Hedefin üstündesin" : "Kalan net"}</div></div>
          </div>
          <div class="reward-row"><span class="schedule-time">İlk denemenden ${latestReq.year} netine doğru ilerleme</span><strong>%${Math.round(pct)}</strong></div>
          <div class="meter" role="img" aria-label="Hedefe doğru ilerleme yüzde ${Math.round(pct)}"><div style="width:${pct}%"></div></div>
          <p style="margin:10px 0 4px">${esc(projection)}${esc(trend)}</p>
          <div class="chart" id="school-chart" style="margin-top:10px"></div>
          ${target.isExample ? '<p class="schedule-time" style="margin-top:8px">Bu okul ve netleri örnektir. Kendi hedef okulunun geçmiş yıl netlerini aşağıdan girebilirsin; gerçek değerleri MEB\'in yayımladığı tablolarda bulabilirsin.</p>' : ""}`;
      }
      return `
        <section class="card">
          <h2>Hedef okulum</h2>
          ${body}
          <details class="topics" style="margin-top:12px" ${target ? "" : "open"}>
            <summary>${target ? "Hedef okulu değiştir" : "Hedef okul seç"}</summary>
            <div class="form-group" style="margin-top:10px">
              <label for="school-pick">Hazır listeden seç</label>
              <select id="school-pick">
                <option value="">Seç</option>
                ${catalog.map((c) => `<option value="${esc(c.id)}">${esc(c.schoolName)}</option>`).join("")}
                <option value="custom">Kendi okulumu gireceğim</option>
              </select>
            </div>
            <form id="school-form" class="hidden">
              <div class="form-group"><label for="school-name">Okul adı</label><input type="text" id="school-name" maxlength="120" required></div>
              <label>Geçmiş yıllarda okula giren son öğrencinin neti (90 üzerinden)</label>
              <div class="school-years">
                ${[2023, 2024, 2025].map((y) => `<div><label for="net-${y}" class="schedule-time" style="font-weight:700">${y}</label><input type="number" id="net-${y}" data-year="${y}" min="0" max="90" step="0.01" inputmode="decimal"></div>`).join("")}
              </div>
              <button type="submit" class="btn btn-primary" style="margin-top:12px">Hedef okulu kaydet</button>
            </form>
            <div id="school-alert" class="alert hidden" role="status" style="margin-top:10px"></div>
          </details>
        </section>`;
    }

    // ---------- Lise: hedef bölüm, "geçen yıl bu netle nereye girerdin" ----------
    let tp = data.targetProgram || null;
    const programCatalog = data.programCatalog || [];
    const yksExams = exams.filter((e) => e.type === "YKS");

    function allPrograms() { return programCatalog.concat((tp && tp.customPrograms) || []); }

    function universitySection() {
      const latest = yksExams[yksExams.length - 1] || null;
      const nets = latest ? yksNets(latest) : null;
      const programs = allPrograms();
      const depts = [...new Set(programs.map((p) => p.department))];
      const dept = tp && tp.department;
      const list = programs.filter((p) => p.department === dept).sort((a, b) => (b.tytNet + b.aytNet) - (a.tytNet + a.aytNet));
      let summary = "";
      let rows = "";
      let pref = null;
      if (dept && nets && list.length) {
        const evald = list.map((p) => {
          const mt = Math.max(0, p.tytNet - nets.tyt), ma = Math.max(0, p.aytNet - nets.ayt);
          return Object.assign({}, p, { mt, ma, ok: mt === 0 && ma === 0 });
        });
        const best = evald.find((p) => p.ok);
        const closest = evald.filter((p) => !p.ok).sort((a, b) => (a.mt + a.ma) - (b.mt + b.ma))[0];
        const yr = (best || closest || evald[0]).year;
        summary = best
          ? `Son denemendeki netlerinle (TYT ${fmt(nets.tyt, 2)}, AYT ${fmt(nets.ayt, 2)}) geçen yıl (${yr}) ${esc(dept)} için en iyi seçeneğin <strong>${esc(best.university)}</strong> olurdu.`
          : `Son denemendeki netlerin (TYT ${fmt(nets.tyt, 2)}, AYT ${fmt(nets.ayt, 2)}) geçen yıl (${yr}) ${esc(dept)} için listedeki okullara henüz yetmezdi. En yakını <strong>${esc(closest.university)}</strong>: ${closest.mt ? fmt(closest.mt, 1) + " TYT" : ""}${closest.mt && closest.ma ? " ve " : ""}${closest.ma ? fmt(closest.ma, 1) + " AYT" : ""} net eksik.`;
        rows = evald.map((p) => `
          <li class="${p.ok ? "" : "weak"} ${tp.preferredUniversity === p.university ? "preferred" : ""}" style="display:block">
            <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start">
              <span><strong>${esc(p.university)}</strong>${tp.preferredUniversity === p.university ? ' <span class="badge">Hedefim</span>' : ""}<br>
                <span class="schedule-time">${p.year} son yerleşen: TYT ${fmt(p.tytNet, 1)}, AYT ${esc(p.scoreType)} ${fmt(p.aytNet, 1)} net</span></span>
              <span class="badge ${p.ok ? "ok" : "draft"}" style="white-space:nowrap">${p.ok ? "Girerdin" : "Eksik"}</span>
            </div>
            ${p.ok ? "" : `<div class="schedule-time" style="margin-top:4px">${p.mt ? fmt(p.mt, 1) + " TYT net" : ""}${p.mt && p.ma ? " ve " : ""}${p.ma ? fmt(p.ma, 1) + " AYT net" : ""} daha gerekli</div>`}
          </li>`).join("");
        pref = evald.find((p) => p.university === tp.preferredUniversity) || null;
      }

      let prefHtml = "";
      if (pref && nets) {
        const first = yksExams.length ? yksNets(yksExams[0]) : nets;
        const gainT = yksExams.length > 1 ? (nets.tyt - first.tyt) / (yksExams.length - 1) : null;
        const gainA = yksExams.length > 1 ? (nets.ayt - first.ayt) / (yksExams.length - 1) : null;
        const need = (m, g) => (m <= 0 ? 0 : g && g > 0 ? Math.ceil(m / g) : null);
        const nT = need(pref.mt, gainT), nA = need(pref.ma, gainA);
        let proj;
        if (pref.ok) proj = `Son denemendeki netlerinle geçen yıl ${esc(pref.university)} ${esc(pref.department)} bölümüne girebilirdin. Bu seviyeyi koru.`;
        else if (nT == null || nA == null) proj = "Netlerin son denemelerde artmadığı için bir tahmin yapamıyorum. Zayıf konularına odaklanmak farkı kapatmanın en hızlı yolu.";
        else proj = `Deneme başına ortalama TYT'de ${fmt(gainT, 1)}, AYT'de ${fmt(gainA, 1)} net artırıyorsun. Bu hızla yaklaşık ${Math.max(nT, nA)} deneme sonra geçen yılın seviyesine ulaşırsın.`;
        const pctT = Math.min(100, (nets.tyt / pref.tytNet) * 100), pctA = Math.min(100, (nets.ayt / pref.aytNet) * 100);
        prefHtml = `
          <h3>Hedefim: ${esc(pref.university)}</h3>
          <div class="reward-row"><span class="schedule-time">TYT: ${fmt(nets.tyt, 1)} / ${fmt(pref.tytNet, 1)} net</span><strong>%${Math.round(pctT)}</strong></div>
          <div class="meter" role="img" aria-label="TYT hedefin yüzde ${Math.round(pctT)}"><div style="width:${pctT}%"></div></div>
          <div class="reward-row" style="margin-top:10px"><span class="schedule-time">AYT ${esc(pref.scoreType)}: ${fmt(nets.ayt, 1)} / ${fmt(pref.aytNet, 1)} net</span><strong>%${Math.round(pctA)}</strong></div>
          <div class="meter" role="img" aria-label="AYT hedefin yüzde ${Math.round(pctA)}"><div style="width:${pctA}%"></div></div>
          <p style="margin:10px 0 4px">${proj}</p>
          <div class="grid-2" style="margin-top:8px">
            <div><div class="schedule-time" style="font-weight:700">TYT netin</div><div class="chart" id="tyt-chart"></div></div>
            <div><div class="schedule-time" style="font-weight:700">AYT netin</div><div class="chart" id="ayt-chart"></div></div>
          </div>`;
      }

      const unis = [...new Set(list.map((p) => p.university))];
      return `
        <section class="card">
          <h2>Üniversite hedefim</h2>
          ${!latest ? '<p class="lead">Henüz TYT-AYT denemen yok. İlk denemenden sonra burada karşılaştırma göreceksin.</p>' : ""}
          <div class="grid-2">
            <div class="form-group">
              <label for="dept-pick">İstediğin bölüm</label>
              <select id="dept-pick"><option value="">Seç</option>${depts.map((d) => `<option ${d === dept ? "selected" : ""}>${esc(d)}</option>`).join("")}</select>
            </div>
            <div class="form-group">
              <label for="uni-pick">Hedef üniversiten (isteğe bağlı)</label>
              <select id="uni-pick" ${dept ? "" : "disabled"}><option value="">Seç</option>${unis.map((u) => `<option ${tp && u === tp.preferredUniversity ? "selected" : ""}>${esc(u)}</option>`).join("")}</select>
            </div>
          </div>
          ${summary ? `<div class="alert info" style="margin:0 0 12px">${summary}</div>` : ""}
          ${rows ? `<h3 style="margin-top:0">Geçen yıl bu bölüm</h3><ul class="insight-list">${rows}</ul>` : ""}
          ${prefHtml}
          <details class="topics" style="margin-top:14px">
            <summary>Gerçek bir bölüm ekle (YÖK Atlas değerleriyle)</summary>
            <p class="schedule-time" style="margin:8px 0">YÖK Atlas'ta bölümün sayfasında "yerleşenlerin netleri" bölümüne bak; son yerleşen öğrencinin TYT ve AYT netlerini gir.</p>
            <form id="program-form">
              <div class="grid-2">
                <div class="form-group"><label for="cp-uni">Üniversite</label><input type="text" id="cp-uni" maxlength="120" required></div>
                <div class="form-group"><label for="cp-dept">Bölüm</label><input type="text" id="cp-dept" maxlength="120" value="${esc(dept || "")}" required></div>
              </div>
              <div class="school-years">
                <div><label for="cp-type" class="schedule-time" style="font-weight:700">Puan türü</label><select id="cp-type"><option>SAY</option><option>EA</option><option value="SOZ">SÖZ</option><option>DIL</option></select></div>
                <div><label for="cp-tyt" class="schedule-time" style="font-weight:700">TYT net</label><input type="number" id="cp-tyt" min="0" max="120" step="0.01" inputmode="decimal" required></div>
                <div><label for="cp-ayt" class="schedule-time" style="font-weight:700">AYT net</label><input type="number" id="cp-ayt" min="0" max="80" step="0.01" inputmode="decimal" required></div>
              </div>
              <div class="form-group" style="margin-top:8px"><label for="cp-year">Yıl</label><input type="number" id="cp-year" min="2015" max="2100" value="${new Date().getFullYear() - 1}"></div>
              <button type="submit" class="btn btn-primary">Bölümü ekle</button>
            </form>
            <div id="program-alert" class="alert hidden" role="status" style="margin-top:10px"></div>
          </details>
          <p class="schedule-time" style="margin-top:12px">Bu karşılaştırma yaklaşıktır: Gerçek yerleştirme net değil puan ve başarı sırasıyla yapılır; diploma notu (OBP) ve o yılın adayları sonucu değiştirir. Listede "örnek veri" yazan üniversiteler ve netleri gerçek değildir.</p>
        </section>`;
    }

    async function saveProgram(next) {
      const { res, data: d } = await sendJson("/api/student/target-program", "PUT", next);
      if (res.ok && d.ok) { tp = d.targetProgram; render(); return true; }
      const a = root.querySelector("#program-alert");
      if (a) { a.className = "alert error"; a.textContent = d.error || "Kaydedilemedi."; }
      return false;
    }

    function bindUniversity() {
      const dp = root.querySelector("#dept-pick");
      if (!dp) return;
      const current = () => ({ department: (tp && tp.department) || "", preferredUniversity: (tp && tp.preferredUniversity) || "", customPrograms: (tp && tp.customPrograms) || [] });
      dp.addEventListener("change", () => { if (dp.value) saveProgram(Object.assign(current(), { department: dp.value, preferredUniversity: "" })); });
      const up = root.querySelector("#uni-pick");
      if (up) up.addEventListener("change", () => saveProgram(Object.assign(current(), { preferredUniversity: up.value })));
      const pf = root.querySelector("#program-form");
      if (pf) pf.addEventListener("submit", (e) => {
        e.preventDefault();
        const num = (id) => Number(String(root.querySelector(id).value).replace(",", "."));
        const cp = { university: root.querySelector("#cp-uni").value.trim(), department: root.querySelector("#cp-dept").value.trim(), scoreType: root.querySelector("#cp-type").value, tytNet: num("#cp-tyt"), aytNet: num("#cp-ayt"), year: num("#cp-year") };
        const cur = current();
        saveProgram({ department: cp.department, preferredUniversity: cp.university, customPrograms: cur.customPrograms.concat(cp) });
      });

      // TYT ve AYT ayrı küçük grafikler (iki ölçek tek eksende karıştırılmaz)
      const C = window.StawaCharts;
      const prefProg = allPrograms().find((p) => tp && p.department === tp.department && p.university === tp.preferredUniversity);
      if (C && prefProg && yksExams.length) {
        const labels = yksExams.map(shortTitle);
        C.line(root.querySelector("#tyt-chart"), { labels, series: [{ name: "TYT netin", values: yksExams.map((e) => yksNets(e).tyt), style: "main" }], refs: [{ value: prefProg.tytNet, label: `${prefProg.year}: ${fmt(prefProg.tytNet, 1)}` }], unit: "net", digits: 1, title: "TYT netlerin ve hedef bölümün geçen yıl TYT neti", height: 180 });
        C.line(root.querySelector("#ayt-chart"), { labels, series: [{ name: "AYT netin", values: yksExams.map((e) => yksNets(e).ayt), style: "main" }], refs: [{ value: prefProg.aytNet, label: `${prefProg.year}: ${fmt(prefProg.aytNet, 1)}` }], unit: "net", digits: 1, title: "AYT netlerin ve hedef bölümün geçen yıl AYT neti", height: 180 });
      }
    }

    function rewardsSection() {
      const rw = computeRewards(md.reviewLog);
      return `
        <section class="card" id="rozetler">
          <h2>Rozetlerim</h2>
          ${bd && bd.summary ? (() => {
            const s = bd.summary, next = nextStudyBadge(s);
            return `
          <p class="lead">Toplam <strong>${s.count} rozetin</strong> var. Rozet sayın sınıf sıralamanı belirler.</p>
          <h3>Çalışma rozetleri</h3>
          <p class="schedule-time" style="margin:0 0 8px">Odak zamanında çalıştığın toplam süre arttıkça kazanılır, hiç silinmez. Şu ana kadar ${esc(hoursText(s.totalMinutes))} çalıştın${next ? `; "${esc(next.name)}" rozetine ${next.need - s.totalMinutes} dakika kaldı` : ""}.</p>
          ${serverBadgesHtml((s.badges || []).filter((b) => b.group === "study"))}
          <a class="btn btn-soft btn-go" style="margin:4px 0 8px" href="/ogrenci/odak">Odaklanmaya başla</a>`;
          })() : ""}
          <h3>Tekrar rozetleri</h3>
          <p class="schedule-time" style="margin:0 0 8px">Son 7 gündeki tekrar sayına göre kazanılır. Tekrar: haftalık tekrarda, Yanlışlarım'da ya da testte çözdüğün her tekrar sorusu.</p>
          ${badgesHtml(rw)}
          <div class="reward-row"><strong>Bu hafta ${rw.thisWeek} tekrar</strong><span class="schedule-time">${rw.next ? `"${esc(rw.next.name)}" rozetine ${rw.toNext} tekrar kaldı` : "En yüksek rozettesin"}</span></div>
          <div class="meter" role="img" aria-label="Bu hafta ${rw.thisWeek} tekrar"><div style="width:${Math.min(100, (rw.thisWeek / (rw.next ? rw.next.need : rw.thisWeek || 1)) * 100)}%"></div></div>
          <p class="schedule-time" style="margin:8px 0 0">${rw.streak > 1 ? `${rw.streak} gündür art arda tekrar yapıyorsun. ` : ""}${rw.prevWeek ? (rw.thisWeek > rw.prevWeek ? `Geçen haftaya göre ${rw.thisWeek - rw.prevWeek} tekrar daha fazla.` : rw.thisWeek < rw.prevWeek ? `Geçen hafta ${rw.prevWeek} tekrar yapmıştın.` : "Geçen haftayla aynı tempodasın.") : ""}</p>
          <h3>Son 4 hafta</h3>
          <div class="chart" id="reward-chart"></div>
          <a class="btn btn-soft btn-go" style="margin-top:12px" href="/ogrenci/tekrar">Tekrar yap</a>
        </section>
        ${bd && bd.leaderboard ? `
        <section class="card" id="siralama">
          <h2>Sınıf sıralaması</h2>
          <p class="lead">En çok rozeti olan en üstte. Rozet sayısı eşitse bu hafta daha çok çalışan öne geçer. Arkadaşların yalnızca adını ve rozet sayını görür.</p>
          ${leaderboardHtml(bd.leaderboard)}
        </section>` : ""}`;
    }

    function goalsSection() {
      return `
        <section class="card">
          <h2>Hedeflerim</h2>
          <div class="goal-grid">
            ${goals.length ? goals.map((g) => `
              <article class="goal-card ${g.done ? "done" : ""}">
                ${g.photo ? `<img src="/api/student/goal-photo?id=${encodeURIComponent(g.id)}" alt="${esc(g.title)} için eklediğin fotoğraf" loading="lazy">` : ""}
                <div class="goal-body">
                  <h3>${esc(g.title)}</h3>
                  ${g.note ? `<p class="schedule-time" style="margin:0">${esc(g.note)}</p>` : ""}
                  ${g.targetDate ? `<span class="badge">${esc(new Date(g.targetDate).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" }))}</span>` : ""}
                  <div class="goal-actions">
                    <button type="button" class="btn btn-outline btn-small" data-done="${esc(g.id)}">${g.done ? "Geri al" : "Tamamladım"}</button>
                    <button type="button" class="btn btn-outline btn-small" data-del="${esc(g.id)}">Sil</button>
                  </div>
                </div>
              </article>`).join("") : '<p class="lead">Henüz hedef eklemedin.</p>'}
          </div>
          <h3>Yeni hedef</h3>
          <div id="goal-alert" class="alert hidden" role="status"></div>
          <form id="goal-form">
            <div class="form-group"><label for="goal-title">Hedefin</label><input type="text" id="goal-title" maxlength="120" placeholder="Örn. Aralık denemesinde 70 net" required></div>
            <div class="form-group"><label for="goal-note">Nasıl ulaşacaksın? (isteğe bağlı)</label><input type="text" id="goal-note" maxlength="300" placeholder="Örn. Her gün 20 dakika kesir"></div>
            <div class="form-group"><label for="goal-date">Hedef tarihi (isteğe bağlı)</label><input type="date" id="goal-date"></div>
            <div class="form-group">
              <label for="goal-photo">Fotoğraf (isteğe bağlı)</label>
              <input type="file" id="goal-photo" accept="image/*">
              <p class="schedule-time" style="margin:6px 0 0">Hayalindeki okulun ya da seni motive eden bir şeyin fotoğrafını ekleyebilirsin. Kendi ya da başkalarının yüzünü içeren fotoğraf yükleme. Fotoğraf yalnızca senin hesabında görünür.</p>
              <img id="goal-preview" class="photo-preview hidden" alt="Seçtiğin fotoğrafın önizlemesi">
            </div>
            <button type="submit" class="btn btn-primary">Hedefi ekle</button>
          </form>
        </section>`;
    }

    function render() {
      const isLise = data.level === "lise";
      root.innerHTML = (isLise ? universitySection() : schoolSection()) + rewardsSection() + goalsSection();
      const C = window.StawaCharts;
      if (!isLise && C && target && target.pastNets && target.pastNets.length && exams.length) {
        const past = target.pastNets.slice().sort((a, b) => a.year - b.year);
        C.line(root.querySelector("#school-chart"), {
          labels: exams.map((e) => shortTitle(e)),
          series: [{ name: "Senin netin", values: exams.map((e) => examTotals(e).net), style: "main" }],
          refs: past.map((p) => ({ value: p.net, label: `${p.year}: ${fmt(p.net, 1)}` })),
          unit: "net", digits: 1, title: "Deneme netlerin ve hedef okulun geçmiş yıl netleri", height: 220
        });
      }
      if (C) {
        const rw = computeRewards(md.reviewLog);
        const weekLabels = ["3 hafta önce", "2 hafta önce", "Geçen hafta", "Bu hafta"];
        C.bar(root.querySelector("#reward-chart"), {
          items: rw.weekCounts.map((v, i) => ({ label: ["-3", "-2", "-1", "Bu"][i] + " hf", value: v, highlight: i === 3, tip: `<strong>${weekLabels[i]}</strong><br>${v} tekrar` })),
          unit: "tekrar", goal: rw.next ? { value: rw.next.need, label: rw.next.name } : null, title: "Son 4 haftanın tekrar sayısı", height: 150
        });
      }
      bind();
    }

    function bind() {
      bindUniversity();
      const pick = root.querySelector("#school-pick");
      const form = root.querySelector("#school-form");
      const alertEl = root.querySelector("#school-alert");
      if (pick) pick.addEventListener("change", async () => {
        if (pick.value === "custom") { form.classList.remove("hidden"); return; }
        form.classList.add("hidden");
        const c = catalog.find((x) => x.id === pick.value);
        if (!c) return;
        const { res, data: d } = await sendJson("/api/student/target-school", "PUT", { schoolName: c.schoolName, isExample: true, pastNets: c.pastNets });
        if (res.ok && d.ok) { target = d.targetSchool; render(); }
      });
      if (form && pick) form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const pastNets = [...form.querySelectorAll("[data-year]")].filter((i) => i.value !== "").map((i) => ({ year: Number(i.getAttribute("data-year")), net: Number(String(i.value).replace(",", ".")) }));
        const { res, data: d } = await sendJson("/api/student/target-school", "PUT", { schoolName: form.querySelector("#school-name").value.trim(), isExample: false, pastNets });
        if (res.ok && d.ok) { target = d.targetSchool; render(); }
        else { alertEl.className = "alert error"; alertEl.textContent = d.error || "Kaydedilemedi."; }
      });

      const photoInput = root.querySelector("#goal-photo");
      const preview = root.querySelector("#goal-preview");
      const goalAlert = root.querySelector("#goal-alert");
      photoInput.addEventListener("change", async () => {
        photoData = "";
        preview.classList.add("hidden");
        const file = photoInput.files && photoInput.files[0];
        if (!file) return;
        try {
          photoData = await compressImage(file, 1000);
          preview.src = photoData;
          preview.classList.remove("hidden");
        } catch (_e) {
          goalAlert.className = "alert error";
          goalAlert.textContent = "Bu dosya fotoğraf olarak açılamadı. JPG ya da PNG seç.";
        }
      });
      root.querySelector("#goal-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const btn = e.target.querySelector("button[type=submit]");
        btn.disabled = true; btn.textContent = "Ekleniyor…";
        const { res, data: d } = await sendJson("/api/student/goals", "POST", {
          title: root.querySelector("#goal-title").value.trim(),
          note: root.querySelector("#goal-note").value.trim(),
          targetDate: root.querySelector("#goal-date").value,
          photo: photoData
        });
        if (res.ok && d.ok) { goals = goals.concat(d.goal); photoData = ""; render(); }
        else { goalAlert.className = "alert error"; goalAlert.textContent = d.error || "Hedef eklenemedi."; btn.disabled = false; btn.textContent = "Hedefi ekle"; }
      });
      root.querySelectorAll("[data-done]").forEach((b) => b.addEventListener("click", async () => {
        const g = goals.find((x) => x.id === b.getAttribute("data-done"));
        await sendJson("/api/student/goals/done", "POST", { id: g.id, done: !g.done });
        g.done = !g.done; render();
      }));
      root.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => {
        if (!confirm("Bu hedef silinsin mi? Eklediğin fotoğraf da silinir.")) return;
        await sendJson("/api/student/goals/delete", "POST", { id: b.getAttribute("data-del") });
        goals = goals.filter((x) => x.id !== b.getAttribute("data-del")); render();
      }));
    }

    render();
    celebrateIfNew(computeRewards(md.reviewLog));
    if (location.hash === "#rozetler" || location.hash === "#siralama") { const r = document.getElementById(location.hash.slice(1)); if (r) r.scrollIntoView(); }
  }

  // ---------- Konu sunumu: öğrencinin eksik olduğu konu için slaytlar ----------
  const SLIDE_TYPES = ["intro", "concept", "example", "mistake", "practice", "summary"];
  const SLIDE_LABELS = { intro: "Giriş", concept: "Temel bilgi", example: "Örnek", mistake: "Sık yapılan hata", practice: "Alıştırma", summary: "Özet" };

  function cut(s, n) { s = String(s == null ? "" : s).trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; }

  // Yapay zekâdan gelen JSON'u doğrula ve güvenli bir biçime getir
  function normalizeDeck(raw, fallbackTitle) {
    let obj = raw;
    if (typeof raw === "string") {
      try { obj = JSON.parse(raw); } catch (_e) {
        const m = raw.match(/\{[\s\S]*\}/);
        try { obj = m ? JSON.parse(m[0]) : null; } catch (_e2) { obj = null; }
      }
    }
    // Model bazen nesneyi bir dizinin içinde döndürür: [ {title, slides} ]
    if (Array.isArray(obj)) obj = obj.find((x) => x && Array.isArray(x.slides)) || (obj.every((x) => x && x.title) ? { slides: obj } : null);
    if (obj && !Array.isArray(obj.slides) && obj.presentation && Array.isArray(obj.presentation.slides)) obj = obj.presentation;
    if (!obj || !Array.isArray(obj.slides)) return null;
    // Model bazen son slaytı nesne yerine düz parçalar olarak yazar:
    // "summary","title",":","Özet","bullets",":",[...]  → bunu nesneye çevir
    const fixed = [];
    for (let i = 0; i < obj.slides.length; i++) {
      const it = obj.slides[i];
      if (typeof it === "string" && SLIDE_TYPES.includes(it)) {
        const s = { type: it };
        let j = i + 1;
        while (j < obj.slides.length && !(typeof obj.slides[j] === "string" && SLIDE_TYPES.includes(obj.slides[j])) && (obj.slides[j] === null || typeof obj.slides[j] !== "object" || Array.isArray(obj.slides[j]))) {
          const key = obj.slides[j];
          if (typeof key === "string" && ["title", "bullets", "example"].includes(key)) {
            let v = j + 1;
            if (obj.slides[v] === ":") v++;
            if (v < obj.slides.length) { s[key] = obj.slides[v]; j = v; }
          }
          j++;
        }
        fixed.push(s);
        i = j - 1;
      } else fixed.push(it);
    }
    obj.slides = fixed;
    const slides = obj.slides.filter((s) => s && typeof s === "object").slice(0, 9).map((s) => {
      const out = {
        type: SLIDE_TYPES.includes(s.type) ? s.type : "concept",
        title: cut(s.title, 90),
        bullets: (Array.isArray(s.bullets) ? s.bullets : []).filter((b) => typeof b === "string" && b.trim()).slice(0, 6).map((b) => cut(b, 220)),
        example: cut(s.example, 700)
      };
      const q = s.question;
      if (q && typeof q === "object" && Array.isArray(q.options)) {
        const opts = q.options.filter((o) => typeof o === "string" && o.trim()).slice(0, 5).map((o) => cut(o, 120));
        const ans = cut(q.answer, 120);
        if (opts.length >= 2 && opts.includes(ans)) out.question = { text: cut(q.text, 300), options: opts, answer: ans, explain: cut(q.explain, 400) };
      }
      return out;
    }).filter((s) => s.title || s.bullets.length || s.example || s.question);
    if (slides.length < 2) return null;
    return { title: cut(obj.title || fallbackTitle, 100), slides };
  }

  // Yapay zekâ yoksa: öğrencinin bu konudaki yanlışlarından kayıtlı içerikle sunum
  function fallbackDeck(subject, topic, mistakes) {
    const t = topic.toLocaleLowerCase("tr-TR");
    const related = (mistakes || []).filter((m) => (m.topic || "").toLocaleLowerCase("tr-TR").includes(t) || t.includes((m.topic || "").toLocaleLowerCase("tr-TR")) && m.topic).slice(0, 3);
    const slides = [{ type: "intro", title: topic, bullets: [subject ? subject + " dersi" : "", related.length ? "Bu sunum senin bu konudaki yanlışlarından hazırlandı." : "Bu konu için kayıtlı yanlışın yok; temel adımlarla başlayalım."].filter(Boolean), example: "" }];
    related.forEach((m) => {
      slides.push({ type: "mistake", title: m.misconceptionLabel || "Sık yapılan hata", bullets: [m.misconception || "", "Doğru cevap: " + m.correctAnswer].filter(Boolean), example: m.explanation || "" });
    });
    const withSimilar = related.find((m) => m.similar && m.similar.question && (m.similar.options || []).includes(m.similar.correctAnswer));
    if (withSimilar) {
      slides.push({ type: "practice", title: "Şimdi sen dene", bullets: [], example: "", question: { text: withSimilar.similar.question, options: withSimilar.similar.options, answer: withSimilar.similar.correctAnswer, explain: withSimilar.similar.hint || "" } });
    }
    slides.push({ type: "summary", title: "Özet", bullets: related.length ? related.map((m) => m.similar && m.similar.hint ? m.similar.hint : m.explanation).filter(Boolean).slice(0, 3) : ["Konunun tanımını ders kitabından oku.", "Bir çözümlü örneği adım adım takip et.", "Yapay zekâ açıldığında bu sayfadan yeni sunum iste."], example: "" });
    return { title: topic, slides };
  }

  function slideHtml(s, i, n) {
    const q = s.question;
    return `
      <div class="slide slide-${s.type}" role="group" aria-roledescription="slayt" aria-label="${i + 1} / ${n}: ${esc(s.title)}">
        <span class="slide-kind">${esc(SLIDE_LABELS[s.type] || "")}</span>
        ${s.type === "intro" ? starSvg("slide-star") : ""}
        <h2>${esc(s.title)}</h2>
        ${s.bullets.length ? `<ul class="slide-bullets">${s.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>` : ""}
        ${s.example ? `<div class="slide-example">${esc(s.example)}</div>` : ""}
        ${q ? `
          <p class="slide-q">${esc(q.text)}</p>
          <div class="options-list slide-options">${q.options.map((o) => `<button type="button" class="option-btn" data-opt="${esc(o)}"><span>${esc(o)}</span></button>`).join("")}</div>
          <div class="slide-answer hidden" role="status"></div>` : ""}
      </div>`;
  }

  function mountDeck(container, deck, meta) {
    let i = 0;
    const n = deck.slides.length;
    function render() {
      container.innerHTML = `
        <div class="deck" tabindex="0" aria-label="${esc(deck.title)} sunumu. Sol ve sağ ok tuşlarıyla slaytlar arasında gez.">
          <div class="deck-head">
            <strong>${esc(deck.title)}</strong>
            <span class="${meta.source === "fallback" ? "badge draft" : "badge"}">${meta.source === "fallback" ? "Kayıtlı hazır içerik" : "Yapay zekâ · " + (meta.provider === "ollama" ? "bu bilgisayarda" : "GroqCloud")}</span>
          </div>
          ${meta.note ? `<p class="ai-note" style="margin:0 0 8px">${esc(meta.note)}</p>` : ""}
          <div class="slide-frame">${slideHtml(deck.slides[i], i, n)}</div>
          <div class="deck-progress" aria-hidden="true">${deck.slides.map((_, k) => `<span class="${k === i ? "on" : k < i ? "done" : ""}"></span>`).join("")}</div>
          <div class="deck-controls">
            <button type="button" class="btn btn-outline btn-small" data-nav="-1" ${i === 0 ? "disabled" : ""}>Önceki</button>
            <span class="deck-count">${i + 1} / ${n}</span>
            <button type="button" class="btn btn-primary btn-small btn-go" data-nav="1" ${i === n - 1 ? "disabled" : ""}>Sonraki</button>
          </div>
          <div class="deck-tools">
            <button type="button" class="btn btn-soft btn-small" data-tool="speak">Sesli dinle</button>
            <button type="button" class="btn btn-soft btn-small" data-tool="full">Tam ekran</button>
          </div>
        </div>`;
      const d = container.querySelector(".deck");
      d.querySelectorAll("[data-nav]").forEach((b) => b.addEventListener("click", () => go(Number(b.getAttribute("data-nav")))));
      d.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); });
      d.querySelector('[data-tool="full"]').addEventListener("click", () => {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else if (d.requestFullscreen) d.requestFullscreen().catch(() => {});
      });
      const sp = d.querySelector('[data-tool="speak"]');
      if (!("speechSynthesis" in window)) sp.remove();
      else sp.addEventListener("click", () => {
        speechSynthesis.cancel();
        const s = deck.slides[i];
        const text = [s.title].concat(s.bullets, s.example ? [s.example] : [], s.question ? [s.question.text] : []).join(". ");
        const u = new SpeechSynthesisUtterance(text); u.lang = "tr-TR"; u.rate = 0.95;
        speechSynthesis.speak(u);
      });
      d.querySelectorAll(".slide-options [data-opt]").forEach((b) => b.addEventListener("click", () => {
        const q = deck.slides[i].question;
        const ok = b.getAttribute("data-opt") === q.answer;
        d.querySelectorAll(".slide-options [data-opt]").forEach((x) => {
          x.disabled = true;
          if (x.getAttribute("data-opt") === q.answer) x.classList.add("is-correct");
        });
        if (!ok) b.classList.add("is-wrong");
        const a = d.querySelector(".slide-answer");
        a.className = "slide-answer feedback " + (ok ? "right" : "wrong");
        a.innerHTML = `<strong>${ok ? "Doğru!" : "Doğru cevap: " + esc(q.answer)}</strong><p>${esc(q.explain || "")}</p>`;
      }));
    }
    function go(step) {
      const next = Math.max(0, Math.min(n - 1, i + step));
      if (next === i) return;
      i = next;
      if ("speechSynthesis" in window) speechSynthesis.cancel();
      render();
      container.querySelector(".deck").focus();
    }
    render();
  }

  async function setupPresentation() {
    const root = document.getElementById("presentation-root");
    if (!root) return;
    renderStudentTabbar("yanlis");
    const params = new URLSearchParams(location.search);
    const [{ data: rc }, { data: md }, { data: pd }, { data: me }] = await Promise.all([
      api("/api/student/report-card"), api("/api/student/mistakes"), api("/api/student/presentations"), api("/api/me")
    ]);
    const exams = sortExams(rc.exams || []);
    const mistakes = md.mistakes || [];
    let saved = (pd.presentations || []).slice().reverse();
    const consent = me.consentPreferences && me.consentPreferences.aiFeedbackConsent;

    // Önerilen konular: son denemede en zayıf konular ve açık yanlışların konuları
    const sugg = [];
    const last = exams[exams.length - 1];
    if (last) topicStats(last).filter((t) => t.q >= 3).sort((a, b) => a.pct - b.pct).slice(0, 4).forEach((t) => sugg.push({ subject: t.subject.replace(/^(TYT|AYT) /, ""), topic: t.topic }));
    mistakes.filter((m) => m.status !== "learned").forEach((m) => { if (!sugg.some((s) => s.topic === m.topic)) sugg.push({ subject: m.subject, topic: m.topic }); });
    const subjects = [...new Set(SUBJECTS.concat(exams.flatMap((e) => (e.subjects || []).map((s) => s.name.replace(/^(TYT|AYT) /, "")))))];

    root.innerHTML = `
      <section class="card">
        <h2>Hangi konuda eksiğin var?</h2>
        <p class="lead">Konuyu yaz ya da önerilenlerden seç; sana o konuya özel kısa bir ders sunumu hazırlayalım.</p>
        ${sugg.length ? `<div class="filter-row" aria-label="Önerilen konular">${sugg.slice(0, 6).map((s) => `<button type="button" class="chip" data-sugg-subject="${esc(s.subject)}" data-sugg-topic="${esc(s.topic)}">${esc(s.topic)}</button>`).join("")}</div>` : ""}
        <form id="pres-form">
          <div class="grid-2">
            <div class="form-group"><label for="pres-subject">Ders</label><select id="pres-subject">${subjects.map((s) => `<option>${esc(s)}</option>`).join("")}</select></div>
            <div class="form-group"><label for="pres-topic">Konu</label><input type="text" id="pres-topic" maxlength="100" placeholder="Örn. Kesirlerde toplama" required></div>
          </div>
          <div class="form-group">
            <label for="pres-note">Neyi anlamadın? (isteğe bağlı)</label>
            <textarea id="pres-note" rows="2" maxlength="300" placeholder="Örn. Paydalar farklı olunca ne yapacağımı bilmiyorum"></textarea>
            <p class="schedule-time" style="margin:6px 0 0">Buraya adını, okulunu ya da kişisel bir bilgi yazma; bu not yapay zekâya gönderilir.</p>
          </div>
          ${consent ? "" : '<div class="alert warn">Yapay zekâ iznin kapalı; sana yanlışlarından hazırlanmış kayıtlı bir sunum gösterilecek. <a class="text-link" href="/profil">İzni aç</a></div>'}
          <button type="submit" class="btn btn-primary btn-go" id="pres-submit">Sunumu hazırla</button>
        </form>
      </section>
      <section id="deck-area"></section>
      <section class="card" id="saved-area"></section>
    `;

    const form = root.querySelector("#pres-form");
    const subjSel = root.querySelector("#pres-subject");
    const topicIn = root.querySelector("#pres-topic");
    if (params.get("ders") && subjects.includes(params.get("ders"))) subjSel.value = params.get("ders");
    if (params.get("konu")) topicIn.value = params.get("konu");
    root.querySelectorAll("[data-sugg-topic]").forEach((b) => b.addEventListener("click", () => {
      const s = b.getAttribute("data-sugg-subject");
      if (![...subjSel.options].some((o) => o.value === s)) subjSel.insertAdjacentHTML("beforeend", `<option>${esc(s)}</option>`);
      subjSel.value = s; topicIn.value = b.getAttribute("data-sugg-topic"); topicIn.focus();
    }));

    function renderSaved() {
      const area = root.querySelector("#saved-area");
      area.innerHTML = `<h2>Sunumlarım</h2>${saved.length ? saved.map((p) => `
        <div class="result-row">
          <span><strong>${esc(p.topic)}</strong><br><span class="schedule-time">${esc(p.subject || "")}, ${relDay(p.createdAt).toLocaleLowerCase("tr-TR")}${p.source === "fallback" ? ", kayıtlı içerik" : ""}</span></span>
          <span style="display:flex;gap:6px"><button type="button" class="btn btn-soft btn-small" data-open="${esc(p.id)}">Aç</button><button type="button" class="btn btn-outline btn-small" data-delp="${esc(p.id)}">Sil</button></span>
        </div>`).join("") : '<p class="lead" style="margin:0">Henüz sunum hazırlamadın.</p>'}`;
      area.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => {
        const p = saved.find((x) => x.id === b.getAttribute("data-open"));
        const deck = normalizeDeck(p.deck, p.topic);
        if (deck) { mountDeck(root.querySelector("#deck-area"), deck, { source: p.source }); root.querySelector("#deck-area").scrollIntoView({ behavior: "smooth" }); }
      }));
      area.querySelectorAll("[data-delp]").forEach((b) => b.addEventListener("click", async () => {
        if (!confirm("Bu sunum silinsin mi?")) return;
        await sendJson("/api/student/presentations/delete", "POST", { id: b.getAttribute("data-delp") });
        saved = saved.filter((x) => x.id !== b.getAttribute("data-delp")); renderSaved();
      }));
    }
    renderSaved();

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const subject = subjSel.value, topic = topicIn.value.trim(), note = root.querySelector("#pres-note").value.trim();
      if (!topic) return;
      const btn = root.querySelector("#pres-submit");
      const area = root.querySelector("#deck-area");
      btn.disabled = true; btn.textContent = "Sunum hazırlanıyor…";
      area.innerHTML = '<div class="card"><p class="lead" style="margin:0" role="status">Sunumun hazırlanıyor. Bu 10-20 saniye sürebilir.</p></div>';
      let deck = null, source = "ai", provider = "groq", noteText = "";
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 70000);
        const res = await fetch("/api/ai/presentation", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subject, topic, note }), signal: controller.signal });
        clearTimeout(timer);
        let d = {}; try { d = await res.json(); } catch (_e) { d = {}; }
        if (res.ok && d.ok && d.explanation) { deck = normalizeDeck(d.explanation, topic); provider = d.source; }
        if (!deck) noteText = window.StawaAI ? window.StawaAI.reasonMessage(d.reason || (res.ok ? "unavailable" : d.source), d.retryAfter) : "Yapay zekâ şu an kullanılamıyor.";
      } catch (err) {
        noteText = err && err.name === "AbortError" ? "Yapay zekâ zamanında cevap vermedi." : "Bağlantı kurulamadı.";
      }
      if (!deck) { deck = fallbackDeck(subject, topic, mistakes); source = "fallback"; noteText = noteText.replace("Kayıtlı hazır açıklamayı görüyorsun", "Senin yanlışlarından hazırlanan kayıtlı sunumu görüyorsun"); }
      mountDeck(area, deck, { source, provider, note: noteText });
      area.scrollIntoView({ behavior: "smooth", block: "start" });
      btn.disabled = false; btn.textContent = "Sunumu hazırla";
      const { res: sr, data: sd } = await sendJson("/api/student/presentations", "POST", { subject, topic, source, deck });
      if (sr.ok && sd.ok) { saved.unshift({ id: sd.id, subject, topic, source, deck, createdAt: new Date().toISOString() }); renderSaved(); }
    });
  }

  // ---------- Öğretmen paneli ----------
  async function setupTeacherPanel() {
    const root = document.getElementById("teacher-root");
    if (!root) return;

    let data = null;
    const nameOf = {};
    const freshCodes = {}; // bu oturumda üretilen kodlar: öğrenci -> kod

    async function load() {
      const r = await api("/api/teacher/dashboard");
      if (!r.res.ok || !r.data.ok) {
        root.innerHTML = `<div class="alert error">${esc(r.data.error || "Öğretmen paneli yüklenemedi.")}</div>`;
        return false;
      }
      data = r.data;
      (data.students || []).forEach((s) => { nameOf[s.student.id] = s.student.firstName + " " + s.student.lastName; });
      return true;
    }

    function latestTwo(exams) {
      const sorted = sortExams(exams);
      return { last: sorted[sorted.length - 1] || null, prev: sorted.length > 1 ? sorted[sorted.length - 2] : null };
    }

    function render() {
      const t = data.teacher;
      const students = data.students || [];

      // Özet sayılar
      const nets = [];
      let openTotal = 0, focusWeek = 0;
      students.forEach((s) => {
        const { last } = latestTwo(s.exams);
        if (last) nets.push(examTotals(last).net);
        openTotal += (s.mistakes || []).filter((m) => m.status !== "learned").length;
        focusWeek += (s.focusSessions || []).filter((f) => inLastWeek(f.date)).reduce((a, f) => a + Number(f.minutes || 0), 0);
      });
      const avgNet = nets.length ? nets.reduce((a, b) => a + b, 0) / nets.length : null;

      // Sınıfın en sık hataları: aynı yanılgı etiketi farklı öğrencilerde kaç kez görülmüş
      const groups = {};
      students.forEach((s) => {
        (s.mistakes || []).forEach((m) => {
          const label = m.misconceptionLabel || m.misconception;
          if (!label) return;
          const key = m.subject + "|" + m.topic + "|" + label;
          if (!groups[key]) groups[key] = { label, subject: m.subject, topic: m.topic, students: new Set(), open: 0, total: 0, sample: m };
          const g = groups[key];
          g.students.add(s.student.id);
          g.total += 1;
          if (m.status !== "learned") g.open += 1;
        });
      });
      const common = Object.values(groups).sort((a, b) => b.students.size - a.students.size || b.open - a.open).slice(0, 5);

      // Zayıf konular: son sınavlarda sınıfın konu başarısı
      const topicAgg = {};
      students.forEach((s) => {
        const { last } = latestTwo(s.exams);
        if (!last) return;
        topicStats(last).forEach((tp) => {
          const key = tp.subject + "|" + tp.topic;
          if (!topicAgg[key]) topicAgg[key] = { subject: tp.subject, topic: tp.topic, c: 0, q: 0, n: 0 };
          topicAgg[key].c += tp.c; topicAgg[key].q += tp.q; topicAgg[key].n += 1;
        });
      });
      const weakTopics = Object.values(topicAgg).filter((x) => x.q >= 3)
        .map((x) => Object.assign(x, { pct: Math.round((x.c / x.q) * 100) }))
        .sort((a, b) => a.pct - b.pct).slice(0, 5);

      const studentRows = students.map((s) => {
        const st = s.student;
        const { last, prev } = latestTwo(s.exams);
        const net = last ? examTotals(last).net : null;
        const delta = last && prev ? net - examTotals(prev).net : null;
        const open = (s.mistakes || []).filter((m) => m.status !== "learned").length;
        const focus = (s.focusSessions || []).filter((f) => inLastWeek(f.date)).reduce((a, f) => a + Number(f.minutes || 0), 0);
        const pending = (data.codes || []).filter((c) => c.studentId === st.id && !c.used).slice(-1)[0];
        const code = freshCodes[st.id] || (pending && pending.code);
        return `
          <div class="teacher-student">
            <div class="ts-head">
              <div>
                <strong>${esc(st.firstName)} ${esc(st.lastName)}</strong>
                <div class="schedule-time">${esc(String(st.gradeLevel || "").toLocaleLowerCase("tr-TR"))}, numara ${esc(st.studentNumber)}</div>
              </div>
              ${s.parentLinked ? '<span class="badge ok">Veli bağlı</span>' : '<span class="badge draft">Veli bağlı değil</span>'}
            </div>
            <dl class="ts-stats">
              <div><dt>Son net</dt><dd>${net == null ? "-" : fmt(net, 1)}${delta != null ? ` <span class="${delta >= 0 ? "delta-up" : "delta-down"}">${delta >= 0 ? "+" : ""}${fmt(delta, 1)}</span>` : ""}</dd></div>
              <div><dt>Açık yanlış</dt><dd>${open}</dd></div>
              <div><dt>Bu hafta odak</dt><dd>${focus} dk</dd></div>
            </dl>
            <div class="ts-actions">
              ${code
                ? `<span class="code-pill" aria-label="Veli eşleştirme kodu">${esc(code)}</span>
                   <button type="button" class="btn btn-outline btn-small" data-copy="${esc(code)}">Kopyala</button>`
                : `<button type="button" class="btn btn-soft btn-small" data-code-for="${esc(st.id)}">Veli kodu üret</button>`}
            </div>
          </div>
        `;
      }).join("");

      const codesHtml = (data.codes || []).slice().reverse().map((c) => `
        <div class="result-row">
          <span><span class="code-pill">${esc(c.code)}</span> <span class="schedule-time">${esc(nameOf[c.studentId] || "")}</span></span>
          <span class="badge ${c.used ? "ok" : ""}">${c.used ? "Kullanıldı" : "Veliye verilmeyi bekliyor"}</span>
        </div>`).join("");

      root.innerHTML = `
        <div class="greeting">
          <div>
            <h1>Merhaba, ${esc(t.firstName)} Öğretmen</h1>
            <p>${esc(t.school || "")}${t.branch ? ", " + esc(t.branch) : ""}. Sınıfınızda ${students.length} öğrenci var.</p>
          </div>
        </div>

        <div class="score-hero">
          <div class="stat"><div class="stat-value">${avgNet == null ? "-" : fmt(avgNet, 1)}</div><div class="stat-label">Son denemede sınıf net ortalaması</div></div>
          <div class="stat"><div class="stat-value">${openTotal}</div><div class="stat-label">Tekrar bekleyen yanlış</div></div>
          <div class="stat"><div class="stat-value">${focusWeek} dk</div><div class="stat-label">Bu hafta toplam odak</div></div>
        </div>

        <section class="card" id="teacher-alerts">
          <h2>Odak bildirimleri</h2>
          <p class="lead">Bir öğrenci aynı odak oturumunda uygulamadan 3 kez çıkınca burada görünür.</p>
          ${(data.alerts || []).length ? `<ul class="insight-list">${data.alerts.map((a) => `
            <li class="${a.read ? "" : "weak"}">
              <span><strong>${esc(a.studentName)}</strong>${a.read ? "" : ' <span class="badge draft">Yeni</span>'}<br>
              <span class="schedule-time">${esc(a.subject || "Odak")} oturumunda ${Number(a.leftCount)} kez çıktı, ${esc(new Date(a.createdAt).toLocaleString("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }))}</span></span>
            </li>`).join("")}</ul>` : '<p class="lead" style="margin:0">Henüz bildirim yok.</p>'}
        </section>

        <section class="card">
          <h2>Rozet sıralaması</h2>
          <p class="lead">Öğrenciler çalışma süresi ve haftalık tekrarla rozet kazanır. Öğrenciler de bu sıralamayı görür (yalnızca ad ve rozet sayısı).</p>
          ${leaderboardHtml(data.leaderboard)}
        </section>

        <section class="card">
          <h2>Sınıfın en sık hataları</h2>
          <p class="lead">Aynı kavram yanılgısını yapan öğrenciler. Derste önce en üsttekini ele almak en çok öğrenciye yardım eder.</p>
          ${common.length ? `<ul class="insight-list">${common.map((g) => `
            <li class="${g.students.size > 1 ? "weak" : ""}" style="display:block">
              <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start">
                <span><strong>${esc(g.label)}</strong><br><span class="schedule-time">${esc(g.subject)}, ${esc(g.topic)}</span></span>
                <span class="pct" style="white-space:nowrap">${g.students.size} öğrenci</span>
              </div>
              <div class="schedule-time" style="margin-top:4px">${[...g.students].map((id) => esc(nameOf[id] || "")).join(", ")}. ${g.open ? g.open + " yanlış hâlâ tekrar bekliyor." : "Hepsi tekrar sorusuyla öğrenildi."}</div>
              ${g.sample && g.sample.similar && g.sample.similar.question ? `
                <details class="topics"><summary>Derste kullanmak için benzer soru</summary>
                  <p style="margin:8px 0 4px"><strong>${esc(g.sample.similar.question)}</strong></p>
                  <p class="schedule-time" style="margin:0">Doğru cevap: ${esc(g.sample.similar.correctAnswer)}. İpucu: ${esc(g.sample.similar.hint || "")}</p>
                </details>` : ""}
            </li>`).join("")}</ul>` : '<p class="lead" style="margin:0">Henüz kayıtlı yanlış yok.</p>'}
        </section>

        <section class="card">
          <h2>Zayıf konular</h2>
          <p class="lead">Son deneme sınavında sınıfın konu konu doğru oranı.</p>
          ${weakTopics.length ? `<ul class="insight-list">${weakTopics.map((w) => `
            <li class="${w.pct < 60 ? "weak" : ""}"><span><strong>${esc(w.topic)}</strong><br><span class="schedule-time">${esc(w.subject)}, ${w.n} öğrenci, ${w.c}/${w.q} doğru</span></span><span class="pct">%${w.pct}</span></li>`).join("")}</ul>` : '<p class="lead" style="margin:0">Henüz sınav sonucu yok.</p>'}
        </section>

        <section class="card">
          <h2>Öğrencilerim</h2>
          <p class="lead">Velisi bağlı olmayan öğrenci için tek kullanımlık kod üretip veliye verin. Veli bu kodla yalnızca kendi çocuğunu görebilir.</p>
          <div id="teacher-alert" class="alert hidden" role="status"></div>
          <div class="teacher-students">${studentRows || '<p class="lead">Sınıfınızda öğrenci yok.</p>'}</div>
        </section>

        <section class="card">
          <h2>Eşleştirme kodları</h2>
          ${codesHtml || '<p class="lead" style="margin:0">Henüz kod üretilmedi.</p>'}
        </section>
      `;

      root.querySelectorAll("[data-code-for]").forEach((b) => b.addEventListener("click", async () => {
        const sid = b.getAttribute("data-code-for");
        b.disabled = true; b.textContent = "Kod üretiliyor…";
        const { res, data: d } = await sendJson("/api/teacher/pairing-code", "POST", { studentId: sid });
        const alertEl = root.querySelector("#teacher-alert");
        if (res.ok && d.ok) {
          freshCodes[sid] = d.code;
          await load();
          render();
          const a2 = root.querySelector("#teacher-alert");
          a2.className = "alert success";
          a2.textContent = `${nameOf[sid]} için kod: ${d.code}. Bu kodu veliye verin; veli kayıt olurken ya da panelinden girer. Kod bir kez kullanılabilir.`;
        } else {
          alertEl.className = "alert error";
          alertEl.textContent = d.error || "Kod üretilemedi.";
          b.disabled = false; b.textContent = "Veli kodu üret";
        }
      }));
      root.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(b.getAttribute("data-copy")); b.textContent = "Kopyalandı"; }
        catch (_e) { b.textContent = "Kopyalanamadı"; }
      }));
    }

    // Görülen bildirimler okundu sayılır (ekranda "Yeni" etiketi bu ziyaret boyunca kalır)
    function markRead() {
      if ((data.alerts || []).some((a) => !a.read)) sendJson("/api/teacher/alerts/read", "POST", {});
    }

    if (await load()) { render(); markRead(); }
    // Panel açıkken yeni odak bildirimi gelince listeyi yenile
    window.addEventListener("stawa:teacher-alert", async () => { if (await load()) { render(); markRead(); } });
  }

  // Dışarıya açılanlar
  window.StawaFeatures = { renderStudentTabbar };

  document.addEventListener("DOMContentLoaded", () => {
    setupHub();
    setupReportCard();
    setupMistakes();
    setupWeeklyReview();
    setupAssistant();
    setupFocus();
    setupWeeklyReport();
    setupTeacherPanel();
    setupGoals();
    setupPresentation();
    if (document.body.getAttribute("data-tabbar")) renderStudentTabbar(document.body.getAttribute("data-tabbar"));
  });
})();
