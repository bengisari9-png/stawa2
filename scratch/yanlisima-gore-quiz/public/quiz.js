(function () {
  const QUESTIONS = [
    {
      question: "1/2 + 1/3 kaçtır?",
      options: ["2/5", "5/6", "2/6"],
      correctAnswer: "5/6",
      explanation: "Toplamadan önce paydaları eşitle. 1/2 = 3/6 ve 1/3 = 2/6. Payları toplayınca 5/6 elde edersin.",
      misconceptions: {
        "2/5": "Payları kendi arasında, paydaları kendi arasında topladın (1+1=2, 2+3=5). Kesirlerde paydalar toplanmaz.",
        "2/6": "Ortak paydayı (6) doğru buldun ama payları genişletmeyi unuttun. 1/2 = 3/6 ve 1/3 = 2/6 olur."
      },
      practice: {
        question: "1/4 + 1/2 kaçtır?",
        options: ["3/4", "2/6", "1/4"],
        correctAnswer: "3/4",
        hint: "1/2 kesrini paydası 4 olacak şekilde yaz."
      }
    },
    {
      question: "3/4 − 1/8 kaçtır?",
      options: ["1/4", "7/8", "5/8"],
      correctAnswer: "5/8",
      explanation: "3/4 kesrini 6/8 olarak yaz. Paydalar eşit olunca 6/8 − 1/8 = 5/8 olur.",
      misconceptions: {
        "1/4": "Paydayı 8 yaptın ama payı genişletmeyi unuttun: 3/8 − 1/8 = 2/8 = 1/4 buldun. 3/4 kesri 6/8 olur.",
        "7/8": "Paydaları doğru eşitledin ama çıkarma yerine topladın: 6/8 + 1/8 = 7/8. İşlem işaretine dikkat et."
      },
      practice: {
        question: "5/6 − 1/3 kaçtır?",
        options: ["2/3", "1/2", "4/6"],
        correctAnswer: "1/2",
        hint: "1/3 kesrini paydası 6 olacak şekilde yaz."
      }
    },
    {
      question: "2/3 ve 3/5 kesirlerinden hangisi daha büyüktür?",
      options: ["2/3", "3/5", "İkisi eşit"],
      correctAnswer: "2/3",
      explanation: "Paydaları 15’e eşitle. 2/3 = 10/15 ve 3/5 = 9/15. Bu yüzden 2/3 daha büyüktür.",
      misconceptions: {
        "3/5": "Sayıları büyük olan kesrin daha büyük olduğunu düşündün. Kesirleri karşılaştırmak için paydaları eşitlemen gerekir.",
        "İkisi eşit": "Kesirler birbirine çok yakın olduğu için eşit sandın. Paydaları eşitleyince fark görünür: 10/15 ile 9/15."
      },
      practice: {
        question: "3/4 ve 4/5 kesirlerinden hangisi daha büyüktür?",
        options: ["3/4", "İkisi eşit", "4/5"],
        correctAnswer: "4/5",
        hint: "İki kesri de paydası 20 olacak şekilde yaz."
      }
    }
  ];

  const STAR_POINTS = "811,0 997,575 1598,575 1113,930 1298,1502 811,1150 325,1502 510,930 24,575 626,575";

  function starSvg(className) {
    return `<svg class="${className || ""}" viewBox="0 0 1622 1510" aria-hidden="true"><polygon points="${STAR_POINTS}"/></svg>`;
  }

  const state = {
    screen: "start",
    currentIndex: 0,
    mainSelected: null,
    mainStatus: "idle",
    ai: { feedback: null, topic: null },
    practiceWrongSelections: [],
    practiceSolved: false,
    firstTryResults: [],
    wrongs: [],
    consents: {}
  };

  // Öğretmen panelinde sınıfın hatalarını gruplamak için kısa yanılgı etiketleri
  const MISCONCEPTION_LABELS = {
    "2/5": "Paydaları da topluyor",
    "2/6": "Payları genişletmeyi unutuyor",
    "1/4": "Payları genişletmeyi unutuyor",
    "7/8": "Çıkarma yerine topluyor",
    "3/5": "Sayıları büyük olan kesri büyük sanıyor",
    "İkisi eşit": "Kesirleri karşılaştırmadan eşit sanıyor"
  };

  function misconceptionFor(q, answer) {
    return (q.misconceptions && q.misconceptions[answer]) || q.explanation;
  }

  function escapeHtml(text) {
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function resetQuestionState() {
    state.mainSelected = null;
    state.mainStatus = "idle";
    state.ai = { feedback: null, topic: null };
    state.practiceWrongSelections = [];
    state.practiceSolved = false;
  }

  function startQuiz() {
    if (typeof window.stawaStudyStarted === "function") window.stawaStudyStarted("quiz");
    state.screen = "quiz";
    state.currentIndex = 0;
    state.firstTryResults = [];
    state.wrongs = [];
    resetQuestionState();
    render();
  }

  function handleMainSelect(optionText) {
    if (state.mainStatus !== "idle") return;
    const currentQ = QUESTIONS[state.currentIndex];
    state.mainSelected = optionText;

    if (optionText === currentQ.correctAnswer) {
      state.mainStatus = "correct";
      state.firstTryResults[state.currentIndex] = true;
    } else {
      state.mainStatus = "wrong";
      state.firstTryResults[state.currentIndex] = false;
      state.wrongs.push({
        question: currentQ.question,
        options: currentQ.options,
        studentAnswer: optionText,
        correctAnswer: currentQ.correctAnswer,
        misconception: misconceptionFor(currentQ, optionText),
        misconceptionLabel: MISCONCEPTION_LABELS[optionText] || "",
        explanation: currentQ.explanation,
        similar: currentQ.practice
      });
      state.ai = { feedback: null, topic: null };
      state.practiceWrongSelections = [];
      state.practiceSolved = false;
    }
    render();
  }

  const QUIZ_TOPIC = "Kesirler";
  const TOPIC_FALLBACK = "Kesirlerde toplama, çıkarma ve karşılaştırma yaparken önce paydaları eşitlersin: iki paydanın ortak katını bulur, her kesrin payını ve paydasını aynı sayıyla çarparsın. Örnek: 1/2 + 1/3 = 3/6 + 2/6 = 5/6. Paydalar eşitlendikten sonra yalnızca paylar toplanır ya da çıkarılır; paydalar asla toplanmaz. İpucu: Karşılaştırmada da paydaları eşitle, payı büyük olan kesir daha büyüktür.";

  // kind: "feedback" (Hatamı açıkla) | "topic" (Konuyu anlat)
  async function requestAi(kind) {
    if (state.ai[kind] && state.ai[kind].status === "loading") return;
    const currentQ = QUESTIONS[state.currentIndex];
    const questionIdx = state.currentIndex;
    state.ai[kind] = { status: "loading" };
    render();

    // Modele yalnızca konu, soru, seçilen cevap ve doğru cevap gider (sınıf düzeyini sunucu ekler)
    const payload = kind === "feedback"
      ? { topic: QUIZ_TOPIC, question: currentQ.question, selectedAnswer: state.mainSelected, correctAnswer: currentQ.correctAnswer }
      : { topic: QUIZ_TOPIC, question: currentQ.question };
    const fallback = kind === "feedback" ? misconceptionFor(currentQ, state.mainSelected) + " " + currentQ.explanation : TOPIC_FALLBACK;

    const result = window.StawaAI
      ? await window.StawaAI.ask(kind, payload, fallback)
      : { ok: false, text: fallback, source: "fallback" };

    if (state.currentIndex !== questionIdx || state.mainStatus !== "wrong") return;
    state.ai[kind] = Object.assign({ status: "done" }, result);
    render();
  }

  function handlePracticeSelect(optionText) {
    if (state.practiceSolved) return;
    const practice = QUESTIONS[state.currentIndex].practice;

    if (optionText === practice.correctAnswer) {
      state.practiceSolved = true;
    } else if (!state.practiceWrongSelections.includes(optionText)) {
      state.practiceWrongSelections.push(optionText);
    }
    render();
  }

  async function saveQuizResult(firstTryCorrect, total) {
    try {
      await fetch("/api/student/quiz-result", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: "Kesirler testi",
          firstTryCorrect,
          total,
          mistakes: state.wrongs
        })
      });
    } catch (_e) {
      // Demo kaydında ağ hatası yok sayılır
    }
  }

  function goNextQuestion() {
    if (state.currentIndex + 1 < QUESTIONS.length) {
      state.currentIndex += 1;
      resetQuestionState();
      render();
    } else {
      state.screen = "summary";
      const firstTryCorrect = state.firstTryResults.filter(Boolean).length;
      saveQuizResult(firstTryCorrect, QUESTIONS.length);
      render();
    }
  }

  function renderAiBlock() {
    const fb = state.ai.feedback, tp = state.ai.topic;
    const btn = (kind, label, busyLabel) => {
      const st = state.ai[kind];
      if (st && st.status === "done") return "";
      const busy = st && st.status === "loading";
      return `<button type="button" class="btn btn-soft" data-ai="${kind}" ${busy ? 'disabled aria-busy="true"' : ""}>${busy ? busyLabel : label}</button>`;
    };
    const buttons = btn("feedback", "Hatamı açıkla", "Hatana bakılıyor…") + btn("topic", "Konuyu anlat", "Konu hazırlanıyor…");
    const box = (st, title, id) => (st && st.status === "done" && window.StawaAI ? window.StawaAI.resultHtml(title, st, id) : "");
    return `
      ${buttons ? `<div class="ai-actions">${buttons}</div>` : ""}
      ${box(fb, "Senin hatan", "ai-explanation-box")}
      ${box(tp, "Konu: " + QUIZ_TOPIC, "ai-topic-box")}
    `;
  }

  function renderStepStars() {
    return `<span class="step-stars" aria-hidden="true">${QUESTIONS.map((_, idx) => {
      const cls = idx < state.currentIndex ? "is-done" : idx === state.currentIndex ? "is-current" : "";
      return starSvg(cls);
    }).join("")}</span>`;
  }

  function optionButton(opt, cls, statusTag, attr, disabled) {
    return `
      <button type="button" class="${cls}" ${attr}="${escapeHtml(opt)}" ${disabled ? "disabled" : ""}>
        <span>${escapeHtml(opt)}</span>
        ${statusTag}
      </button>
    `;
  }

  function render() {
    const cardEl = document.getElementById("quiz-card");
    if (!cardEl) return;

    if (state.screen === "start") {
      cardEl.innerHTML = `
        <div class="quiz-start">
          ${starSvg("quiz-start-star")}
          <div>
            <h2>Kesirler testi</h2>
            <p>3 soru. Yanlış yaparsan nedenini hemen görür, benzer bir soruyla tekrar denersin.</p>
          </div>
          <button type="button" class="btn btn-primary btn-go" id="start-btn">Teste başla</button>
        </div>
      `;
      document.getElementById("start-btn").addEventListener("click", startQuiz);
      return;
    }

    if (state.screen === "summary") {
      const total = QUESTIONS.length;
      const firstTryCorrect = state.firstTryResults.filter(Boolean).length;
      const starsHtml = QUESTIONS.map((_, idx) => starSvg(state.firstTryResults[idx] ? "earned" : "")).join("");
      const rowsHtml = QUESTIONS.map((q, idx) => {
        const ok = Boolean(state.firstTryResults[idx]);
        return `
          <div class="result-row">
            <span>${escapeHtml(q.question)}</span>
            <span class="badge ${ok ? "ok" : ""}">${ok ? "İlk denemede doğru" : "Tekrarla öğrenildi"}</span>
          </div>
        `;
      }).join("");

      const message = firstTryCorrect === total
        ? "Hepsini ilk denemede bildin."
        : "Yanlış yaptığın her soruyu tekrar sorusuyla tamamladın.";

      cardEl.innerHTML = `
        <div class="summary-stars" role="img" aria-label="${firstTryCorrect} yıldız, ${total} üzerinden">${starsHtml}</div>
        <div class="summary-score">
          <div class="score">İlk denemede ${firstTryCorrect} / ${total}</div>
          <p>${message}</p>
        </div>
        ${rowsHtml}
        <button type="button" class="btn btn-outline" style="margin-top:16px;" id="restart-btn">Testi yeniden çöz</button>
      `;
      document.getElementById("restart-btn").addEventListener("click", startQuiz);
      return;
    }

    const total = QUESTIONS.length;
    const q = QUESTIONS[state.currentIndex];
    const progressPct = ((state.currentIndex + (state.mainStatus === "idle" ? 0 : 1)) / total) * 100;
    const mainLocked = state.mainStatus !== "idle";

    const mainOptionsHtml = q.options.map((opt) => {
      let cls = "option-btn";
      let statusTag = "";
      if (mainLocked && opt === state.mainSelected) {
        if (state.mainStatus === "correct") {
          cls += " is-correct";
          statusTag = '<span class="badge ok">Doğru</span>';
        } else {
          cls += " is-wrong";
          statusTag = '<span class="badge err">Senin cevabın</span>';
        }
      } else if (state.mainStatus === "wrong" && opt === q.correctAnswer) {
        cls += " is-correct";
        statusTag = '<span class="badge ok">Doğru cevap</span>';
      }
      return optionButton(opt, cls, statusTag, "data-main-option", mainLocked);
    }).join("");

    let belowHtml = "";
    if (state.mainStatus === "correct") {
      belowHtml = `
        <div class="feedback right">
          <strong>Doğru!</strong>
          <p>Bu soruyu ilk denemede bildin.</p>
        </div>
        <button type="button" class="btn btn-primary btn-go" style="margin-top:14px;" id="continue-btn">Sonraki soru</button>
      `;
    } else if (state.mainStatus === "wrong") {
      const practice = q.practice;
      const practiceOptionsHtml = practice.options.map((opt) => {
        let cls = "option-btn";
        let statusTag = "";
        const triedWrong = state.practiceWrongSelections.includes(opt);
        if (state.practiceSolved && opt === practice.correctAnswer) {
          cls += " is-correct";
          statusTag = '<span class="badge ok">Doğru</span>';
        } else if (triedWrong) {
          cls += " is-wrong";
          statusTag = '<span class="badge err">Yanlış</span>';
        }
        return optionButton(opt, cls, statusTag, "data-practice-option", state.practiceSolved || triedWrong);
      }).join("");

      let practiceFeedback = "";
      if (!state.practiceSolved && state.practiceWrongSelections.length > 0) {
        practiceFeedback = `<div class="alert warn" style="margin:12px 0 0;"><strong>İpucu:</strong> ${escapeHtml(practice.hint)}</div>`;
      } else if (state.practiceSolved) {
        practiceFeedback = `
          <div class="feedback right">
            <strong>Bu sefer oldu!</strong>
            <p>Benzer soruyu doğru çözdün.</p>
          </div>
          <button type="button" class="btn btn-primary btn-go" style="margin-top:14px;" id="continue-btn">${state.currentIndex + 1 < total ? "Sonraki soru" : "Sonucu gör"}</button>
        `;
      }

      belowHtml = `
        <div class="feedback wrong">
          <strong>Nerede karıştı?</strong>
          <p>${escapeHtml(misconceptionFor(q, state.mainSelected))}</p>
          ${q.misconceptions && q.misconceptions[state.mainSelected] ? `<p style="margin-top:8px">${escapeHtml(q.explanation)}</p>` : ""}
        </div>
        ${renderAiBlock()}
        <div class="practice-box">
          <div class="practice-title">Şimdi benzerini dene</div>
          <div class="question-text">${escapeHtml(practice.question)}</div>
          <div class="options-list">${practiceOptionsHtml}</div>
          ${practiceFeedback}
        </div>
      `;
    }

    if (state.mainStatus === "correct") {
      belowHtml = belowHtml.replace("Sonraki soru", state.currentIndex + 1 < total ? "Sonraki soru" : "Sonucu gör");
    }

    cardEl.innerHTML = `
      <div class="quiz-meta">
        <span>Soru ${state.currentIndex + 1} / ${total}</span>
        ${renderStepStars()}
      </div>
      <div class="progress-track"><div class="progress-fill" style="width:${progressPct}%;"></div></div>
      <div class="question-text">${escapeHtml(q.question)}</div>
      <div class="options-list">${mainOptionsHtml}</div>
      ${belowHtml}
    `;

    cardEl.querySelectorAll("[data-main-option]").forEach((btn) => {
      btn.addEventListener("click", () => handleMainSelect(btn.getAttribute("data-main-option")));
    });
    cardEl.querySelectorAll("[data-practice-option]").forEach((btn) => {
      btn.addEventListener("click", () => handlePracticeSelect(btn.getAttribute("data-practice-option")));
    });
    cardEl.querySelectorAll("[data-ai]").forEach((b) => b.addEventListener("click", () => requestAi(b.getAttribute("data-ai"))));
    const contBtn = document.getElementById("continue-btn");
    if (contBtn) {
      contBtn.addEventListener("click", goNextQuestion);
      if (state.mainStatus === "correct" || state.practiceSolved) contBtn.focus({ preventScroll: false });
    }
  }

  window.initStudentQuiz = function (consents) {
    state.consents = consents || {};
    render();
  };
})();
