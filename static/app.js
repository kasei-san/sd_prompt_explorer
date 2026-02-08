// SD Prompt Explorer - Frontend

(function () {
  "use strict";

  // State
  let allPrompts = [];     // フィルタ後の表示用リスト
  let masterPrompts = [];  // 全タグの完全リスト（検索用）
  let selectedIds = new Set();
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

  // --- Render ---

  function renderPromptList(prompts) {
    promptItems.innerHTML = "";
    // 選択済みを先頭に、残りは元の順序（件数降順）のまま
    const selected = prompts.filter((p) => selectedIds.has(p.id));
    const unselected = prompts.filter((p) => !selectedIds.has(p.id));
    const sorted = [...selected, ...unselected];
    for (const p of sorted) {
      const div = document.createElement("div");
      div.className = "prompt-item" + (selectedIds.has(p.id) ? " selected" : "");
      div.dataset.id = p.id;

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = selectedIds.has(p.id);
      checkbox.addEventListener("change", (e) => {
        e.stopPropagation();
        toggleSelect(p.id);
      });

      const text = document.createElement("span");
      text.className = "prompt-text";
      text.textContent = p.prompt;
      text.title = p.prompt;

      const count = document.createElement("span");
      count.className = "prompt-count";
      count.textContent = p.count;

      div.appendChild(checkbox);
      div.appendChild(text);
      div.appendChild(count);

      div.addEventListener("click", (e) => {
        if (e.target === checkbox) return;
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
    }
    renderPromptList(allPrompts);
    renderGallery();
  }

  async function renderGallery() {
    galleryGrid.innerHTML = "";

    if (selectedIds.size === 0) {
      galleryHeader.hidden = true;
      galleryGrid.innerHTML = '<p class="placeholder">Select a prompt to view images</p>';
      return;
    }

    // Fetch details for all selected tags in parallel
    const details = await Promise.all(
      [...selectedIds].map((id) => fetchPromptDetail(id))
    );

    // AND検索: 全選択タグに共通する画像のみ表示
    // 各タグの画像パスのSetを作り、積集合を求める
    const pathSets = details.map(
      (d) => new Set(d.files.map((f) => f.path))
    );
    const commonPaths = pathSets.reduce((acc, s) => {
      return new Set([...acc].filter((p) => s.has(p)));
    });

    // 最初のタグの files から共通パスのエントリを取得（メタデータ参照用）
    const fileMap = new Map();
    for (const detail of details) {
      for (const file of detail.files) {
        if (commonPaths.has(file.path) && !fileMap.has(file.path)) {
          fileMap.set(file.path, file);
        }
      }
    }

    galleryStats.innerHTML = `<span class="hit-count">${fileMap.size}</span> images matched`;
    galleryHeader.hidden = false;

    if (fileMap.size === 0 && selectedIds.size > 1) {
      galleryGrid.innerHTML = '<p class="placeholder">No images match all selected tags</p>';
      return;
    }

    for (const [path, file] of fileMap) {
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
      if (entry && !selectedIds.has(entry.id)) {
        span.className = "modal-tag";
        span.textContent = tag;
        span.title = "Click to add to search";
        span.addEventListener("click", () => addTagById(entry));
      } else if (entry && selectedIds.has(entry.id)) {
        span.className = "modal-tag modal-tag-active";
        span.textContent = tag;
        span.title = "Already selected";
      } else {
        span.className = "modal-tag modal-tag-disabled";
        span.textContent = tag;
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
  }

  async function addTagById(entry) {
    if (selectedIds.has(entry.id)) return;

    // フィルタ中の場合、allPromptsに無ければ追加して表示に反映
    if (!allPrompts.find((p) => p.id === entry.id)) {
      allPrompts.push(entry);
    }

    selectedIds.add(entry.id);
    renderPromptList(allPrompts);
    closeModal();
    await renderGallery();
  }

  function closeModal() {
    modal.hidden = true;
    modalImage.src = "";
  }

  modal.querySelector(".modal-backdrop").addEventListener("click", closeModal);
  modal.querySelector(".modal-close").addEventListener("click", closeModal);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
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

  loadPrompts("");
})();
