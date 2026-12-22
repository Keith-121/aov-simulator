/* Image Quiz Module (看圖猜英雄) */
(function () {
  const U = window.AOV_UTILS;
  const SFX = window.AOV_SFX;
  const RECORDS_KEY = "aov_sim_quiz_records_v1";

  const MODES = [
    { key: "splash", label: "原畫模式", sub: "完整顯示官網高畫質立繪", pts: 100, diffTag: "簡單 · 原畫" },
    { key: "crop", label: "局部放大", sub: "隨機聚焦局部細節，考驗眼力", pts: 150, diffTag: "中等 · 局部" },
    { key: "silhouette", label: "剪影模式", sub: "高對比暗化輪廓，只靠身形辨認", pts: 200, diffTag: "困難 · 剪影" },
  ];

  const COUNTS = [
    { key: 10, label: "10 題標準局" },
    { key: 20, label: "20 題進階局" },
    { key: "endless", label: "無盡連勝（錯 1 題結束）" },
  ];

  const state = {
    view: "lobby", // lobby | playing | summary
    mode: "splash",
    count: 10,
    roleScope: "all",

    pool: [],
    usedIds: {},
    currentHero: null,
    choices: [],
    cropOrigin: "50% 30%",
    qIndex: 0,
    score: 0,
    correctCount: 0,
    answeredCount: 0,
    streak: 0,
    maxStreak: 0,
    hintUsed: false,
    answered: false,
    selectedHeroId: null,
    mistakes: [],
    newBest: false,
  };

  function loadRecords() {
    try {
      const raw = localStorage.getItem(RECORDS_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return {};
  }

  function saveRecord(mode, score, streak) {
    const rec = loadRecords();
    const prev = rec[mode] || { bestScore: 0, bestStreak: 0 };
    let improved = false;
    if (score > prev.bestScore) {
      prev.bestScore = score;
      improved = true;
    }
    if (streak > prev.bestStreak) {
      prev.bestStreak = streak;
      improved = true;
    }
    rec[mode] = prev;
    try {
      localStorage.setItem(RECORDS_KEY, JSON.stringify(rec));
    } catch (e) {}
    return improved;
  }

  function getModeInfo(key) {
    return MODES.find(function (m) { return m.key === key; }) || MODES[0];
  }

  function getTier(accuracy, mode, score) {
    if (accuracy >= 100 && score >= 1000) return "璀璨傳說";
    if (accuracy >= 90) return "戰場傳說";
    if (accuracy >= 80) return "星耀";
    if (accuracy >= 70) return "鑽石";
    if (accuracy >= 60) return "鉑金";
    if (accuracy >= 45) return "黃金";
    if (accuracy >= 25) return "白銀";
    return "青銅";
  }

  function getScopedPool() {
    const all = U.getHeroes();
    if (state.roleScope === "all") return all.slice();
    return all.filter(function (h) {
      return (h.roles || []).indexOf(state.roleScope) !== -1;
    });
  }

  function pickChoices(target) {
    const all = U.getHeroes();
    const sameRole = all.filter(function (h) {
      return h.id !== target.id && (h.roles || []).some(function (r) {
        return (target.roles || []).indexOf(r) !== -1;
      });
    });
    const others = all.filter(function (h) {
      return h.id !== target.id && sameRole.indexOf(h) === -1;
    });

    const distractors = [];
    const shuffledSame = U.shuffle(sameRole);
    const sameCount = Math.min(2, shuffledSame.length);
    for (let i = 0; i < sameCount; i++) {
      distractors.push(shuffledSame[i]);
    }
    const remainingPool = U.shuffle(others.concat(shuffledSame.slice(sameCount)));
    for (let i = 0; i < remainingPool.length && distractors.length < 3; i++) {
      distractors.push(remainingPool[i]);
    }
    return U.shuffle([target].concat(distractors));
  }

  function randomCropOrigin() {
    const x = 25 + Math.floor(Math.random() * 51); // 25% ~ 75%
    const y = 15 + Math.floor(Math.random() * 41); // 15% ~ 55%
    return x + "% " + y + "%";
  }

  function startQuiz() {
    const scoped = getScopedPool();
    if (scoped.length < 4) {
      alert("目前篩選的英雄不足 4 位，請改選其他職業。");
      return;
    }
    state.pool = U.shuffle(scoped);
    state.usedIds = {};
    state.qIndex = 0;
    state.score = 0;
    state.correctCount = 0;
    state.answeredCount = 0;
    state.streak = 0;
    state.maxStreak = 0;
    state.mistakes = [];
    state.newBest = false;
    state.view = "playing";
    SFX.playPick();
    prepareQuestion();
  }

  function prepareQuestion() {
    if (state.count !== "endless" && state.qIndex >= state.count) {
      finishQuiz();
      return;
    }
    // Find unused hero; if endless exhausts pool, reshuffle
    let candidate = null;
    for (let i = 0; i < state.pool.length; i++) {
      if (!state.usedIds[state.pool[i].id]) {
        candidate = state.pool[i];
        break;
      }
    }
    if (!candidate) {
      if (state.count === "endless") {
        state.usedIds = {};
        state.pool = U.shuffle(getScopedPool());
        candidate = state.pool[0];
      } else {
        finishQuiz();
        return;
      }
    }
    state.usedIds[candidate.id] = true;
    state.currentHero = candidate;
    state.choices = pickChoices(candidate);
    state.cropOrigin = randomCropOrigin();
    state.hintUsed = false;
    state.answered = false;
    state.selectedHeroId = null;
    render();
  }

  function answerQuestion(chosenId) {
    if (state.answered || state.view !== "playing") return;
    state.answered = true;
    state.selectedHeroId = chosenId;
    state.answeredCount += 1;

    const target = state.currentHero;
    const isCorrect = Number(chosenId) === target.id;
    const modeInfo = getModeInfo(state.mode);

    if (isCorrect) {
      const gained = state.hintUsed ? Math.round(modeInfo.pts * 0.5) : modeInfo.pts;
      state.score += gained;
      state.correctCount += 1;
      state.streak += 1;
      if (state.streak > state.maxStreak) state.maxStreak = state.streak;
      SFX.playCorrect();
    } else {
      const chosen = U.getHeroById(chosenId);
      state.streak = 0;
      state.mistakes.push({
        hero: target,
        chosenName: chosen ? chosen.name : "未知",
      });
      SFX.playWrong();
    }
    render();
  }

  function useHint() {
    if (state.answered || state.hintUsed || state.view !== "playing") return;
    state.hintUsed = true;
    SFX.playClick();
    render();
  }

  function nextQuestion() {
    if (state.view !== "playing" || !state.answered) return;
    if (state.count === "endless") {
      const lastWasWrong = state.mistakes.length > 0 && state.mistakes[state.mistakes.length - 1].hero.id === state.currentHero.id;
      if (lastWasWrong) {
        finishQuiz();
        return;
      }
    }
    state.qIndex += 1;
    SFX.playClick();
    prepareQuestion();
  }

  function finishQuiz() {
    state.view = "summary";
    state.newBest = saveRecord(state.mode, state.score, state.maxStreak);
    SFX.playFanfare();
    render();
  }

  function renderLobby(root) {
    const records = loadRecords();
    const roleOptions = [{ key: "all", label: "全英雄 (" + U.getHeroes().length + ")" }].concat(
      U.ROLE_ORDER.map(function (r) {
        const cnt = U.getHeroes().filter(function (h) { return (h.roles || []).indexOf(r) !== -1; }).length;
        return { key: r, label: r + " (" + cnt + ")" };
      })
    );

    root.innerHTML =
      '<div class="quiz-lobby">' +
        '<div class="card-box">' +
          '<div class="quiz-option-group">' +
            "<h3>1. 選擇圖片難度</h3>" +
            '<div class="mode-cards">' +
              MODES.map(function (m) {
                const sel = state.mode === m.key ? " is-selected" : "";
                return (
                  '<button type="button" class="mode-card' + sel + '" data-quiz-mode="' + m.key + '">' +
                    '<div class="mode-card__title">' + m.label + "</div>" +
                    '<div class="mode-card__sub">' + m.sub + "</div>" +
                    '<span class="mode-card__pts">基礎 ' + m.pts + " 分/題</span>" +
                  "</button>"
                );
              }).join("") +
            "</div>" +
          "</div>" +
          '<div class="quiz-option-group">' +
            "<h3>2. 題數模式</h3>" +
            '<div class="pill-choices">' +
              COUNTS.map(function (c) {
                const sel = state.count === c.key ? " is-selected" : "";
                return '<button type="button" class="pill-choice' + sel + '" data-quiz-count="' + c.key + '">' + c.label + "</button>";
              }).join("") +
            "</div>" +
          "</div>" +
          '<div class="quiz-option-group">' +
            "<h3>3. 職業題庫範圍</h3>" +
            '<div class="pill-choices">' +
              roleOptions
                .map(function (o) {
                  const sel = state.roleScope === o.key ? " is-selected" : "";
                  return '<button type="button" class="pill-choice' + sel + '" data-quiz-role="' + U.escapeHtml(o.key) + '">' + U.escapeHtml(o.label) + "</button>";
                })
                .join("") +
            "</div>" +
          "</div>" +
          '<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;">' +
            '<button type="button" class="btn btn--gold" id="startQuizBtn">▶ 開始測驗</button>' +
            '<span style="font-size:0.82rem;color:var(--text-muted);">小貼士：答題時可按鍵盤 1–4 選擇、Enter/Space 下一題</span>' +
          "</div>" +
        "</div>" +
        '<div class="card-box">' +
          '<h3 style="margin:0 0 14px;color:var(--gold-bright);">🏆 歷史最佳紀錄</h3>' +
          '<div class="quiz-records-list">' +
            MODES.map(function (m) {
              const r = records[m.key] || { bestScore: 0, bestStreak: 0 };
              return (
                '<div class="record-row">' +
                  '<div><div class="record-row__label">' + m.label + '</div><div style="font-size:0.74rem;color:var(--text-muted);">' + m.sub + "</div></div>" +
                  '<div class="record-row__vals">' +
                    "<div>" + r.bestScore + " 分</div>" +
                    '<div style="font-size:0.74rem;color:var(--text-sub);">最長連勝 ' + r.bestStreak + "</div>" +
                  "</div>" +
                "</div>"
              );
            }).join("") +
          "</div>" +
          '<p style="margin:14px 0 0;font-size:0.8rem;color:var(--text-muted);">紀錄儲存於本機瀏覽器，離線關閉重開亦會保留。</p>' +
        "</div>" +
      "</div>";

    root.querySelectorAll("[data-quiz-mode]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.mode = btn.dataset.quizMode;
        SFX.playClick();
        render();
      });
    });
    root.querySelectorAll("[data-quiz-count]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.count = btn.dataset.quizCount === "endless" ? "endless" : Number(btn.dataset.quizCount);
        SFX.playClick();
        render();
      });
    });
    root.querySelectorAll("[data-quiz-role]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.roleScope = btn.dataset.quizRole;
        SFX.playClick();
        render();
      });
    });
    const startBtn = document.getElementById("startQuizBtn");
    if (startBtn) startBtn.addEventListener("click", startQuiz);
  }

  function renderPlaying(root) {
    const hero = state.currentHero;
    const modeInfo = getModeInfo(state.mode);
    const totalLabel = state.count === "endless" ? "∞" : state.count;
    const progressPct = state.count === "endless"
      ? 100
      : Math.min(100, ((state.qIndex + (state.answered ? 1 : 0)) / state.count) * 100);

    const imgClasses = ["quiz-image-card"];
    if (state.mode === "silhouette") imgClasses.push("is-silhouette");
    if (state.mode === "crop") imgClasses.push("is-crop");
    if (state.hintUsed) imgClasses.push("is-hinted");
    if (state.answered) imgClasses.push("is-revealed");

    const originStyle = state.mode === "crop" && !state.answered
      ? ' style="transform-origin:' + state.cropOrigin + ';"'
      : "";

    const hintBadge = state.hintUsed && !state.answered
      ? '<div class="quiz-hint-badge">💡 提示：職業為「' + U.escapeHtml((hero.roles || []).join(" / ")) + "」（得分減半）</div>"
      : "";

    const repSkill = (hero.skills && hero.skills[1]) ? hero.skills[1].name : ((hero.skills && hero.skills[0]) ? hero.skills[0].name : "");
    const revealBanner = state.answered
      ? '<div class="quiz-reveal-banner">' +
          "<div>" +
            '<div class="quiz-reveal-banner__name">' + U.escapeHtml(hero.name) + "</div>" +
            '<div class="quiz-reveal-banner__meta">' +
              U.escapeHtml((hero.roles || []).join(" / ")) +
              (repSkill ? " · 代表技能：" + U.escapeHtml(repSkill) : "") +
            "</div>" +
          "</div>" +
          '<button type="button" class="btn btn--sm btn--ghost" id="quizInspectHeroBtn">查看圖鑑詳情</button>' +
        "</div>"
      : "";

    const choicesHtml = state.choices
      .map(function (ch, idx) {
        const cls = ["quiz-choice-btn"];
        if (state.answered) {
          if (ch.id === hero.id) cls.push("is-correct");
          else if (ch.id === state.selectedHeroId) cls.push("is-wrong");
        }
        return (
          '<button type="button" class="' + cls.join(" ") + '" data-choice-id="' + ch.id + '"' + (state.answered ? " disabled" : "") + ">" +
            '<span class="quiz-choice-btn__key">' + (idx + 1) + "</span>" +
            "<span>" + U.escapeHtml(ch.name) + "</span>" +
          "</button>"
        );
      })
      .join("");

    const isLastEndlessWrong = state.count === "endless" && state.answered && state.selectedHeroId !== hero.id;
    const isLastFinite = state.count !== "endless" && state.answered && state.qIndex + 1 >= state.count;
    const nextLabel = isLastEndlessWrong || isLastFinite ? "查看結算 ▸" : "下一題 ▸";

    root.innerHTML =
      '<div class="quiz-stage">' +
        '<div class="quiz-topbar">' +
          '<div class="quiz-hud-group">' +
            '<div class="hud-stat"><span class="hud-stat__label">題目</span><span class="hud-stat__val">' + (state.qIndex + 1) + " / " + totalLabel + "</span></div>" +
            '<div class="hud-stat"><span class="hud-stat__label">分數</span><span class="hud-stat__val">' + state.score + "</span></div>" +
            '<div class="hud-stat"><span class="hud-stat__label">連勝</span><span class="hud-stat__val">' + state.streak + "</span></div>" +
          "</div>" +
          '<button type="button" class="btn btn--sm btn--ghost" id="quizQuitBtn">返回設定</button>' +
        "</div>" +
        '<div class="quiz-progress-track"><div class="quiz-progress-fill" style="width:' + progressPct + '%"></div></div>' +
        '<div class="' + imgClasses.join(" ") + '">' +
          '<img class="quiz-image-card__img" src="' + U.escapeHtml(hero.splash || hero.avatar) + '" alt="謎題英雄"' + originStyle + ">" +
          hintBadge +
          '<div class="quiz-difficulty-tag">' + modeInfo.diffTag + "</div>" +
          revealBanner +
        "</div>" +
        '<div class="quiz-choices">' + choicesHtml + "</div>" +
        '<div class="quiz-actions-row">' +
          '<button type="button" class="btn btn--ghost" id="quizHintBtn"' + (state.hintUsed || state.answered ? " disabled" : "") + ">" +
            (state.hintUsed ? "✓ 已使用提示" : "💡 使用提示（顯示職業，得分減半）") +
          "</button>" +
          (state.answered
            ? '<button type="button" class="btn btn--gold" id="quizNextBtn">' + nextLabel + "</button>"
            : '<span style="font-size:0.84rem;color:var(--text-muted);">請選出正確的英雄名稱</span>') +
        "</div>" +
      "</div>";

    root.querySelectorAll("[data-choice-id]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        answerQuestion(Number(btn.dataset.choiceId));
      });
    });
    const hintBtn = document.getElementById("quizHintBtn");
    if (hintBtn) hintBtn.addEventListener("click", useHint);
    const nextBtn = document.getElementById("quizNextBtn");
    if (nextBtn) nextBtn.addEventListener("click", nextQuestion);
    const quitBtn = document.getElementById("quizQuitBtn");
    if (quitBtn) {
      quitBtn.addEventListener("click", function () {
        state.view = "lobby";
        SFX.playClick();
        render();
      });
    }
    const inspectBtn = document.getElementById("quizInspectHeroBtn");
    if (inspectBtn) {
      inspectBtn.addEventListener("click", function () {
        U.openHeroDetail(hero.id);
      });
    }
  }

  function renderSummary(root) {
    const acc = state.answeredCount > 0 ? Math.round((state.correctCount / state.answeredCount) * 100) : 0;
    const tier = getTier(acc, state.mode, state.score);
    const modeInfo = getModeInfo(state.mode);

    const mistakesHtml = state.mistakes.length
      ? '<div class="card-box">' +
          '<h3 style="margin:0 0 12px;color:var(--gold-bright);">📝 錯題回顧（點擊查看英雄圖鑑）</h3>' +
          '<div class="mistakes-list">' +
            state.mistakes
              .map(function (m) {
                return (
                  '<button type="button" class="mistake-card" data-mistake-id="' + m.hero.id + '">' +
                    '<img src="' + U.escapeHtml(m.hero.avatar || m.hero.splash) + '" alt="' + U.escapeHtml(m.hero.name) + '">' +
                    "<div>" +
                      '<div class="mistake-card__right">✓ 正確：' + U.escapeHtml(m.hero.name) + "</div>" +
                      '<div class="mistake-card__wrong">✗ 你選：' + U.escapeHtml(m.chosenName) + "</div>" +
                      '<div style="margin-top:4px;display:flex;gap:4px;">' + U.renderRoleBadges(m.hero.roles) + "</div>" +
                    "</div>" +
                  "</button>"
                );
              })
              .join("") +
          "</div>" +
        "</div>"
      : '<div class="card-box" style="text-align:center;color:var(--green);font-weight:800;">🎉 零錯題！你係真正嘅傳說對決大師！</div>';

    root.innerHTML =
      '<div class="quiz-summary">' +
        '<div class="rank-card">' +
          '<div style="font-size:0.86rem;color:var(--text-sub);">' + modeInfo.label + (state.newBest ? " · ✨ 刷新最佳紀錄！" : "") + "</div>" +
          '<div class="rank-card__tier">' + tier + "</div>" +
          '<div style="color:var(--text-sub);font-size:0.9rem;">答對 ' + state.correctCount + " / " + state.answeredCount + " 題</div>" +
          '<div class="rank-stats-grid">' +
            '<div class="rank-stat-box"><div class="rank-stat-box__val">' + state.score + '</div><div class="rank-stat-box__label">總分數</div></div>' +
            '<div class="rank-stat-box"><div class="rank-stat-box__val">' + acc + '%</div><div class="rank-stat-box__label">答對率</div></div>' +
            '<div class="rank-stat-box"><div class="rank-stat-box__val">' + state.maxStreak + '</div><div class="rank-stat-box__label">最高連勝</div></div>' +
          "</div>" +
          '<div style="display:flex;justify-content:center;gap:12px;margin-top:20px;flex-wrap:wrap;">' +
            '<button type="button" class="btn btn--gold" id="quizRetryBtn">↻ 再戰一局</button>' +
            '<button type="button" class="btn btn--ghost" id="quizBackLobbyBtn">變更難度 / 返回大廳</button>' +
          "</div>" +
        "</div>" +
        mistakesHtml +
      "</div>";

    const retryBtn = document.getElementById("quizRetryBtn");
    if (retryBtn) retryBtn.addEventListener("click", startQuiz);
    const backBtn = document.getElementById("quizBackLobbyBtn");
    if (backBtn) {
      backBtn.addEventListener("click", function () {
        state.view = "lobby";
        SFX.playClick();
        render();
      });
    }
    root.querySelectorAll("[data-mistake-id]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        SFX.playClick();
        U.openHeroDetail(Number(btn.dataset.mistakeId));
      });
    });
  }

  function render() {
    const root = document.getElementById("quizRoot");
    if (!root) return;
    if (state.view === "lobby") renderLobby(root);
    else if (state.view === "playing") renderPlaying(root);
    else renderSummary(root);
  }

  function init() {
    render();
    document.addEventListener("keydown", function (e) {
      const panel = document.getElementById("tab-quiz");
      const modal = document.getElementById("heroModalBackdrop");
      if (!panel || !panel.classList.contains("is-active")) return;
      if (modal && !modal.hidden) return;
      if (state.view !== "playing") return;

      if (!state.answered && ["1", "2", "3", "4"].indexOf(e.key) !== -1) {
        const idx = Number(e.key) - 1;
        if (state.choices[idx]) {
          answerQuestion(state.choices[idx].id);
        }
      } else if (state.answered && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        nextQuestion();
      }
    });
  }

  window.AOV_QUIZ = {
    init: init,
  };
})();
