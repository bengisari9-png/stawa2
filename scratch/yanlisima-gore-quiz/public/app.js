(function () {
  // Sayfa geçişi: bilgisayar sürümünde doğrudan, çevrimiçi demoda alt klasöre göre çözülür
  function go(path) {
    if (typeof window.stawaGo === "function") window.stawaGo(path); else window.location.href = path;
  }

  let kvkkPresentedAt = new Date().toISOString();
  let cachedNoticesData = null;

  function escapeHtml(text) {
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showAlert(el, message, type) {
    if (!el) return;
    el.textContent = message;
    el.className = "alert " + (type || "error");
    el.classList.remove("hidden");
  }

  function hideAlert(el) {
    if (!el) return;
    el.classList.add("hidden");
  }

  async function fetchJson(url, options) {
    const res = await fetch(url, options || {});
    let data = {};
    try {
      data = await res.json();
    } catch (_e) {
      data = {};
    }
    return { res, data };
  }

  async function loadNoticesData() {
    if (cachedNoticesData) return cachedNoticesData;
    const { res, data } = await fetchJson("/api/kvkk/notices");
    if (res.ok && data.ok) {
      cachedNoticesData = data;
      return data;
    }
    return null;
  }

  function renderKvkkNoticeHtml(notice) {
    if (!notice) return "<p>Aydınlatma metni yüklenemedi.</p>";
    const sectionsHtml = (notice.sections || []).map((sec) => {
      const cls = sec.isIncomplete ? "kvkk-section incomplete" : "kvkk-section";
      const tag = sec.isIncomplete
        ? '<span class="badge draft">Tamamlanacak Alan</span>'
        : '<span class="badge ok">Düzenlenebilir Alan</span>';
      return `
        <div class="${cls}">
          <h3><span>${escapeHtml(sec.label)}</span> ${tag}</h3>
          <p style="margin:0; font-size:0.94rem;">${escapeHtml(sec.value)}</p>
        </div>
      `;
    }).join("");

    return `
      <div style="margin-bottom:12px;">
        <h2 style="margin:0 0 4px;">${escapeHtml(notice.title)}</h2>
        <div style="font-size:0.9rem; color:var(--muted);">
          Sürüm ${escapeHtml(notice.version)}, taslak
        </div>
      </div>
      ${sectionsHtml}
    `;
  }

  function renderConsentCheckboxes(container, definitions, savedValues) {
    if (!container || !definitions) return;
    container.innerHTML = definitions.map((def) => {
      const checked = savedValues && savedValues[def.key] ? "checked" : "";
      return `
        <label class="checkbox-card" for="consent_${escapeHtml(def.key)}">
          <input type="checkbox" id="consent_${escapeHtml(def.key)}" name="${escapeHtml(def.key)}" ${checked}>
          <span>
            <span class="checkbox-title">${escapeHtml(def.title)}</span>
            <span class="checkbox-desc">${escapeHtml(def.description)}</span>
          </span>
        </label>
      `;
    }).join("");
  }

  function setupKvkkModal() {
    const modal = document.getElementById("kvkk-modal");
    const modalBody = document.getElementById("kvkk-modal-body");
    const modalTitle = document.getElementById("kvkk-modal-title");
    const closeBtn = document.getElementById("close-kvkk-modal");

    if (closeBtn && modal) {
      closeBtn.addEventListener("click", () => modal.classList.add("hidden"));
      modal.addEventListener("click", (e) => {
        if (e.target === modal) modal.classList.add("hidden");
      });
    }

    document.querySelectorAll("[data-open-kvkk]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const role = btn.getAttribute("data-open-kvkk") === "parent" ? "parent" : "student";
        kvkkPresentedAt = new Date().toISOString();
        if (modal && modalBody) {
          modalBody.innerHTML = "Yükleniyor...";
          modal.classList.remove("hidden");
          const data = await loadNoticesData();
          if (data && data.kvkkNotices && data.kvkkNotices[role]) {
            const notice = data.kvkkNotices[role];
            if (modalTitle) modalTitle.textContent = notice.title;
            modalBody.innerHTML = renderKvkkNoticeHtml(notice);
          } else {
            modalBody.innerHTML = "<p>Aydınlatma metni yüklenemedi.</p>";
          }
        }
      });
    });
  }

  function setupLogout() {
    const btn = document.getElementById("logout-btn");
    if (!btn) return;
    btn.addEventListener("click", async () => {
      await fetchJson("/api/auth/logout", { method: "POST" });
      go("/");
    });
  }

  function setupStudentLogin() {
    const form = document.getElementById("student-login-form");
    const demoBtn = document.getElementById("student-demo-btn");
    const alertEl = document.getElementById("form-alert");

    if (form) {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        hideAlert(alertEl);
        const payload = {
          school: document.getElementById("school").value.trim(),
          studentNumber: document.getElementById("studentNumber").value.trim(),
          password: document.getElementById("password").value
        };
        const { res, data } = await fetchJson("/api/auth/student/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        if (res.ok && data.ok) {
          go(data.redirectTo || "/ogrenci");
        } else {
          showAlert(alertEl, data.error || "Giriş yapılamadı.", "error");
        }
      });
    }

    if (demoBtn) {
      demoBtn.addEventListener("click", async () => {
        hideAlert(alertEl);
        const { res, data } = await fetchJson("/api/auth/student/demo", { method: "POST" });
        if (res.ok && data.ok) {
          go(data.redirectTo || "/ogrenci");
        } else {
          showAlert(alertEl, data.error || "Demo girişi başlatılamadı.", "error");
        }
      });
    }
    const liseBtn = document.getElementById("student-demo-lise-btn");
    if (liseBtn) {
      liseBtn.addEventListener("click", async () => {
        hideAlert(alertEl);
        const { res, data } = await fetchJson("/api/auth/student/demo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ level: "lise" }) });
        if (res.ok && data.ok) go("/ogrenci/hedeflerim");
        else showAlert(alertEl, data.error || "Demo girişi başlatılamadı.", "error");
      });
    }
  }

  function setupParentLogin() {
    const form = document.getElementById("parent-login-form");
    const demoBtn = document.getElementById("parent-demo-btn");
    const alertEl = document.getElementById("form-alert");

    if (form) {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        hideAlert(alertEl);
        const payload = {
          email: document.getElementById("email").value.trim(),
          password: document.getElementById("password").value
        };
        const { res, data } = await fetchJson("/api/auth/parent/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        if (res.ok && data.ok) {
          go(data.redirectTo || "/veli");
        } else {
          showAlert(alertEl, data.error || "Giriş yapılamadı.", "error");
        }
      });
    }

    if (demoBtn) {
      demoBtn.addEventListener("click", async () => {
        hideAlert(alertEl);
        const { res, data } = await fetchJson("/api/auth/parent/demo", { method: "POST" });
        if (res.ok && data.ok) {
          go(data.redirectTo || "/veli");
        } else {
          showAlert(alertEl, data.error || "Demo girişi başlatılamadı.", "error");
        }
      });
    }
  }

  function setupTeacherLogin() {
    const form = document.getElementById("teacher-login-form");
    const demoBtn = document.getElementById("teacher-demo-btn");
    const alertEl = document.getElementById("form-alert");
    if (form) {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        hideAlert(alertEl);
        const { res, data } = await fetchJson("/api/auth/teacher/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: document.getElementById("email").value.trim(), password: document.getElementById("password").value })
        });
        if (res.ok && data.ok) go(data.redirectTo || "/ogretmen");
        else showAlert(alertEl, data.error || "Giriş yapılamadı.", "error");
      });
    }
    if (demoBtn) {
      demoBtn.addEventListener("click", async () => {
        hideAlert(alertEl);
        const { res, data } = await fetchJson("/api/auth/teacher/demo", { method: "POST" });
        if (res.ok && data.ok) go(data.redirectTo || "/ogretmen");
        else showAlert(alertEl, data.error || "Demo girişi başlatılamadı.", "error");
      });
    }
  }

  async function setupStudentRegister() {
    const form = document.getElementById("student-register-form");
    if (!form) return;

    const alertEl = document.getElementById("form-alert");
    const consentBox = document.getElementById("consent-options-container");
    const kvkkBox = document.getElementById("kvkkAccepted");
    if (kvkkBox) kvkkBox.checked = false;

    const noticesData = await loadNoticesData();
    if (noticesData) {
      renderConsentCheckboxes(consentBox, noticesData.consentDefinitions, null);
    }

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      hideAlert(alertEl);

      if (!kvkkBox || !kvkkBox.checked) {
        showAlert(alertEl, "Devam etmek için KVKK Aydınlatma Metni’ni okudum ve anladım kutusunu işaretlemelisin.", "error");
        return;
      }

      const aiConsentEl = document.getElementById("consent_aiFeedbackConsent");
      const analyticsConsentEl = document.getElementById("consent_learningAnalyticsConsent");

      const payload = {
        firstName: document.getElementById("firstName").value.trim(),
        lastName: document.getElementById("lastName").value.trim(),
        school: document.getElementById("school").value.trim(),
        studentNumber: document.getElementById("studentNumber").value.trim(),
        gradeLevel: document.getElementById("gradeLevel").value,
        password: document.getElementById("password").value,
        kvkkAccepted: true,
        kvkkPresentedAt: kvkkPresentedAt,
        aiFeedbackConsent: Boolean(aiConsentEl && aiConsentEl.checked),
        learningAnalyticsConsent: Boolean(analyticsConsentEl && analyticsConsentEl.checked)
      };

      const { res, data } = await fetchJson("/api/auth/student/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (res.ok && data.ok) {
        go(data.redirectTo || "/ogrenci");
      } else {
        showAlert(alertEl, data.error || "Kayıt tamamlanamadı.", "error");
      }
    });
  }

  async function setupParentRegister() {
    const form = document.getElementById("parent-register-form");
    if (!form) return;

    const alertEl = document.getElementById("form-alert");
    const consentBox = document.getElementById("consent-options-container");
    const kvkkBox = document.getElementById("kvkkAccepted");
    if (kvkkBox) kvkkBox.checked = false;

    const noticesData = await loadNoticesData();
    if (noticesData) {
      renderConsentCheckboxes(consentBox, noticesData.consentDefinitions, null);
    }

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      hideAlert(alertEl);

      if (!kvkkBox || !kvkkBox.checked) {
        showAlert(alertEl, "Devam etmek için KVKK Aydınlatma Metni’ni okudum ve anladım kutusunu işaretlemelisiniz.", "error");
        return;
      }

      const aiConsentEl = document.getElementById("consent_aiFeedbackConsent");
      const analyticsConsentEl = document.getElementById("consent_learningAnalyticsConsent");

      const payload = {
        firstName: document.getElementById("firstName").value.trim(),
        lastName: document.getElementById("lastName").value.trim(),
        email: document.getElementById("email").value.trim(),
        password: document.getElementById("password").value,
        pairingCode: document.getElementById("pairingCode").value.trim(),
        kvkkAccepted: true,
        kvkkPresentedAt: kvkkPresentedAt,
        aiFeedbackConsent: Boolean(aiConsentEl && aiConsentEl.checked),
        learningAnalyticsConsent: Boolean(analyticsConsentEl && analyticsConsentEl.checked)
      };

      const { res, data } = await fetchJson("/api/auth/parent/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (res.ok && data.ok) {
        go(data.redirectTo || "/veli");
      } else {
        showAlert(alertEl, data.error || "Kayıt tamamlanamadı.", "error");
      }
    });
  }

  async function setupKvkkPage() {
    const contentEl = document.getElementById("kvkk-page-content");
    if (!contentEl) return;

    const tabStudent = document.getElementById("tab-kvkk-student");
    const tabParent = document.getElementById("tab-kvkk-parent");
    const toggleEditorBtn = document.getElementById("toggle-kvkk-editor");
    const editorPanel = document.getElementById("kvkk-editor-panel");
    const editorForm = document.getElementById("kvkk-editor-form");
    const editorAlert = document.getElementById("kvkk-editor-alert");

    const params = new URLSearchParams(window.location.search);
    let currentRole = params.get("rol") === "veli" ? "parent" : "student";

    const data = await loadNoticesData();
    if (!data) {
      contentEl.innerHTML = "<p>KVKK metni yüklenemedi.</p>";
      return;
    }

    function renderRoleView() {
      const notice = data.kvkkNotices[currentRole];
      contentEl.innerHTML = renderKvkkNoticeHtml(notice);

      if (tabStudent && tabParent) {
        tabStudent.className = currentRole === "student" ? "btn btn-primary btn-small" : "btn btn-outline btn-small";
        tabParent.className = currentRole === "parent" ? "btn btn-primary btn-small" : "btn btn-outline btn-small";
      }

      if (editorForm && notice) {
        const fieldsHtml = (notice.sections || []).map((sec) => `
          <div class="form-group">
            <label for="edit_${escapeHtml(sec.key)}">${escapeHtml(sec.label)}</label>
            <textarea id="edit_${escapeHtml(sec.key)}" rows="3" data-sec-key="${escapeHtml(sec.key)}">${escapeHtml(sec.value)}</textarea>
          </div>
        `).join("");

        editorForm.innerHTML = `
          ${fieldsHtml}
          <button type="submit" class="btn btn-primary btn-small">Taslak Alanları Kaydet</button>
        `;
      }
    }

    renderRoleView();

    if (tabStudent) {
      tabStudent.addEventListener("click", () => {
        currentRole = "student";
        renderRoleView();
      });
    }
    if (tabParent) {
      tabParent.addEventListener("click", () => {
        currentRole = "parent";
        renderRoleView();
      });
    }
    if (toggleEditorBtn && editorPanel) {
      toggleEditorBtn.addEventListener("click", () => {
        editorPanel.classList.toggle("hidden");
      });
    }
    if (editorForm) {
      editorForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        hideAlert(editorAlert);
        const updates = {};
        editorForm.querySelectorAll("[data-sec-key]").forEach((ta) => {
          updates[ta.getAttribute("data-sec-key")] = ta.value.trim();
        });
        const { res, data: saveData } = await fetchJson("/api/kvkk/notice", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: currentRole, sections: updates })
        });
        if (res.ok && saveData.ok) {
          cachedNoticesData = null;
          const refreshed = await loadNoticesData();
          if (refreshed) data.kvkkNotices = refreshed.kvkkNotices;
          renderRoleView();
          showAlert(editorAlert, "Taslak alanlar güncellendi.", "success");
        } else {
          showAlert(editorAlert, saveData.error || "Güncelleme başarısız.", "error");
        }
      });
    }
  }

  async function setupKvkkAckPage() {
    const noticeEl = document.getElementById("kvkk-ack-notice");
    const form = document.getElementById("kvkk-ack-form");
    if (!noticeEl || !form) return;

    const alertEl = document.getElementById("form-alert");
    const kvkkBox = document.getElementById("kvkkAccepted");
    if (kvkkBox) kvkkBox.checked = false;
    kvkkPresentedAt = new Date().toISOString();

    const [{ res: meRes, data: meData }, noticesData] = await Promise.all([
      fetchJson("/api/me"),
      loadNoticesData()
    ]);

    if (!meRes.ok || !meData.ok) {
      go("/");
      return;
    }

    const roleKey = meData.user.role === "parent" ? "parent" : "student";
    const notice = noticesData && noticesData.kvkkNotices ? noticesData.kvkkNotices[roleKey] : null;
    noticeEl.innerHTML = renderKvkkNoticeHtml(notice);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      hideAlert(alertEl);
      if (!kvkkBox || !kvkkBox.checked) {
        showAlert(alertEl, "Devam etmek için KVKK Aydınlatma Metni’ni okudum ve anladım kutusunu işaretlemelisin.", "error");
        return;
      }
      const { res, data } = await fetchJson("/api/kvkk/acknowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          presentedAt: kvkkPresentedAt,
          noticeVersion: notice ? notice.version : "taslak-v1.0"
        })
      });
      if (res.ok && data.ok) {
        go(data.redirectTo || (roleKey === "parent" ? "/veli" : "/ogrenci"));
      } else {
        showAlert(alertEl, data.error || "Onay kaydedilemedi.", "error");
      }
    });
  }

  async function setupStudentPanel() {
    const welcomeEl = document.getElementById("student-welcome");
    const metaEl = document.getElementById("student-meta");
    const scheduleEl = document.getElementById("student-schedule-list");
    if (!welcomeEl || !scheduleEl) return;

    const { res, data } = await fetchJson("/api/student/dashboard");
    if (!res.ok || !data.ok) {
      scheduleEl.innerHTML = '<div class="alert error">Panel verileri yüklenemedi.</div>';
      return;
    }

    const u = data.user;
    welcomeEl.textContent = "Merhaba, " + u.firstName;
    metaEl.textContent = u.school + ", " + String(u.gradeLevel || "").toLocaleLowerCase("tr-TR") + ", numara " + u.studentNumber;

    const schedules = data.schedules || [];
    if (schedules.length === 0) {
      scheduleEl.innerHTML = '<p style="margin:0; color:var(--muted);">Bugün için planlanmış ders ya da çalışma yok.</p>';
    } else {
      scheduleEl.innerHTML = schedules.map((item) => `
        <div class="schedule-item ${item.type === "study" ? "study" : "school"}">
          <div>
            <strong>${escapeHtml(item.title)}</strong>
            <div class="schedule-time">${escapeHtml(item.dayLabel)}, ${escapeHtml(item.timeRange)}</div>
          </div>
          <span class="badge ${item.type === "study" ? "" : "ok"}">${escapeHtml(item.status)}</span>
        </div>
      `).join("");
    }

    if (typeof window.initStudentQuiz === "function") {
      window.initStudentQuiz(data.consentPreferences || {});
    }
  }

  function renderLinkedStudents(container, students) {
    if (!students || students.length === 0) {
      container.innerHTML = `
        <section class="card">
          <div class="alert warn" style="margin-bottom:0;">
            Henüz bağlı bir öğrenci hesabınız yok. Yetkili öğretmenden aldığınız tek kullanımlık eşleştirme kodunu yukarıya girerek öğrencinizi bağlayabilirsiniz.
          </div>
        </section>
      `;
      return;
    }

    container.innerHTML = students.map((entry) => {
      const st = entry.student;
      const schedulesHtml = (entry.schedules || []).length
        ? entry.schedules.map((s) => `
            <div class="schedule-item ${s.type === "study" ? "study" : "school"}">
              <div>
                <strong>${escapeHtml(s.title)}</strong>
                <div class="schedule-time">${escapeHtml(s.dayLabel)}, ${escapeHtml(s.timeRange)}</div>
              </div>
              <span class="badge">${escapeHtml(s.status)}</span>
            </div>
          `).join("")
        : '<p style="color:var(--muted); margin:0;">Kayıtlı program yok.</p>';

      const notificationsHtml = (entry.notifications || []).length
        ? entry.notifications.map((n) => `
            <div class="alert info">
              <strong>${escapeHtml(n.title)}</strong>
              <div style="margin-top:4px;">${escapeHtml(n.message)}</div>
            </div>
          `).join("")
        : '<p style="color:var(--muted); margin:0;">Bildirim yok.</p>';

      const formatDate = (iso) => {
        const d = new Date(iso);
        if (isNaN(d.getTime())) return escapeHtml(iso);
        return d.toLocaleString("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
      };

      const resultsHtml = (entry.quizResults || []).length
        ? entry.quizResults.map((r) => `
            <div class="schedule-item study">
              <div>
                <strong>${escapeHtml(r.topic || "Kesirler Quizi")}</strong>
                <div class="schedule-time">${formatDate(r.completedAt)}</div>
              </div>
              <span class="badge ok">İlk denemede ${escapeHtml(r.firstTryCorrect)} / ${escapeHtml(r.total)}</span>
            </div>
          `).join("")
        : '<p style="color:var(--muted); margin:0;">Henüz tamamlanmış test yok.</p>';

      return `
        <section class="card navy-stripe">
          <div class="child-head">
            <div>
              <span class="badge ok">Bağlı öğrenci</span>
              <h2>${escapeHtml(st.firstName)} ${escapeHtml(st.lastName)}</h2>
              <div class="meta">${escapeHtml(st.school)}, ${escapeHtml(String(st.gradeLevel || "").toLocaleLowerCase("tr-TR"))}, numara ${escapeHtml(st.studentNumber)}</div>
            </div>
            <span class="schedule-time">Bağlantı kodu: <strong>${escapeHtml(entry.link.pairingCode)}</strong></span>
          </div>

          <a class="btn btn-primary btn-go" style="margin:10px 0 4px" href="/veli/rapor?ogrenci=${encodeURIComponent(st.id)}">Haftalık raporu aç</a>
          <p class="schedule-time" style="margin:0 0 4px">Sesli dinleme, büyük yazı ve yüksek kontrast seçenekleriyle. Ders sırasında izinli uygulamaları da buradan seçersiniz.</p>

          <h3>Test sonuçları</h3>
          ${resultsHtml}

          <h3>Bildirimler</h3>
          ${notificationsHtml}

          <h3>Programı</h3>
          ${schedulesHtml}
        </section>
      `;
    }).join("");
  }

  async function setupParentPanel() {
    const welcomeEl = document.getElementById("parent-welcome");
    const metaEl = document.getElementById("parent-meta");
    const container = document.getElementById("linked-students-container");
    const linkForm = document.getElementById("parent-link-form");
    const linkAlert = document.getElementById("link-alert");
    if (!welcomeEl || !container) return;

    async function loadDashboard() {
      const { res, data } = await fetchJson("/api/parent/dashboard");
      if (!res.ok || !data.ok) {
        container.innerHTML = '<div class="alert error">Veli paneli yüklenemedi.</div>';
        return;
      }
      const u = data.user;
      welcomeEl.textContent = "Hoş geldiniz, " + u.firstName;
      metaEl.textContent = u.email;
      renderLinkedStudents(container, data.linkedStudents || []);
    }

    await loadDashboard();

    if (linkForm) {
      linkForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        hideAlert(linkAlert);
        const codeInput = document.getElementById("linkCodeInput");
        const code = codeInput.value.trim();
        const { res, data } = await fetchJson("/api/parent/link", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pairingCode: code })
        });
        if (res.ok && data.ok) {
          codeInput.value = "";
          showAlert(linkAlert, "Öğrenci hesabı başarıyla eşleştirildi.", "success");
          await loadDashboard();
        } else {
          showAlert(linkAlert, data.error || "Eşleştirme başarısız.", "error");
        }
      });
    }
  }

  async function setupProfilePage() {
    const detailsEl = document.getElementById("profile-details");
    const consentsEl = document.getElementById("profile-consents-container");
    const historyEl = document.getElementById("kvkk-history-container");
    const prefForm = document.getElementById("preferences-form");
    const prefAlert = document.getElementById("pref-alert");
    const backLink = document.getElementById("back-panel-link");
    if (!detailsEl || !prefForm) return;

    const [{ res, data }, noticesData] = await Promise.all([
      fetchJson("/api/me"),
      loadNoticesData()
    ]);

    if (!res.ok || !data.ok) {
      go("/");
      return;
    }

    const u = data.user;
    if (backLink) {
      backLink.setAttribute("href", u.role === "parent" ? "/veli" : u.role === "teacher" ? "/ogretmen" : "/ogrenci");
    }

    document.getElementById("profile-name").textContent = u.firstName + " " + u.lastName;
    if (u.role === "student") {
      detailsEl.innerHTML = `Öğrenci hesabı. ${escapeHtml(u.school)}, ${escapeHtml(String(u.gradeLevel || "").toLocaleLowerCase("tr-TR"))}, numara ${escapeHtml(u.studentNumber)}`;
    } else if (u.role === "teacher") {
      detailsEl.innerHTML = `Öğretmen hesabı. ${escapeHtml(u.school || "")}${u.branch ? ", " + escapeHtml(u.branch) : ""}. ${escapeHtml(u.email)}`;
    } else {
      detailsEl.innerHTML = `Veli hesabı. ${escapeHtml(u.email)}`;
    }

    if (noticesData) {
      renderConsentCheckboxes(consentsEl, noticesData.consentDefinitions, data.consentPreferences || {});
    }

    const acks = data.kvkkAcknowledgements || [];
    if (acks.length === 0) {
      historyEl.innerHTML = '<div class="alert warn">Henüz kayıtlı aydınlatma beyanı bulunmuyor.</div>';
    } else {
      historyEl.innerHTML = acks.map((a) => `
        <div class="kvkk-section">
          <div><strong>Okuma Beyanı:</strong> ${a.acknowledged ? "Okudum ve anladım" : "Beklemede"}</div>
          <div style="font-size:0.9rem; color:var(--muted);">Metin Sürümü: <strong>${escapeHtml(a.noticeVersion)}</strong></div>
          <div style="font-size:0.9rem; color:var(--muted);">Sunulduğu Zaman: ${escapeHtml(a.presentedAt)}</div>
          <div style="font-size:0.9rem; color:var(--muted);">Onay Zamanı: ${escapeHtml(a.acknowledgedAt)}</div>
        </div>
      `).join("");
    }

    prefForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      hideAlert(prefAlert);
      const aiEl = document.getElementById("consent_aiFeedbackConsent");
      const analyticsEl = document.getElementById("consent_learningAnalyticsConsent");
      const payload = {
        aiFeedbackConsent: Boolean(aiEl && aiEl.checked),
        learningAnalyticsConsent: Boolean(analyticsEl && analyticsEl.checked)
      };
      const { res: saveRes, data: saveData } = await fetchJson("/api/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (saveRes.ok && saveData.ok) {
        showAlert(prefAlert, "Açık rıza tercihlerin kaydedildi.", "success");
      } else {
        showAlert(prefAlert, saveData.error || "Tercihler kaydedilemedi.", "error");
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    // Odak zamanında pencere içinde açılan sayfa: üst menü ve alt sekmeler gizlenir
    let framed = false;
    try { framed = window.self !== window.top; } catch (_e) { framed = true; }
    if (/[?&]gomulu=1/.test(location.search) || framed) document.body.classList.add("embedded");
    setupKvkkModal();
    setupLogout();
    setupStudentLogin();
    setupParentLogin();
    setupTeacherLogin();
    setupStudentRegister();
    setupParentRegister();
    setupKvkkPage();
    setupKvkkAckPage();
    setupStudentPanel();
    setupParentPanel();
    setupProfilePage();
  });
})();
