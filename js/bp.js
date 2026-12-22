/* Ranked Ban/Pick (BP) Simulator & Team Composition Analysis */
(function () {
  const U = window.AOV_UTILS;
  const SFX = window.AOV_SFX;

  const FORMATS = {
    "6ban": {
      label: "6 Ban 排位賽",
      banPerSide: 3,
      steps: [
        { team: "blue", type: "ban", slot: 0 },
        { team: "red", type: "ban", slot: 0 },
        { team: "blue", type: "ban", slot: 1 },
        { team: "red", type: "ban", slot: 1 },
        { team: "blue", type: "ban", slot: 2 },
        { team: "red", type: "ban", slot: 2 },
        { team: "blue", type: "pick", slot: 0 },
        { team: "red", type: "pick", slot: 0 },
        { team: "red", type: "pick", slot: 1 },
        { team: "blue", type: "pick", slot: 1 },
        { team: "blue", type: "pick", slot: 2 },
        { team: "red", type: "pick", slot: 2 },
        { team: "red", type: "pick", slot: 3 },
        { team: "blue", type: "pick", slot: 3 },
        { team: "blue", type: "pick", slot: 4 },
        { team: "red", type: "pick", slot: 4 },
      ],
    },
    "10ban": {
      label: "10 Ban 職業賽（GCS）",
      banPerSide: 5,
      steps: [
        // Phase 1 Ban (4)
        { team: "blue", type: "ban", slot: 0 },
        { team: "red", type: "ban", slot: 0 },
        { team: "blue", type: "ban", slot: 1 },
        { team: "red", type: "ban", slot: 1 },
        // Phase 1 Pick (6)
        { team: "blue", type: "pick", slot: 0 },
        { team: "red", type: "pick", slot: 0 },
        { team: "red", type: "pick", slot: 1 },
        { team: "blue", type: "pick", slot: 1 },
        { team: "blue", type: "pick", slot: 2 },
        { team: "red", type: "pick", slot: 2 },
        // Phase 2 Ban (4)
        { team: "red", type: "ban", slot: 2 },
        { team: "blue", type: "ban", slot: 2 },
        { team: "red", type: "ban", slot: 3 },
        { team: "blue", type: "ban", slot: 3 },
        // Phase 2 Extra Ban (make full 5 per side? Standard GCS is 4+4=8 bans; user plan mentions 10 Ban 4+4 and 5 slots. Let's include 5th ban step so all 5 slots are used cleanly)
        { team: "red", type: "ban", slot: 4 },
        { team: "blue", type: "ban", slot: 4 },
        // Phase 2 Pick (4)
        { team: "red", type: "pick", slot: 3 },
        { team: "blue", type: "pick", slot: 3 },
        { team: "blue", type: "pick", slot: 4 },
        { team: "red", type: "pick", slot: 4 },
      ],
    },
  };

  const state = {
    format: "6ban",
    mode: "ai", // ai (user controls blue) | manual
    stepIndex: 0,
    blueBans: [],
    redBans: [],
    bluePicks: [],
    redPicks: [],
    history: [], // array of { team, type, slot, heroId }
    selectedHeroId: null,
    search: "",
    roleFilter: "all",
    aiTimer: null,
  };

  function clearAiTimer() {
    if (state.aiTimer) {
      clearTimeout(state.aiTimer);
      state.aiTimer = null;
    }
  }

  function resetDraft() {
    clearAiTimer();
    const fmt = FORMATS[state.format];
    state.stepIndex = 0;
    state.blueBans = new Array(fmt.banPerSide).fill(null);
    state.redBans = new Array(fmt.banPerSide).fill(null);
    state.bluePicks = new Array(5).fill(null);
    state.redPicks = new Array(5).fill(null);
    state.history = [];
    state.selectedHeroId = null;
    render();
  }

  function currentStep() {
    const steps = FORMATS[state.format].steps;
    return state.stepIndex < steps.length ? steps[state.stepIndex] : null;
  }

  function isAiTurn() {
    const step = currentStep();
    return Boolean(step && state.mode === "ai" && step.team === "red");
  }

  function getUsedMap() {
    const map = {};
    state.blueBans.forEach(function (id) { if (id != null) map[id] = "ban"; });
    state.redBans.forEach(function (id) { if (id != null) map[id] = "ban"; });
    state.bluePicks.forEach(function (id) { if (id != null) map[id] = "blue"; });
    state.redPicks.forEach(function (id) { if (id != null) map[id] = "red"; });
    return map;
  }

  function getAvailableHeroes() {
    const used = getUsedMap();
    return U.getHeroes().filter(function (h) { return !used[h.id]; });
  }

  function applyAction(heroId) {
    const step = currentStep();
    if (!step) return;
    const used = getUsedMap();
    if (used[heroId]) return;

    if (step.team === "blue") {
      if (step.type === "ban") state.blueBans[step.slot] = heroId;
      else state.bluePicks[step.slot] = heroId;
    } else {
      if (step.type === "ban") state.redBans[step.slot] = heroId;
      else state.redPicks[step.slot] = heroId;
    }

    state.history.push({
      team: step.team,
      type: step.type,
      slot: step.slot,
      heroId: heroId,
    });
    state.stepIndex += 1;
    state.selectedHeroId = null;

    if (step.type === "ban") SFX.playBan();
    else SFX.playPick();

    if (!currentStep()) {
      setTimeout(function () { SFX.playFanfare(); }, 180);
    }

    render();
    maybeScheduleAi();
  }

  function undoAction() {
    clearAiTimer();
    if (!state.history.length) return;
    const popOne = function () {
      const last = state.history.pop();
      if (!last) return;
      state.stepIndex = Math.max(0, state.stepIndex - 1);
      if (last.team === "blue") {
        if (last.type === "ban") state.blueBans[last.slot] = null;
        else state.bluePicks[last.slot] = null;
      } else {
        if (last.type === "ban") state.redBans[last.slot] = null;
        else state.redPicks[last.slot] = null;
      }
    };

    popOne();
    // In AI mode, keep undoing until it's blue's turn again (or empty)
    if (state.mode === "ai") {
      while (state.history.length > 0 && currentStep() && currentStep().team === "red") {
        popOne();
      }
    }
    state.selectedHeroId = null;
    SFX.playClick();
    render();
  }

  function pickAiHero() {
    const step = currentStep();
    const avail = getAvailableHeroes();
    if (!step || !avail.length) return null;

    if (step.type === "ban") {
      // Ban among high attack/skill heroes with some randomness
      const ranked = avail.slice().sort(function (a, b) {
        const as = (a.stats.attack || 0) + (a.stats.skill || 0);
        const bs = (b.stats.attack || 0) + (b.stats.skill || 0);
        return bs - as;
      });
      const topSlice = ranked.slice(0, Math.min(20, ranked.length));
      return topSlice[Math.floor(Math.random() * topSlice.length)];
    }

    // Pick: prioritize missing core roles on red team
    const redHeroes = state.redPicks.filter(function (id) { return id != null; }).map(U.getHeroById).filter(Boolean);
    const coveredRoles = {};
    redHeroes.forEach(function (h) {
      (h.roles || []).forEach(function (r) { coveredRoles[r] = true; });
    });

    const corePriority = ["射手", "法師", "坦克", "輔助", "戰士", "刺客"];
    const needed = corePriority.filter(function (r) { return !coveredRoles[r]; });
    for (let i = 0; i < needed.length; i++) {
      const targetRole = needed[i];
      const matches = avail.filter(function (h) { return (h.roles || []).indexOf(targetRole) !== -1; });
      if (matches.length) {
        return matches[Math.floor(Math.random() * matches.length)];
      }
    }
    return avail[Math.floor(Math.random() * avail.length)];
  }

  function maybeScheduleAi() {
    clearAiTimer();
    if (!isAiTurn()) return;
    state.aiTimer = setTimeout(function () {
      state.aiTimer = null;
      if (!isAiTurn()) return;
      const choice = pickAiHero();
      if (choice) applyAction(choice.id);
    }, 450);
  }

  function analyzeTeam(pickIds) {
    const heroes = pickIds.filter(function (id) { return id != null; }).map(U.getHeroById).filter(Boolean);
    const count = heroes.length;
    const hasRole = function (role) {
      return heroes.some(function (h) { return (h.roles || []).indexOf(role) !== -1; });
    };

    const frontline = heroes.some(function (h) {
      const r = h.roles || [];
      return r.indexOf("坦克") !== -1 || (r.indexOf("戰士") !== -1 && (h.stats.survival || 0) >= 5.5);
    });
    const physical = hasRole("射手") || hasRole("戰士");
    const magic = hasRole("法師");
    const diver = heroes.some(function (h) {
      const r = h.roles || [];
      return r.indexOf("刺客") !== -1 || (r.indexOf("戰士") !== -1 && (h.stats.attack || 0) >= 5.5);
    });
    const support = hasRole("輔助") || hasRole("坦克");

    const checks = [
      { label: "前排承傷", ok: frontline },
      { label: "物理持續輸出", ok: physical },
      { label: "魔法 / 技能輸出", ok: magic },
      { label: "突進 / 收割", ok: diver },
      { label: "輔助 / 開團保護", ok: support },
    ];
    const okCount = checks.filter(function (c) { return c.ok; }).length;

    const avg = function (key) {
      if (!count) return 0;
      const sum = heroes.reduce(function (acc, h) { return acc + ((h.stats && h.stats[key]) || 0); }, 0);
      return Number((sum / count).toFixed(1));
    };

    const stats = {
      survival: avg("survival"),
      attack: avg("attack"),
      skill: avg("skill"),
      difficulty: avg("difficulty"),
    };

    let grade = "—";
    let gradeCls = "grade-dash";
    if (count > 0) {
      if (okCount === 5 && count >= 4) { grade = "S"; gradeCls = "grade-S"; }
      else if (okCount >= 4) { grade = "A"; gradeCls = "grade-A"; }
      else if (okCount >= 3) { grade = "B"; gradeCls = "grade-B"; }
      else { grade = "C"; gradeCls = "grade-C"; }
    }

    const notes = [];
    if (count === 0) {
      notes.push("尚未選角，選角後將即時評估陣容。");
    } else {
      if (!frontline) notes.push("缺少坦克或高生存戰士，團戰容錯率偏低。");
      if (!magic) notes.push("缺乏法師魔法輸出，後期易被敵方物防裝克制。");
      if (!physical) notes.push("缺乏物理輸出點，拆塔與打龍速度可能偏慢。");
      if (!diver) notes.push("缺少刺客/突進位，較難威脅敵方後排核心。");
      if (!support) notes.push("缺少輔助/開團控制，視野與保排壓力較大。");
      if (stats.difficulty >= 6.0) notes.push("整體操作難度偏高，需要隊友默契配合。");
      if (count === 5 && okCount === 5 && notes.length === 0) {
        notes.push("陣容結構非常均衡，攻守兼備！");
      }
    }

    return {
      count: count,
      checks: checks,
      stats: stats,
      grade: grade,
      gradeCls: gradeCls,
      notes: notes,
    };
  }

  function renderSide(team, bans, picks, step) {
    const isBlue = team === "blue";
    const fmt = FORMATS[state.format];
    const sideName = isBlue ? "藍方（先手）" : "紅方（後手）";
    const teamTag = isBlue && state.mode === "ai" ? "玩家" : (!isBlue && state.mode === "ai" ? "AI" : "手動");

    const bansHtml = bans
      .map(function (hid, idx) {
        const active = step && step.team === team && step.type === "ban" && step.slot === idx;
        if (hid == null) {
          return '<div class="bp-ban-slot' + (active ? " is-active" : "") + '">BAN ' + (idx + 1) + "</div>";
        }
        const h = U.getHeroById(hid);
        return (
          '<div class="bp-ban-slot" title="禁用：' + U.escapeHtml(h ? h.name : "") + '">' +
            (h ? '<img src="' + U.escapeHtml(h.avatar || h.splash) + '" alt="' + U.escapeHtml(h.name) + '">' : "") +
            '<span class="bp-ban-slot__x">✕</span>' +
          "</div>"
        );
      })
      .join("");

    const picksHtml = picks
      .map(function (hid, idx) {
        const active = step && step.team === team && step.type === "pick" && step.slot === idx;
        const activeCls = active ? (isBlue ? " is-active-blue" : " is-active-red") : "";
        if (hid == null) {
          return (
            '<div class="bp-pick-slot' + activeCls + '">' +
              '<div class="bp-pick-slot__placeholder">' + (idx + 1) + "F</div>" +
              '<div class="bp-pick-slot__info"><div class="bp-pick-slot__name" style="color:var(--text-muted);">' +
                (active ? "等待選擇..." : "未選角") +
              "</div></div>" +
            "</div>"
          );
        }
        const h = U.getHeroById(hid);
        return (
          '<div class="bp-pick-slot' + activeCls + '">' +
            '<img class="bp-pick-slot__avatar" src="' + U.escapeHtml(h.avatar || h.splash) + '" alt="' + U.escapeHtml(h.name) + '">' +
            '<div class="bp-pick-slot__info">' +
              '<div class="bp-pick-slot__name">' + U.escapeHtml(h.name) + "</div>" +
              '<div class="bp-pick-slot__roles">' + U.renderRoleBadges(h.roles) + "</div>" +
            "</div>" +
            '<button type="button" class="bp-pick-slot__detail-btn" data-bp-detail="' + h.id + '" title="查看詳情">詳情</button>' +
          "</div>"
        );
      })
      .join("");

    return (
      '<aside class="bp-side bp-side--' + team + '">' +
        '<div class="bp-side__header">' +
          '<span class="bp-side__title">' + sideName + "</span>" +
          '<span class="badge-pill badge-pill--subtle">' + teamTag + "</span>" +
        "</div>" +
        '<div class="bp-ban-label">禁用區（BAN）</div>' +
        '<div class="bp-bans-row' + (fmt.banPerSide === 3 ? " is-3" : "") + '">' + bansHtml + "</div>" +
        '<div class="bp-ban-label">選角區（PICK）</div>' +
        '<div class="bp-picks-list">' + picksHtml + "</div>" +
      "</aside>"
    );
  }

  function renderCompareRow(label, blueVal, redVal) {
    const total = blueVal + redVal;
    const bluePct = total > 0 ? Math.round((blueVal / total) * 100) : 50;
    const redPct = total > 0 ? 100 - bluePct : 50;
    return (
      "<div>" +
        '<div class="compare-row__head">' +
          '<span class="compare-row__blue">' + blueVal.toFixed(1) + (blueVal > redVal ? " ◀" : "") + "</span>" +
          '<span class="compare-row__label">' + label + "</span>" +
          '<span class="compare-row__red">' + (redVal > blueVal ? "▶ " : "") + redVal.toFixed(1) + "</span>" +
        "</div>" +
        '<div class="compare-bar">' +
          '<div class="compare-bar__blue" style="width:' + bluePct + '%"></div>' +
          '<div class="compare-bar__red" style="width:' + redPct + '%"></div>' +
        "</div>" +
      "</div>"
    );
  }

  function renderAnalysis() {
    const blue = analyzeTeam(state.bluePicks);
    const red = analyzeTeam(state.redPicks);
    const isDone = !currentStep();

    const renderCard = function (team, label, data) {
      return (
        '<div class="team-analysis-card team-analysis-card--' + team + '">' +
          '<div class="team-analysis-card__head">' +
            '<strong>' + label + "（" + data.count + "/5）</strong>" +
            '<span class="grade-badge ' + data.gradeCls + '">' + data.grade + "</span>" +
          "</div>" +
          '<ul class="check-list">' +
            data.checks
              .map(function (c) {
                return (
                  "<li><span>" + c.label + '</span><span class="' + (c.ok ? "check-ok" : "check-warn") + '">' +
                    (c.ok ? "✓ 已具備" : "⚠ 缺乏") +
                  "</span></li>"
                );
              })
              .join("") +
          "</ul>" +
          '<ul class="team-notes">' +
            data.notes.map(function (n) { return "<li>" + U.escapeHtml(n) + "</li>"; }).join("") +
          "</ul>" +
        "</div>"
      );
    };

    return (
      '<section class="bp-analysis">' +
        '<h3 class="bp-analysis__title">' +
          "<span>📊 " + (isDone ? "最終陣容定位與對陣分析報告" : "即時陣容定位分析") + "</span>" +
          (isDone ? '<span class="badge-pill">BP 已完成</span>' : '<span class="badge-pill badge-pill--subtle">隨選角即時更新</span>') +
        "</h3>" +
        '<div class="bp-analysis-grid">' +
          renderCard("blue", "藍方陣容評級", blue) +
          '<div class="compare-card">' +
            '<div style="text-align:center;font-size:0.84rem;font-weight:800;color:var(--gold-bright);">藍紅雙方平均屬性對比</div>' +
            renderCompareRow("平均生存能力", blue.stats.survival, red.stats.survival) +
            renderCompareRow("平均攻擊傷害", blue.stats.attack, red.stats.attack) +
            renderCompareRow("平均技能效果", blue.stats.skill, red.stats.skill) +
            renderCompareRow("平均上手難度", blue.stats.difficulty, red.stats.difficulty) +
          "</div>" +
          renderCard("red", "紅方陣容評級", red) +
        "</div>" +
      "</section>"
    );
  }

  function render() {
    const root = document.getElementById("bpRoot");
    if (!root) return;
    const fmt = FORMATS[state.format];
    const step = currentStep();
    const totalSteps = fmt.steps.length;
    const used = getUsedMap();
    const aiTurn = isAiTurn();

    let bannerCls = "is-done";
    let bannerTitle = "🎉 BP 模擬完成！請查看下方陣容對陣分析報告";
    let bannerSub = "你可隨時按「重設本局」再開新局，或按「撤銷」微調最後一手。";
    if (step) {
      bannerCls = step.team === "blue" ? "is-blue" : "is-red";
      const teamText = step.team === "blue" ? "藍方" : "紅方";
      const actText = step.type === "ban" ? "禁用英雄（BAN）" : "選擇英雄（PICK）";
      bannerTitle = "第 " + (state.stepIndex + 1) + " / " + totalSteps + " 步 · " + teamText + actText;
      bannerSub = aiTurn
        ? "AI 正在思考紅方決策中..."
        : "單擊英雄預選再按鎖定，或雙擊頭像直接鎖定";
    }

    const q = state.search.trim().toLowerCase();
    const poolHeroes = U.getHeroes().filter(function (h) {
      if (state.roleFilter !== "all" && (h.roles || []).indexOf(state.roleFilter) === -1) return false;
      if (q && h.name.toLowerCase().indexOf(q) === -1) return false;
      return true;
    });

    const poolGridHtml = poolHeroes
      .map(function (h) {
        const status = used[h.id];
        const cls = ["bp-hero-btn"];
        let stamp = "";
        if (status === "ban") {
          cls.push("is-banned");
          stamp = '<span class="bp-hero-btn__stamp stamp-ban">BAN</span>';
        } else if (status === "blue") {
          cls.push("is-picked-blue");
          stamp = '<span class="bp-hero-btn__stamp stamp-blue">藍方</span>';
        } else if (status === "red") {
          cls.push("is-picked-red");
          stamp = '<span class="bp-hero-btn__stamp stamp-red">紅方</span>';
        } else if (state.selectedHeroId === h.id) {
          cls.push("is-selected");
        }
        const disabled = Boolean(status || !step || aiTurn);
        return (
          '<button type="button" class="' + cls.join(" ") + '" data-bp-hero="' + h.id + '"' + (disabled ? " disabled" : "") + ' title="' + U.escapeHtml(h.name + "（" + (h.roles || []).join("/") + "）") + '">' +
            '<img src="' + U.escapeHtml(h.avatar || h.splash) + '" alt="' + U.escapeHtml(h.name) + '" loading="lazy">' +
            stamp +
            '<span class="bp-hero-btn__name">' + U.escapeHtml(h.name) + "</span>" +
          "</button>"
        );
      })
      .join("");

    const selectedHero = state.selectedHeroId != null ? U.getHeroById(state.selectedHeroId) : null;
    const confirmLabel = step
      ? (step.type === "ban" ? "鎖定禁用 (BAN)" : "鎖定選擇 (PICK)")
      : "已完成";
    const confirmCls = step && step.type === "ban"
      ? "btn--red"
      : (step && step.team === "blue" ? "btn--blue" : "btn--red");

    const roleTabs = [{ key: "all", label: "全部" }].concat(
      U.ROLE_ORDER.map(function (r) { return { key: r, label: r }; })
    );

    root.innerHTML =
      '<div class="bp-controls">' +
        '<div class="bp-control-group">' +
          '<button type="button" class="pill-choice' + (state.format === "6ban" ? " is-selected" : "") + '" data-bp-format="6ban">6 Ban 排位賽</button>' +
          '<button type="button" class="pill-choice' + (state.format === "10ban" ? " is-selected" : "") + '" data-bp-format="10ban">10 Ban 職業賽（GCS）</button>' +
        "</div>" +
        '<div class="bp-control-group">' +
          '<button type="button" class="pill-choice' + (state.mode === "ai" ? " is-selected" : "") + '" data-bp-mode="ai">🤖 對戰 AI（控藍方）</button>' +
          '<button type="button" class="pill-choice' + (state.mode === "manual" ? " is-selected" : "") + '" data-bp-mode="manual">👥 自由雙邊模擬</button>' +
        "</div>" +
        '<div class="bp-control-group">' +
          '<button type="button" class="btn btn--sm btn--ghost" id="bpUndoBtn"' + (!state.history.length ? " disabled" : "") + ">↩ 撤銷</button>" +
          '<button type="button" class="btn btn--sm btn--ghost" id="bpRandomBtn"' + (!step || aiTurn ? " disabled" : "") + ">🎲 隨機選</button>" +
          '<button type="button" class="btn btn--sm btn--gold" id="bpResetBtn">↻ 重設本局</button>' +
        "</div>" +
      "</div>" +
      '<div class="bp-turn-banner ' + bannerCls + '">' +
        '<div><div class="bp-turn-banner__title">' + bannerTitle + '</div><div class="bp-turn-banner__sub">' + bannerSub + "</div></div>" +
        '<span class="badge-pill badge-pill--subtle">' + fmt.label + "</span>" +
      "</div>" +
      '<div class="bp-stage">' +
        renderSide("blue", state.blueBans, state.bluePicks, step) +
        '<div class="bp-pool">' +
          '<div class="bp-pool-toolbar">' +
            '<input type="search" id="bpSearchInput" placeholder="搜尋英雄名稱..." value="' + U.escapeHtml(state.search) + '">' +
          "</div>" +
          '<div class="bp-pool-roles">' +
            roleTabs
              .map(function (t) {
                return '<button type="button" class="filter-chip' + (state.roleFilter === t.key ? " is-active" : "") + '" data-bp-role="' + t.key + '" style="padding:4px 10px;font-size:0.78rem;">' + t.label + "</button>";
              })
              .join("") +
          "</div>" +
          '<div class="bp-pool-grid">' + poolGridHtml + "</div>" +
          '<div class="bp-confirm-bar">' +
            '<div class="bp-selected-preview">' +
              (selectedHero
                ? '<img src="' + U.escapeHtml(selectedHero.avatar || selectedHero.splash) + '" alt="' + U.escapeHtml(selectedHero.name) + '"><div><strong>' + U.escapeHtml(selectedHero.name) + '</strong><div style="display:flex;gap:4px;margin-top:2px;">' + U.renderRoleBadges(selectedHero.roles) + "</div></div>"
                : '<span style="color:var(--text-muted);">尚未預選英雄</span>') +
            "</div>" +
            '<button type="button" class="btn ' + confirmCls + '" id="bpConfirmBtn"' + (!selectedHero || !step || aiTurn ? " disabled" : "") + ">" + confirmLabel + "</button>" +
          "</div>" +
        "</div>" +
        renderSide("red", state.redBans, state.redPicks, step) +
      "</div>" +
      renderAnalysis();

    // Bind events
    root.querySelectorAll("[data-bp-format]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (state.format === btn.dataset.bpFormat) return;
        state.format = btn.dataset.bpFormat;
        SFX.playClick();
        resetDraft();
      });
    });

    root.querySelectorAll("[data-bp-mode]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (state.mode === btn.dataset.bpMode) return;
        state.mode = btn.dataset.bpMode;
        SFX.playClick();
        render();
        maybeScheduleAi();
      });
    });

    const undoBtn = document.getElementById("bpUndoBtn");
    if (undoBtn) undoBtn.addEventListener("click", undoAction);
    const resetBtn = document.getElementById("bpResetBtn");
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        SFX.playClick();
        resetDraft();
      });
    }
    const randomBtn = document.getElementById("bpRandomBtn");
    if (randomBtn) {
      randomBtn.addEventListener("click", function () {
        if (!step || aiTurn) return;
        const avail = getAvailableHeroes();
        if (!avail.length) return;
        const pick = avail[Math.floor(Math.random() * avail.length)];
        applyAction(pick.id);
      });
    }

    const searchInput = document.getElementById("bpSearchInput");
    if (searchInput) {
      searchInput.addEventListener("input", function () {
        const pos = searchInput.selectionStart;
        state.search = searchInput.value;
        render();
        const nextInput = document.getElementById("bpSearchInput");
        if (nextInput) {
          nextInput.focus();
          try { nextInput.setSelectionRange(pos, pos); } catch (e) {}
        }
      });
    }

    root.querySelectorAll("[data-bp-role]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.roleFilter = btn.dataset.bpRole;
        SFX.playClick();
        render();
      });
    });

    root.querySelectorAll("[data-bp-hero]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.selectedHeroId = Number(btn.dataset.bpHero);
        SFX.playClick();
        render();
      });
      btn.addEventListener("dblclick", function () {
        const hid = Number(btn.dataset.bpHero);
        if (!used[hid] && currentStep() && !isAiTurn()) {
          applyAction(hid);
        }
      });
    });

    const confirmBtn = document.getElementById("bpConfirmBtn");
    if (confirmBtn) {
      confirmBtn.addEventListener("click", function () {
        if (state.selectedHeroId != null && currentStep() && !isAiTurn()) {
          applyAction(state.selectedHeroId);
        }
      });
    }

    root.querySelectorAll("[data-bp-detail]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        SFX.playClick();
        U.openHeroDetail(Number(btn.dataset.bpDetail));
      });
    });
  }

  function init() {
    resetDraft();
  }

  window.AOV_BP = {
    init: init,
  };
})();
