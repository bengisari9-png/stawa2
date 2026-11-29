/*
 * Stawa çevrimiçi demo katmanı (GitHub Pages).
 * Bilgisayar sürümündeki PowerShell sunucusunun yaptığı işi tarayıcının içinde yapar:
 * API çağrılarını yakalar, verileri bu tarayıcının localStorage alanında tutar,
 * sayfa erişimini (öğrenci / veli / KVKK onayı) kontrol eder.
 * Yalnızca tools/build-static.ps1 ile üretilen sürümde yüklenir.
 */
(function () {
  "use strict";

  const DB_KEY = "stawa_demo_db_v1";
  const SESSION_KEY = "stawa_demo_session";
  const meta = (name) => (document.querySelector(`meta[name="${name}"]`) || {}).content || "";
  const ROOT = meta("stawa-root") || "./";
  const PAGE_ROLE = meta("stawa-role"); // "", "auth", "student", "parent"

  window.STAWA_STATIC = true;

  // ---------- Yol çözümü: "/ogrenci/karne?x=1" -> "../ogrenci/karne/?x=1" ----------
  function resolvePath(path) {
    if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) return path;
    const m = path.match(/^([^?#]*)([?#].*)?$/);
    let p = m[1].replace(/^\/+/, "");
    const rest = m[2] || "";
    if (p === "") return ROOT + rest;
    const last = p.split("/").pop();
    if (!last.includes(".") && !p.endsWith("/")) p += "/";
    return ROOT + p + rest;
  }

  window.stawaGo = function (path) { window.location.href = resolvePath(path); };

  // Sayfaya sonradan eklenen bağlantıları da düzelt
  function fixLinks(root) {
    (root.querySelectorAll ? root.querySelectorAll('a[href^="/"]') : []).forEach((a) => {
      a.setAttribute("href", resolvePath(a.getAttribute("href")));
    });
    if (root.matches && root.matches('a[href^="/"]')) root.setAttribute("href", resolvePath(root.getAttribute("href")));
  }
  new MutationObserver((muts) => {
    muts.forEach((mu) => {
      if (mu.type === "attributes") fixLinks(mu.target);
      mu.addedNodes.forEach((n) => { if (n.nodeType === 1) fixLinks(n); });
    });
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["href"] });

  // ---------- Yardımcılar ----------
  const nowIso = () => new Date().toISOString();
  const uid = (prefix, n) => prefix + Math.random().toString(16).slice(2, 2 + (n || 10)).padEnd(n || 10, "0");

  async function sha256Hex(text) {
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    // crypto.subtle olmayan ortamlar için basit yedek (yalnızca demo verisi)
    let h = 0;
    for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
    return "x" + (h >>> 0).toString(16);
  }

  function relDate(daysAgo, hour) {
    const d = new Date();
    d.setHours(hour || 17, 0, 0, 0);
    d.setDate(d.getDate() - Number(daysAgo || 0));
    return d.toISOString();
  }

  function withDates(items) {
    return (items || []).map((it) => {
      const o = JSON.parse(JSON.stringify(it));
      if ("daysAgo" in o) o.date = relDate(o.daysAgo, 17);
      if ("learnedDaysAgo" in o) o.learnedAt = relDate(o.learnedDaysAgo, 18);
      return o;
    });
  }

  // ---------- Veritabanı ----------
  let db = null;

  function save() {
    try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch (_e) { /* gizli pencere: yalnızca bellekte */ }
  }

  async function createDb() {
    const seed = await (await fetch(ROOT + "data/seed.json", { cache: "no-store" })).json();
    const users = [], acks = [], consents = [];
    const t = nowIso();
    for (const su of seed.seedUsers || []) {
      const salt = Math.random().toString(16).slice(2, 18);
      const u = {
        id: su.id, role: su.role, firstName: su.firstName, lastName: su.lastName,
        passwordSalt: salt, passwordHash: await sha256Hex(salt + ":" + su.plainPassword),
        isDemo: !!su.isDemo, createdAt: t
      };
      if (su.role === "student") Object.assign(u, { school: su.school, studentNumber: su.studentNumber, gradeLevel: su.gradeLevel });
      else u.email = su.email;
      users.push(u);
      if (su.hasInitialKvkk) {
        acks.push({ id: "ack_" + su.id, userId: su.id, role: su.role, noticeVersion: seed.kvkkNotices[su.role === "parent" ? "parent" : "student"].version, presentedAt: t, acknowledged: true, acknowledgedAt: t });
      }
      consents.push({ userId: su.id, aiFeedbackConsent: !!su.aiFeedbackConsent, learningAnalyticsConsent: !!su.learningAnalyticsConsent, updatedAt: t });
    }
    return {
      kvkkNotices: seed.kvkkNotices,
      consentDefinitions: seed.consentDefinitions || [],
      users, sessions: [],
      parentLinks: seed.parentLinks || [],
      pairingCodes: seed.pairingCodes || [],
      kvkkAcknowledgements: acks,
      consentPreferences: consents,
      schedules: seed.schedules || [],
      notifications: seed.notifications || [],
      quizResults: seed.quizResults || [],
      exams: seed.exams || [],
      mistakes: withDates(seed.mistakes),
      focusSettings: seed.focusSettings || [],
      focusSessions: withDates(seed.focusSessions),
      appPolicies: seed.appPolicies || [],
      reviewLog: withDates(seed.reviewLog)
    };
  }

  const ready = (async () => {
    try { db = JSON.parse(localStorage.getItem(DB_KEY) || "null"); } catch (_e) { db = null; }
    if (!db || !db.users) { db = await createDb(); save(); }
  })();

  window.stawaResetDemo = async function () {
    try { localStorage.removeItem(DB_KEY); localStorage.removeItem(SESSION_KEY); } catch (_e) { /* yok say */ }
    window.stawaGo("/");
  };

  // ---------- Oturum ----------
  function currentUser() {
    let sid = null;
    try { sid = localStorage.getItem(SESSION_KEY); } catch (_e) { sid = null; }
    const s = db.sessions.find((x) => x.id === sid);
    return s ? db.users.find((u) => u.id === s.userId) || null : null;
  }
  function startSession(userId) {
    const id = uid("s", 24);
    db.sessions.push({ id, userId, createdAt: nowIso() });
    try { localStorage.setItem(SESSION_KEY, id); } catch (_e) { /* yok say */ }
    save();
  }
  function endSession() {
    let sid = null;
    try { sid = localStorage.getItem(SESSION_KEY); localStorage.removeItem(SESSION_KEY); } catch (_e) { sid = null; }
    db.sessions = db.sessions.filter((s) => s.id !== sid);
    save();
  }
  const hasAck = (userId) => db.kvkkAcknowledgements.some((a) => a.userId === userId && a.acknowledged);
  const consentOf = (userId) => db.consentPreferences.find((c) => c.userId === userId) || { userId, aiFeedbackConsent: false, learningAnalyticsConsent: false, updatedAt: null };
  function sanitize(u) {
    const o = { id: u.id, role: u.role, firstName: u.firstName, lastName: u.lastName, isDemo: !!u.isDemo };
    if (u.role === "student") Object.assign(o, { school: u.school, studentNumber: u.studentNumber, gradeLevel: u.gradeLevel });
    else o.email = u.email;
    return o;
  }
  const linked = (parentId, studentId) => db.parentLinks.some((l) => l.parentId === parentId && l.studentId === studentId);
  const panelOf = (u) => (u.role === "parent" ? "/veli" : "/ogrenci");

  // ---------- API ----------
  class HttpError { constructor(status, payload) { this.status = status; this.payload = payload; } }
  const fail = (status, error, extra) => { throw new HttpError(status, Object.assign({ ok: false, error }, extra || {})); };

  function requireRole(role) {
    const u = currentUser();
    if (!u) fail(401, "Oturum gerekli.");
    if (role && u.role !== role) fail(403, "Yetkisiz erişim.");
    if (role && !hasAck(u.id)) fail(403, "KVKK onayı gerekli.");
    return u;
  }

  async function handle(method, path, query, body) {
    await ready;
    const key = method + " " + path;

    switch (key) {
      case "GET /api/health": return { ok: true };

      // Çevrimiçi demoda hatırlatıcı yok: boş liste
      case "GET /api/reminders": { const u = requireRole(); return { ok: true, role: u.role, items: [] }; }
      case "POST /api/student/study-start": requireRole("student"); return { ok: true };

      case "GET /api/kvkk/notices":
        return { ok: true, presentedAt: nowIso(), kvkkNotices: db.kvkkNotices, consentDefinitions: db.consentDefinitions };

      case "PUT /api/kvkk/notice": {
        const role = body.role === "parent" ? "parent" : "student";
        const notice = db.kvkkNotices[role];
        (notice.sections || []).forEach((sec) => {
          if (body.sections && sec.key in body.sections) {
            sec.value = String(body.sections[sec.key]);
            sec.isIncomplete = /\[TAMAMLANACAK/.test(sec.value);
          }
        });
        notice.updatedAt = nowIso();
        save();
        return { ok: true, notice };
      }

      case "POST /api/auth/student/demo":
      case "POST /api/auth/parent/demo": {
        const u = db.users.find((x) => x.id === (key.includes("student") ? "stu_elif" : "par_ayse"));
        if (!u) fail(404, "Demo hesabı bulunamadı.");
        startSession(u.id);
        return { ok: true, redirectTo: hasAck(u.id) ? panelOf(u) : "/kvkk-onay" };
      }

      case "POST /api/auth/student/login": {
        const school = String(body.school || "").trim().toLocaleLowerCase("tr-TR");
        const no = String(body.studentNumber || "").trim();
        const u = db.users.find((x) => x.role === "student" && x.school.toLocaleLowerCase("tr-TR") === school && x.studentNumber === no);
        if (!u || (await sha256Hex(u.passwordSalt + ":" + String(body.password || ""))) !== u.passwordHash) fail(401, "Okul, öğrenci numarası veya parola hatalı.");
        startSession(u.id);
        return { ok: true, redirectTo: hasAck(u.id) ? "/ogrenci" : "/kvkk-onay" };
      }

      case "POST /api/auth/parent/login": {
        const email = String(body.email || "").trim().toLowerCase();
        const u = db.users.find((x) => x.role === "parent" && x.email.toLowerCase() === email);
        if (!u || (await sha256Hex(u.passwordSalt + ":" + String(body.password || ""))) !== u.passwordHash) fail(401, "E-posta veya parola hatalı.");
        startSession(u.id);
        return { ok: true, redirectTo: hasAck(u.id) ? "/veli" : "/kvkk-onay" };
      }

      case "POST /api/auth/student/register":
      case "POST /api/auth/parent/register": {
        const isStudent = key.includes("student");
        if (!body.kvkkAccepted) fail(400, "KVKK Aydınlatma Metni onayı zorunludur.");
        const f = (k) => String(body[k] || "").trim();
        if (!f("firstName") || !f("lastName") || String(body.password || "").length < 4) fail(400, "Tüm zorunlu alanları doldurun (parola en az 4 karakter).");
        let matchedCode = null;
        if (isStudent) {
          if (!f("school") || !f("studentNumber") || !f("gradeLevel")) fail(400, "Tüm alanları eksiksiz doldurun (parola en az 4 karakter).");
          if (db.users.some((x) => x.role === "student" && x.school.toLocaleLowerCase("tr-TR") === f("school").toLocaleLowerCase("tr-TR") && x.studentNumber === f("studentNumber"))) fail(409, "Bu okul ve öğrenci numarası ile kayıtlı bir hesap zaten var.");
        } else {
          if (!f("email")) fail(400, "Tüm zorunlu alanları doldurun (parola en az 4 karakter).");
          if (db.users.some((x) => x.role === "parent" && x.email.toLowerCase() === f("email").toLowerCase())) fail(409, "Bu e-posta ile kayıtlı bir veli hesabı zaten var.");
          const code = f("pairingCode").toUpperCase();
          if (code) {
            matchedCode = db.pairingCodes.find((c) => c.code.toUpperCase() === code);
            if (!matchedCode || matchedCode.used) fail(400, "Eşleştirme kodu geçersiz veya daha önce kullanılmış.");
          }
        }
        const t = nowIso();
        const salt = Math.random().toString(16).slice(2, 18);
        const id = (isStudent ? "stu_" : "par_") + uid("", 10);
        const u = { id, role: isStudent ? "student" : "parent", firstName: f("firstName"), lastName: f("lastName"), passwordSalt: salt, passwordHash: await sha256Hex(salt + ":" + String(body.password)), isDemo: false, createdAt: t };
        if (isStudent) Object.assign(u, { school: f("school"), studentNumber: f("studentNumber"), gradeLevel: f("gradeLevel") });
        else u.email = f("email").toLowerCase();
        db.users.push(u);
        db.kvkkAcknowledgements.push({ id: uid("ack_"), userId: id, role: u.role, noticeVersion: db.kvkkNotices[u.role].version, presentedAt: body.kvkkPresentedAt || t, acknowledged: true, acknowledgedAt: t });
        db.consentPreferences.push({ userId: id, aiFeedbackConsent: !!body.aiFeedbackConsent, learningAnalyticsConsent: !!body.learningAnalyticsConsent, updatedAt: t });
        if (isStudent) {
          db.schedules.push({ id: uid("sch_", 8), studentId: id, type: "study", subject: "Kesirler", title: "Kesirler Çalışma Oturumu (3 Ana Soru)", dayLabel: "Bugün", timeRange: "18:00 - 18:30", status: "Başlamaya Hazır" });
        }
        if (matchedCode) {
          Object.assign(matchedCode, { used: true, usedByParentId: id, usedAt: t });
          db.parentLinks.push({ id: uid("link_", 8), parentId: id, studentId: matchedCode.studentId, pairingCode: matchedCode.code, teacherName: matchedCode.teacherName, linkedAt: t });
        }
        startSession(id);
        return { ok: true, redirectTo: isStudent ? "/ogrenci" : "/veli" };
      }

      case "POST /api/auth/logout":
        endSession();
        return { ok: true };

      case "GET /api/me": {
        const u = requireRole();
        return { ok: true, user: sanitize(u), kvkkAcknowledgements: db.kvkkAcknowledgements.filter((a) => a.userId === u.id), consentPreferences: consentOf(u.id) };
      }

      case "POST /api/kvkk/acknowledge": {
        const u = requireRole();
        const t = nowIso();
        db.kvkkAcknowledgements.push({ id: uid("ack_"), userId: u.id, role: u.role, noticeVersion: db.kvkkNotices[u.role === "parent" ? "parent" : "student"].version, presentedAt: body.presentedAt || t, acknowledged: true, acknowledgedAt: t });
        save();
        return { ok: true, redirectTo: panelOf(u) };
      }

      case "PUT /api/preferences": {
        const u = requireRole();
        let c = db.consentPreferences.find((x) => x.userId === u.id);
        if (!c) { c = { userId: u.id }; db.consentPreferences.push(c); }
        Object.assign(c, { aiFeedbackConsent: !!body.aiFeedbackConsent, learningAnalyticsConsent: !!body.learningAnalyticsConsent, updatedAt: nowIso() });
        save();
        return { ok: true, consentPreferences: c };
      }

      case "GET /api/student/dashboard": {
        const u = requireRole("student");
        return { ok: true, user: sanitize(u), schedules: db.schedules.filter((s) => s.studentId === u.id), quizResults: db.quizResults.filter((r) => r.studentId === u.id), consentPreferences: consentOf(u.id) };
      }

      case "POST /api/student/quiz-result": {
        const u = requireRole("student");
        const t = nowIso();
        db.quizResults.push({ id: uid("qr_", 8), studentId: u.id, topic: String(body.topic || ""), firstTryCorrect: Number(body.firstTryCorrect) || 0, total: Number(body.total) || 0, completedAt: t });
        (body.mistakes || []).forEach((m) => {
          if (!m || !m.question) return;
          db.mistakes.push({
            id: uid("mis_", 8), studentId: u.id, subject: "Matematik", topic: "Kesirler", source: String(body.topic || ""), date: t,
            question: m.question, options: m.options || [], studentAnswer: m.studentAnswer, correctAnswer: m.correctAnswer,
            misconception: m.misconception, explanation: m.explanation,
            similar: m.similar ? { question: m.similar.question, options: m.similar.options || [], correctAnswer: m.similar.correctAnswer, hint: m.similar.hint } : null,
            status: "learned", attempts: 1, learnedAt: t
          });
        });
        save();
        return { ok: true };
      }

      case "GET /api/student/report-card": {
        const u = requireRole("student");
        return { ok: true, exams: db.exams.filter((e) => e.studentId === u.id) };
      }

      case "GET /api/student/mistakes": {
        const u = requireRole("student");
        return { ok: true, mistakes: db.mistakes.filter((m) => m.studentId === u.id), reviewLog: db.reviewLog.filter((r) => r.studentId === u.id) };
      }

      case "POST /api/student/mistakes/attempt": {
        const u = requireRole("student");
        const m = db.mistakes.find((x) => x.id === body.id && x.studentId === u.id);
        if (!m) fail(404, "Kayıt bulunamadı.");
        m.attempts = (Number(m.attempts) || 0) + 1;
        if (body.correct) { m.status = "learned"; m.learnedAt = nowIso(); }
        if (body.mode === "review") db.reviewLog.push({ id: uid("rv_", 8), studentId: u.id, mistakeId: m.id, date: nowIso(), correct: !!body.correct });
        save();
        return { ok: true, mistake: m };
      }

      case "GET /api/student/focus": {
        const u = requireRole("student");
        const policy = db.appPolicies.find((p) => p.studentId === u.id);
        return {
          ok: true,
          settings: db.focusSettings.find((s) => s.studentId === u.id) || { studentId: u.id, focusMinutes: 25, breakMinutes: 5 },
          allowedApps: policy ? policy.allowedApps : ["calculator", "notes", "dictionary"],
          sessions: db.focusSessions.filter((s) => s.studentId === u.id)
        };
      }

      case "PUT /api/student/focus-settings": {
        const u = requireRole("student");
        const fm = Number(body.focusMinutes), bm = Number(body.breakMinutes);
        if (!(fm >= 5 && fm <= 90 && bm >= 1 && bm <= 30)) fail(400, "Odak süresi 5-90, mola 1-30 dakika olmalı.");
        let s = db.focusSettings.find((x) => x.studentId === u.id);
        if (!s) { s = { studentId: u.id }; db.focusSettings.push(s); }
        Object.assign(s, { focusMinutes: fm, breakMinutes: bm });
        save();
        return { ok: true };
      }

      case "POST /api/student/focus-session": {
        const u = requireRole("student");
        const minutes = Number(body.minutes);
        if (!(minutes >= 1 && minutes <= 180)) fail(400, "Geçersiz süre.");
        db.focusSessions.push({ id: uid("fs_", 8), studentId: u.id, date: nowIso(), minutes, completed: !!body.completed, leftCount: Number(body.leftCount) || 0, subject: String(body.subject || "") });
        save();
        return { ok: true };
      }

      case "GET /api/parent/dashboard": {
        const u = requireRole("parent");
        const linkedStudents = db.parentLinks.filter((l) => l.parentId === u.id).map((l) => {
          const st = db.users.find((x) => x.id === l.studentId && x.role === "student");
          return st ? {
            link: l, student: sanitize(st),
            schedules: db.schedules.filter((s) => s.studentId === st.id),
            notifications: db.notifications.filter((n) => n.studentId === st.id),
            quizResults: db.quizResults.filter((r) => r.studentId === st.id)
          } : null;
        }).filter(Boolean);
        return { ok: true, user: sanitize(u), linkedStudents };
      }

      case "GET /api/parent/student": {
        const u = requireRole("parent");
        const sid = query.get("studentId");
        if (!linked(u.id, sid)) fail(403, "Bu öğrencinin bilgilerine erişim yetkiniz yok.");
        return { ok: true, student: sanitize(db.users.find((x) => x.id === sid)) };
      }

      case "POST /api/parent/link": {
        const u = requireRole("parent");
        const code = String(body.pairingCode || "").trim().toUpperCase();
        const c = db.pairingCodes.find((x) => x.code.toUpperCase() === code);
        if (!c) fail(400, "Geçersiz öğretmen eşleştirme kodu.");
        if (c.used) fail(400, "Bu tek kullanımlık eşleştirme kodu daha önce kullanılmış.");
        if (linked(u.id, c.studentId)) fail(409, "Bu öğrenci hesabına zaten bağlısınız.");
        const t = nowIso();
        Object.assign(c, { used: true, usedByParentId: u.id, usedAt: t });
        db.parentLinks.push({ id: uid("link_", 8), parentId: u.id, studentId: c.studentId, pairingCode: c.code, teacherName: c.teacherName, linkedAt: t });
        save();
        return { ok: true };
      }

      case "GET /api/parent/weekly-report": {
        const u = requireRole("parent");
        const sid = query.get("studentId");
        if (!linked(u.id, sid)) fail(403, "Bu öğrencinin bilgilerine erişim yetkiniz yok.");
        const policy = db.appPolicies.find((p) => p.studentId === sid);
        return {
          ok: true, parent: sanitize(u), student: sanitize(db.users.find((x) => x.id === sid)),
          exams: db.exams.filter((e) => e.studentId === sid),
          mistakes: db.mistakes.filter((m) => m.studentId === sid),
          reviewLog: db.reviewLog.filter((r) => r.studentId === sid),
          focusSessions: db.focusSessions.filter((s) => s.studentId === sid),
          focusSettings: db.focusSettings.find((s) => s.studentId === sid) || null,
          quizResults: db.quizResults.filter((r) => r.studentId === sid),
          allowedApps: policy ? policy.allowedApps : ["calculator", "notes", "dictionary"]
        };
      }

      case "PUT /api/parent/app-policy": {
        const u = requireRole("parent");
        const sid = String(body.studentId || "");
        if (!linked(u.id, sid)) fail(403, "Bu öğrencinin bilgilerine erişim yetkiniz yok.");
        const allowedKeys = ["calculator", "notes", "dictionary", "mistakes", "assistant", "music", "video", "games", "social"];
        const apps = [...new Set((body.allowedApps || []).map(String).filter((k) => allowedKeys.includes(k)))];
        let p = db.appPolicies.find((x) => x.studentId === sid);
        if (!p) { p = { studentId: sid }; db.appPolicies.push(p); }
        p.allowedApps = apps;
        save();
        return { ok: true, allowedApps: apps };
      }

      case "POST /api/ai/feedback":
      case "POST /api/ai/topic": {
        const u = requireRole("student");
        if (!consentOf(u.id).aiFeedbackConsent) fail(403, "Yapay zekâ desteği için açık rıza tercihi kapalı.", { source: "consent_required", reason: "consent_required" });
        // Çevrimiçi demoda yapay zekâ yok: istemci kayıtlı hazır açıklamayı gösterir
        fail(503, "Çevrimiçi demoda yapay zekâ kapalı.", { source: "fallback", reason: "disabled" });
        break;
      }

      case "POST /api/ai/chat": {
        const u = requireRole("student");
        if (!consentOf(u.id).aiFeedbackConsent) fail(403, "Yapay zekâ desteği için açık rıza tercihi kapalı.", { source: "consent_required" });
        fail(503, "Bu çevrimiçi demoda yapay zekâ asistanı çalışmıyor; çünkü yapay zekâ, gizlilik için öğrencinin kendi bilgisayarında çalışır. Asistanı denemek için projeyi bir Windows bilgisayara indirip baslat.bat ile açın.", { source: "offline_demo" });
        break;
      }
    }
    fail(404, "Bulunamadı.");
  }

  // ---------- fetch'i yakala ----------
  const realFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const url = typeof input === "string" ? input : input.url;
    if (typeof url === "string" && url.startsWith("/api/")) {
      const u = new URL(url, "http://stawa.local");
      const method = ((init && init.method) || "GET").toUpperCase();
      let body = {};
      if (init && init.body) { try { body = JSON.parse(init.body); } catch (_e) { body = {}; } }
      let status = 200, payload;
      try {
        payload = await handle(method, u.pathname, u.searchParams, body);
        if (method === "POST" && /register|quiz-result|focus-session/.test(u.pathname)) status = 201;
      } catch (e) {
        if (e instanceof HttpError) { status = e.status; payload = e.payload; }
        else { status = 500; payload = { ok: false, error: String(e && e.message || e) }; }
      }
      return new Response(JSON.stringify(payload), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
    }
    return realFetch(typeof input === "string" ? resolvePath(input) : input, init);
  };

  // ---------- Sayfa erişim kontrolü (sunucudaki kuralların aynısı) ----------
  if (PAGE_ROLE) {
    document.documentElement.style.visibility = "hidden";
    ready.then(() => {
      const u = currentUser();
      if (!u) return window.stawaGo(PAGE_ROLE === "parent" ? "/veli-giris" : PAGE_ROLE === "student" ? "/ogrenci-giris" : "/");
      if ((PAGE_ROLE === "student" || PAGE_ROLE === "parent") && u.role !== PAGE_ROLE) return window.stawaGo("/yasak");
      if (PAGE_ROLE !== "ack" && !hasAck(u.id)) return window.stawaGo("/kvkk-onay");
      document.documentElement.style.visibility = "";
    });
  }

  // ---------- Demo bilgi şeridi ----------
  document.addEventListener("DOMContentLoaded", () => {
    const bar = document.createElement("div");
    bar.className = "demo-ribbon no-print";
    bar.setAttribute("role", "note");
    bar.innerHTML = 'Çevrimiçi demo: veriler yalnızca bu tarayıcıda saklanır, yapay zekâ kapalıdır. <button type="button" class="text-link" id="demo-reset">Demoyu sıfırla</button>';
    document.body.prepend(bar);
    bar.querySelector("#demo-reset").addEventListener("click", () => {
      if (confirm("Demo verileri ilk hâline dönsün mü? Bu tarayıcıdaki değişiklikler silinir.")) window.stawaResetDemo();
    });
  });
})();
