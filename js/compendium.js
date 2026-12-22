/* Compendium (英雄圖鑑) & Hero Detail Modal */
(function () {
  const U = window.AOV_UTILS;
  const SFX = window.AOV_SFX;

  const state = {
    search: "",
    role: "all",
    sort: "id",
    filtered: [],
    modalList: [],
    modalIndex: -1,
  };

  function getFilteredHeroes() {
    const q = state.search.trim().toLowerCase();
    const list = U.getHeroes().filter(function (h) {
      if (state.role !== "all" && (h.roles || []).indexOf(state.role) === -1) {
        return false;
      }
      if (!q) return true;
      if (h.name.toLowerCase().indexOf(q) !== -1) return true;
      if ((h.roles || []).some(function (r) { return r.toLowerCase().indexOf(q) !== -1; })) return true;
      if ((h.skills || []).some(function (s) { return (s.name || "").toLowerCase().indexOf(q) !== -1; })) return true;
      return false;
    });

    const sortKey = state.sort;
    list.sort(function (a, b) {
      if (sortKey === "id") return a.id - b.id;
      if (sortKey === "name") return a.name.localeCompare(b.name, "zh-Hant");
      const av = (a.stats && a.stats[sortKey]) || 0;
      const bv = (b.stats && b.stats[sortKey]) || 0;
      if (bv !== av) return bv - av;
      return a.id - b.id;
    });

    return list;
  }

  function renderRoleFilters() {
    const container = document.getElementById("compendiumRoleFilters");
    if (!container) return;
    const heroes = U.getHeroes();
    const counts = { all: heroes.length };
    U.ROLE_ORDER.forEach(function (r) { counts[r] = 0; });
    heroes.forEach(function (h) {
      (h.roles || []).forEach(function (r) {
        if (counts[r] !== undefined) counts[r] += 1;
      });
    });

    const items = [{ key: "all", label: "全部" }].concat(
      U.ROLE_ORDER.map(function (r) { return { key: r, label: r }; })
    );

    container.innerHTML = items
      .map(function (item) {
        const active = state.role === item.key ? " is-active" : "";
        return (
          '<button type="button" class="filter-chip' + active + '" data-role-filter="' + U.escapeHtml(item.key) + '">' +
            U.escapeHtml(item.label) +
            '<span class="filter-chip__count">' + counts[item.key] + "</span>" +
          "</button>"
        );
      })
      .join("");

    container.querySelectorAll(".filter-chip").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.role = btn.dataset.roleFilter;
        SFX.playClick();
        renderRoleFilters();
        renderGrid();
      });
    });
  }

  function renderMiniStat(label, value, cls) {
    const pct = Math.max(0, Math.min(100, (Number(value) || 0) * 10));
    return (
      '<div class="mini-stat">' +
        "<span>" + label + "</span>" +
        '<div class="mini-stat__bar"><div class="mini-stat__fill ' + cls + '" style="width:' + pct + '%"></div></div>' +
      "</div>"
    );
  }

  function renderGrid() {
    const grid = document.getElementById("heroGrid");
    const summary = document.getElementById("compendiumResultSummary");
    if (!grid) return;

    state.filtered = getFilteredHeroes();
    if (summary) {
      summary.textContent = "顯示 " + state.filtered.length + " / " + U.getHeroes().length + " 位英雄";
    }

    if (!state.filtered.length) {
      grid.innerHTML = '<div class="empty-state">找不到符合條件的英雄，試下改換關鍵字或篩選職業。</div>';
      return;
    }

    grid.innerHTML = state.filtered
      .map(function (h) {
        const st = h.stats || {};
        const audioDot = h.audio ? '<span class="hero-card__audio-dot" title="附語音">🔊</span>' : "";
        return (
          '<button type="button" class="hero-card" data-hero-id="' + h.id + '">' +
            '<div class="hero-card__img-wrap">' +
              '<img src="' + U.escapeHtml(h.avatar || h.splash) + '" alt="' + U.escapeHtml(h.name) + '" loading="lazy">' +
              '<span class="hero-card__id">#' + h.id + "</span>" +
              audioDot +
            "</div>" +
            '<div class="hero-card__body">' +
              '<div class="hero-card__name">' + U.escapeHtml(h.name) + "</div>" +
              '<div class="hero-card__roles">' + U.renderRoleBadges(h.roles) + "</div>" +
              '<div class="hero-card__mini-stats">' +
                renderMiniStat("生", st.survival, "fill-survival") +
                renderMiniStat("攻", st.attack, "fill-attack") +
                renderMiniStat("技", st.skill, "fill-skill") +
                renderMiniStat("難", st.difficulty, "fill-difficulty") +
              "</div>" +
            "</div>" +
          "</button>"
        );
      })
      .join("");

    grid.querySelectorAll(".hero-card").forEach(function (card) {
      card.addEventListener("click", function () {
        SFX.playClick();
        openModal(Number(card.dataset.heroId), state.filtered);
      });
    });
  }

  function buildRadarSvg(stats) {
    const cx = 110;
    const cy = 110;
    const maxR = 72;
    const vals = [
      Math.max(0.5, Math.min(10, Number(stats.survival) || 0)),
      Math.max(0.5, Math.min(10, Number(stats.attack) || 0)),
      Math.max(0.5, Math.min(10, Number(stats.skill) || 0)),
      Math.max(0.5, Math.min(10, Number(stats.difficulty) || 0)),
    ];
    // Top: survival, Right: attack, Bottom: skill, Left: difficulty
    const dirs = [
      [0, -1, "生存"],
      [1, 0, "攻擊"],
      [0, 1, "技能"],
      [-1, 0, "難度"],
    ];

    function diamondPoints(scale) {
      return dirs
        .map(function (d) {
          return (cx + d[0] * maxR * scale).toFixed(1) + "," + (cy + d[1] * maxR * scale).toFixed(1);
        })
        .join(" ");
    }

    const dataPts = dirs
      .map(function (d, i) {
        const s = vals[i] / 10;
        return (cx + d[0] * maxR * s).toFixed(1) + "," + (cy + d[1] * maxR * s).toFixed(1);
      })
      .join(" ");

    const rings = [0.25, 0.5, 0.75, 1]
      .map(function (sc) {
        return '<polygon points="' + diamondPoints(sc) + '" fill="none" stroke="rgba(148,163,184,0.22)" stroke-width="1"/>';
      })
      .join("");

    const axes = dirs
      .map(function (d) {
        return (
          '<line x1="' + cx + '" y1="' + cy + '" x2="' + (cx + d[0] * maxR) + '" y2="' + (cy + d[1] * maxR) + '" stroke="rgba(148,163,184,0.25)" stroke-width="1"/>'
        );
      })
      .join("");

    const dots = dirs
      .map(function (d, i) {
        const s = vals[i] / 10;
        return '<circle cx="' + (cx + d[0] * maxR * s).toFixed(1) + '" cy="' + (cy + d[1] * maxR * s).toFixed(1) + '" r="4" fill="#f5d782" stroke="#0b1120" stroke-width="1.5"/>';
      })
      .join("");

    const labels = [
      { x: cx, y: cy - maxR - 14, anchor: "middle", text: "生存 " + (stats.survival || 0) },
      { x: cx + maxR + 10, y: cy + 4, anchor: "start", text: "攻擊 " + (stats.attack || 0) },
      { x: cx, y: cy + maxR + 22, anchor: "middle", text: "技能 " + (stats.skill || 0) },
      { x: cx - maxR - 10, y: cy + 4, anchor: "end", text: "難度 " + (stats.difficulty || 0) },
    ]
      .map(function (l) {
        return '<text x="' + l.x + '" y="' + l.y + '" text-anchor="' + l.anchor + '" fill="#cbd5e1" font-size="11" font-weight="700">' + l.text + "</text>";
      })
      .join("");

    return (
      '<svg viewBox="-26 0 272 220" width="236" height="196" role="img" aria-label="英雄四維能力雷達圖">' +
        rings +
        axes +
        '<polygon points="' + dataPts + '" fill="rgba(212,175,55,0.28)" stroke="#f5d782" stroke-width="2"/>' +
        dots +
        labels +
      "</svg>"
    );
  }

  function skillSlotLabel(index, total) {
    if (index === 0) return "被動";
    if (index === 1) return "一技";
    if (index === 2) return "二技";
    if (index === 3 && total === 4) return "大招";
    if (index === 3) return "三技";
    if (index === 4 && total === 5) return "大招";
    return "技能 " + index;
  }

  function speakHeroSummary(hero) {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const roleText = (hero.roles || []).join("與");
    const skillNames = (hero.skills || []).map(function (s) { return s.name; }).filter(Boolean).join("、");
    const utter = new SpeechSynthesisUtterance(
      hero.name + "，定位為" + roleText + "。技能包含：" + skillNames + "。"
    );
    utter.lang = "zh-TW";
    utter.rate = 1.02;
    window.speechSynthesis.speak(utter);
  }

  function renderModalHero(hero) {
    const content = document.getElementById("heroModalContent");
    if (!content) return;
    const st = hero.stats || {};
    const statRows = [
      { label: "生存能力", val: st.survival || 0, cls: "fill-survival" },
      { label: "攻擊傷害", val: st.attack || 0, cls: "fill-attack" },
      { label: "技能效果", val: st.skill || 0, cls: "fill-skill" },
      { label: "上手難度", val: st.difficulty || 0, cls: "fill-difficulty" },
    ]
      .map(function (r) {
        const pct = Math.max(0, Math.min(100, Number(r.val) * 10));
        return (
          '<div class="stat-row">' +
            '<span class="stat-row__label">' + r.label + "</span>" +
            '<div class="stat-row__track"><div class="stat-row__fill ' + r.cls + '" style="width:' + pct + '%"></div></div>' +
            '<span class="stat-row__val">' + Number(r.val).toFixed(1) + "</span>" +
          "</div>"
        );
      })
      .join("");

    const audioHtml = hero.audio
      ? '<div class="modal-audio-box">' +
          "<strong>🎙️ 官網英雄語音</strong>" +
          '<audio controls preload="none" src="' + U.escapeHtml(hero.audio) + '"></audio>' +
        "</div>"
      : "";

    const canTts = "speechSynthesis" in window;
    const ttsBtn = canTts
      ? '<button type="button" class="btn btn--sm btn--ghost" id="modalTtsBtn">🗣️ 朗讀英雄簡介</button>'
      : "";

    const skills = hero.skills || [];
    const skillsHtml = skills.length
      ? skills
          .map(function (s, idx) {
            const iconHtml = s.icon
              ? '<img src="' + U.escapeHtml(s.icon) + '" alt="' + U.escapeHtml(s.name) + '" loading="lazy">'
              : '<div class="skill-item__icon-fallback">' + U.escapeHtml((s.name || "技").slice(0, 1)) + "</div>";
            return (
              '<div class="skill-item">' +
                '<div class="skill-item__icon-wrap">' + iconHtml + "</div>" +
                "<div>" +
                  '<div class="skill-item__header">' +
                    '<span class="skill-slot-tag">' + skillSlotLabel(idx, skills.length) + "</span>" +
                    '<span class="skill-item__name">' + U.escapeHtml(s.name) + "</span>" +
                  "</div>" +
                  '<p class="skill-item__desc">' + U.formatSkillDesc(s.description) + "</p>" +
                "</div>" +
              "</div>"
            );
          })
          .join("")
      : '<div class="empty-state">官網暫未提供此英雄技能詳情。</div>';

    content.innerHTML =
      '<div class="modal-hero-banner">' +
        '<img src="' + U.escapeHtml(hero.splash || hero.avatar) + '" alt="' + U.escapeHtml(hero.name) + '">' +
        '<div class="modal-hero-overlay">' +
          '<div class="modal-hero-title-group">' +
            '<img class="modal-hero-avatar" src="' + U.escapeHtml(hero.avatar || hero.splash) + '" alt="' + U.escapeHtml(hero.name) + '">' +
            "<div>" +
              '<h2 class="modal-hero-name" id="heroModalTitle">' + U.escapeHtml(hero.name) + "</h2>" +
              '<div class="modal-hero-meta">' +
                '<span class="badge-pill badge-pill--subtle">#' + hero.id + "</span>" +
                U.renderRoleBadges(hero.roles) +
              "</div>" +
            "</div>" +
          "</div>" +
          '<div class="modal-hero-links">' +
            ttsBtn +
            (hero.officialUrl
              ? '<a class="modal-official-link" href="' + U.escapeHtml(hero.officialUrl) + '" target="_blank" rel="noopener noreferrer">官網頁面 ↗</a>'
              : "") +
          "</div>" +
        "</div>" +
      "</div>" +
      '<div class="modal-body">' +
        audioHtml +
        '<div class="modal-stats-grid">' +
          '<div class="radar-wrap">' + buildRadarSvg(st) + "</div>" +
          '<div class="stat-bars">' + statRows + "</div>" +
        "</div>" +
        "<div>" +
          '<h3 class="modal-section-heading"><span>⚔ 技能介紹</span><span class="badge-pill badge-pill--subtle">' + skills.length + " 項技能</span></h3>" +
          '<div class="skills-list">' + skillsHtml + "</div>" +
        "</div>" +
      "</div>";

    const ttsEl = document.getElementById("modalTtsBtn");
    if (ttsEl) {
      ttsEl.addEventListener("click", function () {
        speakHeroSummary(hero);
      });
    }

    const prevBtn = document.getElementById("heroModalPrev");
    const nextBtn = document.getElementById("heroModalNext");
    const showNav = state.modalList.length > 1;
    if (prevBtn) prevBtn.style.display = showNav ? "inline-flex" : "none";
    if (nextBtn) nextBtn.style.display = showNav ? "inline-flex" : "none";
  }

  function openModal(heroId, contextList) {
    const backdrop = document.getElementById("heroModalBackdrop");
    if (!backdrop) return;
    const list = Array.isArray(contextList) && contextList.length ? contextList : U.getHeroes();
    state.modalList = list;
    let idx = list.findIndex(function (h) { return h.id === Number(heroId); });
    const hero = idx >= 0 ? list[idx] : U.getHeroById(heroId);
    if (!hero) return;
    if (idx < 0) {
      state.modalList = U.getHeroes();
      idx = state.modalList.findIndex(function (h) { return h.id === hero.id; });
    }
    state.modalIndex = idx;
    renderModalHero(hero);
    backdrop.hidden = false;
    document.body.style.overflow = "hidden";
    const modal = backdrop.querySelector(".hero-modal");
    if (modal) modal.scrollTop = 0;
  }

  function closeModal() {
    const backdrop = document.getElementById("heroModalBackdrop");
    if (!backdrop || backdrop.hidden) return;
    backdrop.hidden = true;
    document.body.style.overflow = "";
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  function stepModal(delta) {
    if (!state.modalList.length || state.modalIndex < 0) return;
    const nextIdx = (state.modalIndex + delta + state.modalList.length) % state.modalList.length;
    state.modalIndex = nextIdx;
    SFX.playClick();
    renderModalHero(state.modalList[nextIdx]);
    const modal = document.querySelector("#heroModalBackdrop .hero-modal");
    if (modal) modal.scrollTop = 0;
  }

  function init() {
    renderRoleFilters();
    renderGrid();

    const searchInput = document.getElementById("heroSearchInput");
    if (searchInput) {
      searchInput.addEventListener("input", function () {
        state.search = searchInput.value;
        renderGrid();
      });
    }

    const sortSelect = document.getElementById("heroSortSelect");
    if (sortSelect) {
      sortSelect.addEventListener("change", function () {
        state.sort = sortSelect.value;
        SFX.playClick();
        renderGrid();
      });
    }

    const randomBtn = document.getElementById("randomHeroBtn");
    if (randomBtn) {
      randomBtn.addEventListener("click", function () {
        const pool = state.filtered.length ? state.filtered : U.getHeroes();
        if (!pool.length) return;
        const pick = pool[Math.floor(Math.random() * pool.length)];
        SFX.playPick();
        openModal(pick.id, pool);
      });
    }

    const backdrop = document.getElementById("heroModalBackdrop");
    const closeBtn = document.getElementById("heroModalClose");
    const prevBtn = document.getElementById("heroModalPrev");
    const nextBtn = document.getElementById("heroModalNext");

    if (closeBtn) closeBtn.addEventListener("click", closeModal);
    if (prevBtn) prevBtn.addEventListener("click", function () { stepModal(-1); });
    if (nextBtn) nextBtn.addEventListener("click", function () { stepModal(1); });
    if (backdrop) {
      backdrop.addEventListener("click", function (e) {
        if (e.target === backdrop) closeModal();
      });
    }

    document.addEventListener("keydown", function (e) {
      if (backdrop && !backdrop.hidden) {
        if (e.key === "Escape") closeModal();
        else if (e.key === "ArrowLeft") stepModal(-1);
        else if (e.key === "ArrowRight") stepModal(1);
      }
    });
  }

  window.AOV_COMPENDIUM = {
    init: init,
    openModal: openModal,
    closeModal: closeModal,
  };
})();
