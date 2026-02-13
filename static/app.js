// SD Prompt Explorer - Frontend

(function () {
  "use strict";

  // State
  let allPrompts = [];     // フィルタ後の表示用リスト
  let masterPrompts = [];  // 全タグの完全リスト（検索用）
  let selectedIds = new Set();
  let excludedIds = new Set();
  let currentModalPath = null;  // モーダルで表示中の画像パス
  let currentSort = "default";  // "default" | "newest" | "oldest"
  // prompt id -> detail data (with files)
  let detailCache = {};

  // DOM refs
  const searchInput = document.getElementById("search");
  const statsEl = document.getElementById("stats");
  const promptItems = document.getElementById("prompt-items");
  const galleryHeader = document.getElementById("gallery-header");
  const galleryStats = document.getElementById("gallery-stats");
  const galleryGrid = document.getElementById("gallery-grid");
  const modal = document.getElementById("modal");
  const modalImage = document.getElementById("modal-image");
  const modalPositive = document.getElementById("modal-positive");
  const modalNegative = document.getElementById("modal-negative");
  const modalSettings = document.getElementById("modal-settings");
  const modalPath = document.getElementById("modal-path");
  const copyPositiveBtn = document.getElementById("copy-positive");
  const copyNegativeBtn = document.getElementById("copy-negative");

  // --- Tag utils (mirrors collect.py logic) ---

  function splitPromptTags(text) {
    const tags = [];
    let current = [];
    let depth = 0;
    for (const ch of text) {
      if (ch === "(") { depth++; current.push(ch); }
      else if (ch === ")") { depth = Math.max(0, depth - 1); current.push(ch); }
      else if ((ch === "," || ch === "\n") && depth === 0) {
        const tag = current.join("").trim();
        if (tag) tags.push(tag);
        current = [];
      } else { current.push(ch); }
    }
    const last = current.join("").trim();
    if (last) tags.push(last);
    return tags;
  }

  function stripWeight(text) {
    return text.replace(/:\s*\d+\.?\d*/g, "");
  }

  function normalizeTag(text) {
    return stripWeight(text).replace(/\s+/g, " ").trim().toLowerCase();
  }

  // --- API ---

  async function fetchPrompts(query) {
    const params = query ? `?q=${encodeURIComponent(query)}` : "";
    const res = await fetch(`/api/prompts${params}`);
    return res.json();
  }

  async function fetchPromptDetail(id) {
    if (detailCache[id]) return detailCache[id];
    const res = await fetch(`/api/prompt/${id}`);
    const data = await res.json();
    detailCache[id] = data;
    return data;
  }

  // --- URL state sync ---

  function updateURL() {
    const params = new URLSearchParams();
    if (selectedIds.size > 0) params.set("and", [...selectedIds].join(","));
    if (excludedIds.size > 0) params.set("not", [...excludedIds].join(","));
    if (currentModalPath) params.set("img", currentModalPath);
    const hash = params.toString();
    history.replaceState(null, "", hash ? `#${hash}` : location.pathname + location.search);
  }

  async function restoreFromURL() {
    const hash = location.hash.slice(1);
    if (!hash) return;
    const params = new URLSearchParams(hash);

    const andIds = params.get("and");
    if (andIds) {
      for (const id of andIds.split(",")) {
        const entry = masterPrompts.find((p) => p.id === id);
        if (entry) {
          selectedIds.add(id);
          if (!allPrompts.find((p) => p.id === id)) allPrompts.push(entry);
        }
      }
    }

    const notIds = params.get("not");
    if (notIds) {
      for (const id of notIds.split(",")) {
        const entry = masterPrompts.find((p) => p.id === id);
        if (entry) {
          excludedIds.add(id);
          if (!allPrompts.find((p) => p.id === id)) allPrompts.push(entry);
        }
      }
    }

    if (selectedIds.size === 0 && excludedIds.size === 0) return;

    renderPromptList(allPrompts);
    await renderGallery();

    const imgPath = params.get("img");
    if (imgPath && selectedIds.size > 0) {
      const detail = await fetchPromptDetail([...selectedIds][0]);
      const file = detail.files.find((f) => f.path === imgPath);
      if (file) openModal(detail, file);
    }
  }

  // --- Render ---

  function renderPromptList(prompts) {
    promptItems.innerHTML = "";
    // 検索フィルタに含まれていない選択中タグを masterPrompts から補完
    const promptIds = new Set(prompts.map((p) => p.id));
    const missingSelected = masterPrompts.filter(
      (p) => !promptIds.has(p.id) && (selectedIds.has(p.id) || excludedIds.has(p.id))
    );
    const merged = [...prompts, ...missingSelected];
    // AND選択 → NOT選択 → 未選択の順にソート
    const andSelected = merged.filter((p) => selectedIds.has(p.id));
    const notSelected = merged.filter((p) => excludedIds.has(p.id));
    const unselected = merged.filter((p) => !selectedIds.has(p.id) && !excludedIds.has(p.id));
    const sorted = [...andSelected, ...notSelected, ...unselected];
    for (const p of sorted) {
      const isAnd = selectedIds.has(p.id);
      const isNot = excludedIds.has(p.id);

      const div = document.createElement("div");
      div.className = "prompt-item" + (isAnd ? " selected" : "") + (isNot ? " excluded" : "");
      div.dataset.id = p.id;

      const cbAnd = document.createElement("input");
      cbAnd.type = "checkbox";
      cbAnd.className = "cb-and";
      cbAnd.checked = isAnd;
      cbAnd.title = "AND search";
      cbAnd.addEventListener("change", (e) => {
        e.stopPropagation();
        toggleSelect(p.id);
      });

      const cbNot = document.createElement("input");
      cbNot.type = "checkbox";
      cbNot.className = "cb-not";
      cbNot.checked = isNot;
      cbNot.title = "NOT search";
      cbNot.addEventListener("change", (e) => {
        e.stopPropagation();
        toggleExclude(p.id);
      });

      const text = document.createElement("span");
      text.className = "prompt-text";
      text.textContent = p.prompt;
      text.title = p.prompt;

      const count = document.createElement("span");
      count.className = "prompt-count";
      count.textContent = p.count;

      div.appendChild(cbAnd);
      div.appendChild(text);
      div.appendChild(cbNot);
      div.appendChild(count);

      div.addEventListener("click", (e) => {
        if (e.target === cbAnd || e.target === cbNot) return;
        toggleSelect(p.id);
      });

      promptItems.appendChild(div);
    }
  }

  function toggleSelect(id) {
    if (selectedIds.has(id)) {
      selectedIds.delete(id);
    } else {
      selectedIds.add(id);
      excludedIds.delete(id);
    }
    renderPromptList(allPrompts);
    renderGallery();
    updateURL();
  }

  function toggleExclude(id) {
    if (excludedIds.has(id)) {
      excludedIds.delete(id);
    } else {
      excludedIds.add(id);
      selectedIds.delete(id);
    }
    renderPromptList(allPrompts);
    renderGallery();
    updateURL();
  }

  async function renderGallery() {
    galleryGrid.innerHTML = "";

    if (selectedIds.size === 0 && excludedIds.size === 0) {
      galleryHeader.hidden = true;
      galleryGrid.innerHTML = '<p class="placeholder">Select a prompt to view images</p>';
      return;
    }

    if (selectedIds.size === 0 && excludedIds.size > 0) {
      galleryHeader.hidden = true;
      galleryGrid.innerHTML = '<p class="placeholder">Select an AND tag to view images (NOT filters only exclude)</p>';
      return;
    }

    // Fetch details for all AND selected tags in parallel
    const details = await Promise.all(
      [...selectedIds].map((id) => fetchPromptDetail(id))
    );

    // AND検索: 全選択タグに共通する画像のみ表示
    const pathSets = details.map(
      (d) => new Set(d.files.map((f) => f.path))
    );
    const commonPaths = pathSets.reduce((acc, s) => {
      return new Set([...acc].filter((p) => s.has(p)));
    });

    // NOT検索: excludedIds の画像パスを集約して除外
    let excludePaths = new Set();
    if (excludedIds.size > 0) {
      const excludeDetails = await Promise.all(
        [...excludedIds].map((id) => fetchPromptDetail(id))
      );
      for (const d of excludeDetails) {
        for (const f of d.files) {
          excludePaths.add(f.path);
        }
      }
    }

    // commonPaths から excludePaths を除去
    const filteredPaths = new Set(
      [...commonPaths].filter((p) => !excludePaths.has(p))
    );

    // 最初のタグの files から共通パスのエントリを取得（メタデータ参照用）
    const fileMap = new Map();
    for (const detail of details) {
      for (const file of detail.files) {
        if (filteredPaths.has(file.path) && !fileMap.has(file.path)) {
          fileMap.set(file.path, file);
        }
      }
    }

    galleryStats.innerHTML = `<span class="hit-count">${fileMap.size}</span> images matched`;
    galleryHeader.hidden = false;

    if (fileMap.size === 0 && selectedIds.size > 0) {
      galleryGrid.innerHTML = '<p class="placeholder">No images match all selected tags</p>';
      return;
    }

    // ソート
    let sortedFiles = [...fileMap.values()];
    if (currentSort === "newest") {
      sortedFiles.sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
    } else if (currentSort === "oldest") {
      sortedFiles.sort((a, b) => (a.mtime || 0) - (b.mtime || 0));
    }

    for (const file of sortedFiles) {
      const div = document.createElement("div");
      div.className = "gallery-item";

      const img = document.createElement("img");
      img.loading = "lazy";
      img.src = `/api/image/${encodeURIComponent(file.path)}`;
      img.alt = (file.full_prompt || "").slice(0, 100);

      div.appendChild(img);
      div.addEventListener("click", () => {
        openModal(details[0], file);
      });

      galleryGrid.appendChild(div);
    }
  }

  // --- Modal ---

  function resolveTag(rawTag) {
    const normalized = normalizeTag(rawTag);
    return masterPrompts.find(
      (p) => normalizeTag(p.prompt) === normalized
    ) || null;
  }

  function openModal(detail, file) {
    modalImage.src = `/api/image/${encodeURIComponent(file.path)}`;

    // ポジティブプロンプトをクリッカブルなタグとして表示
    modalPositive.innerHTML = "";
    const fullPrompt = file.full_prompt || detail.prompt;
    const tags = splitPromptTags(fullPrompt);
    tags.forEach((tag, i) => {
      const entry = resolveTag(tag);
      const span = document.createElement("span");
      if (!entry) {
        span.className = "modal-tag modal-tag-disabled";
        span.textContent = tag;
      } else if (selectedIds.has(entry.id)) {
        span.className = "modal-tag modal-tag-active";
        span.textContent = tag;
        span.title = "AND selected — right-click to switch to NOT";
        span.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          excludeTagById(entry);
        });
      } else if (excludedIds.has(entry.id)) {
        span.className = "modal-tag modal-tag-excluded";
        span.textContent = tag;
        span.title = "NOT selected — click to remove";
        span.addEventListener("click", () => removeExcludeTagById(entry));
      } else {
        span.className = "modal-tag";
        span.textContent = tag;
        span.title = "Click to AND search / Right-click to NOT search";
        span.addEventListener("click", () => addTagById(entry));
        span.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          excludeTagById(entry);
        });
      }
      modalPositive.appendChild(span);
      if (i < tags.length - 1) {
        modalPositive.appendChild(document.createTextNode(", "));
      }
    });

    modalNegative.textContent = file.negative_prompt || "(none)";
    modalSettings.textContent = file.settings || "(none)";
    modalPath.textContent = file.path;
    modal.hidden = false;
    currentModalPath = file.path;
    updateURL();
  }

  async function addTagById(entry) {
    if (selectedIds.has(entry.id)) return;

    // フィルタ中の場合、allPromptsに無ければ追加して表示に反映
    if (!allPrompts.find((p) => p.id === entry.id)) {
      allPrompts.push(entry);
    }

    selectedIds.add(entry.id);
    excludedIds.delete(entry.id);
    renderPromptList(allPrompts);
    closeModal();
    await renderGallery();
  }

  async function excludeTagById(entry) {
    if (!allPrompts.find((p) => p.id === entry.id)) {
      allPrompts.push(entry);
    }

    excludedIds.add(entry.id);
    selectedIds.delete(entry.id);
    renderPromptList(allPrompts);
    closeModal();
    await renderGallery();
  }

  async function removeExcludeTagById(entry) {
    excludedIds.delete(entry.id);
    renderPromptList(allPrompts);
    closeModal();
    await renderGallery();
  }

  function closeModal() {
    modal.hidden = true;
    modalImage.src = "";
    currentModalPath = null;
    updateURL();
  }

  modal.querySelector(".modal-backdrop").addEventListener("click", closeModal);
  modal.querySelector(".modal-close").addEventListener("click", closeModal);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
  });

  function copyToClipboard(text, btn) {
    navigator.clipboard.writeText(text).then(() => {
      const orig = btn.textContent;
      btn.textContent = "Copied!";
      setTimeout(() => { btn.textContent = orig; }, 1500);
    });
  }

  copyPositiveBtn.addEventListener("click", () => {
    copyToClipboard(modalPositive.textContent, copyPositiveBtn);
  });
  copyNegativeBtn.addEventListener("click", () => {
    copyToClipboard(modalNegative.textContent, copyNegativeBtn);
  });

  // --- Sort ---

  document.querySelectorAll(".sort-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentSort = btn.dataset.sort;
      document.querySelectorAll(".sort-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      renderGallery();
    });
  });

  // --- Search (debounce) ---

  let searchTimer = null;

  searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      loadPrompts(searchInput.value.trim());
    }, 300);
  });

  // --- Init ---

  async function loadPrompts(query) {
    const data = await fetchPrompts(query || "");
    allPrompts = data.prompts;
    if (!query) masterPrompts = data.prompts;
    statsEl.textContent = `${data.filtered_count} tags / ${data.total_files} files`;
    renderPromptList(allPrompts);
  }

  loadPrompts("").then(() => restoreFromURL());
})();
