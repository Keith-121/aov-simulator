/* Application shell & shared utilities */
(function () {
  const ROLE_ORDER = ["坦克", "戰士", "刺客", "法師", "射手", "輔助"];

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function hexLuminance(hex) {
    let clean = hex.replace("#", "");
    if (clean.length === 3) {
      clean = clean.split("").map(function (c) { return c + c; }).join("");
    }
    if (clean.length > 6) clean = clean.slice(0, 6);
    if (clean.length !== 6) return 200;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }

  function formatSkillDesc(raw) {
    let safe = escapeHtml(raw || "暫無技能說明");
    // Convert official <color=#HEX>...</color> tags safely
    safe = safe.replace(
      /&lt;color=#([0-9a-fA-F]{3,8})&gt;([\s\S]*?)&lt;\/color&gt;/g,
      function (_, hex, inner) {
        const lum = hexLuminance(hex);
        const color = lum < 75 ? "#f5d782" : "#" + hex;
        return '<span class="skill-color" style="color:' + color + '">' + inner + "</span>";
      }
    );
    // Replace numeric template placeholders like {0}, {1}, {2}
    safe = safe.replace(/\{\d+\}/g, '<span class="skill-var">隨等級</span>');
    return safe;
  }

  function renderRoleBadges(roles) {
    return (roles || [])
      .map(function (r) {
        return '<span class="role-badge" data-role="' + escapeHtml(r) + '">' + escapeHtml(r) + "</span>";
      })
      .join("");
  }

  function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function getHeroes() {
    return (window.AOV_DATA && Array.isArray(window.AOV_DATA.heroes))
      ? window.AOV_DATA.heroes
      : [];
  }

  function getHeroById(id) {
    const heroes = getHeroes();
    for (let i = 0; i < heroes.length; i++) {
      if (heroes[i].id === Number(id)) return heroes[i];
    }
    return null;
  }

  window.AOV_UTILS = {
    ROLE_ORDER: ROLE_ORDER,
    escapeHtml: escapeHtml,
    formatSkillDesc: formatSkillDesc,
    renderRoleBadges: renderRoleBadges,
    shuffle: shuffle,
    getHeroes: getHeroes,
    getHeroById: getHeroById,
    openHeroDetail: function (heroId, contextList) {
      if (window.AOV_COMPENDIUM && typeof window.AOV_COMPENDIUM.openModal === "function") {
        window.AOV_COMPENDIUM.openModal(heroId, contextList);
      }
    },
  };

  function updateSfxButton() {
    const btn = document.getElementById("sfxToggleBtn");
    const icon = document.getElementById("sfxToggleIcon");
    const label = document.getElementById("sfxToggleLabel");
    if (!btn || !window.AOV_SFX) return;
    const muted = window.AOV_SFX.isMuted();
    btn.classList.toggle("is-muted", muted);
    icon.textContent = muted ? "🔇" : "🔊";
    label.textContent = muted ? "靜音" : "音效開";
  }

  function initTabs() {
    const tabs = document.querySelectorAll(".nav-tab");
    const panels = document.querySelectorAll(".tab-panel");

    function switchTab(target) {
      tabs.forEach(function (t) {
        t.classList.toggle("is-active", t.dataset.tab === target);
      });
      panels.forEach(function (p) {
        p.classList.toggle("is-active", p.id === "tab-" + target);
      });
      if (window.AOV_SFX) window.AOV_SFX.playClick();
    }

    tabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        switchTab(tab.dataset.tab);
      });
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    const data = window.AOV_DATA || { total: 0, audioCount: 0, heroes: [] };
    const countBadge = document.getElementById("heroCountBadge");
    const audioBadge = document.getElementById("audioStatusBadge");
    if (countBadge) {
      countBadge.textContent = "收錄 " + data.heroes.length + " 位官網英雄";
    }
    if (audioBadge) {
      audioBadge.textContent = data.audioCount > 0
        ? "含 " + data.audioCount + " 段語音・離線可用"
        : "全圖離線可用";
    }

    updateSfxButton();
    const sfxBtn = document.getElementById("sfxToggleBtn");
    if (sfxBtn) {
      sfxBtn.addEventListener("click", function () {
        const muted = window.AOV_SFX.toggleMute();
        updateSfxButton();
        if (!muted) window.AOV_SFX.playClick();
      });
    }

    initTabs();

    if (window.AOV_COMPENDIUM) window.AOV_COMPENDIUM.init();
    if (window.AOV_QUIZ) window.AOV_QUIZ.init();
    if (window.AOV_BP) window.AOV_BP.init();
  });
})();
