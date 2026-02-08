// SD Prompt Explorer - Frontend

(function () {
  "use strict";

  // State
  let allPrompts = [];
  let selectedIds = new Set();
  // prompt id -> detail data (with files)
  let detailCache = {};

  // DOM refs
  const searchInput = document.getElementById("search");
  const statsEl = document.getElementById("stats");
  const promptItems = document.getElementById("prompt-items");
  const galleryGrid = document.getElementById("gallery-grid");
  const modal = document.getElementById("modal");
  const modalImage = document.getElementById("modal-image");
  const modalPositive = document.getElementById("modal-positive");
  const modalNegative = document.getElementById("modal-negative");
  const modalSettings = document.getElementById("modal-settings");
  const modalPath = document.getElementById("modal-path");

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
    for (const p of prompts) {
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
    updateSelectionUI();
    renderGallery();
  }

  function updateSelectionUI() {
    document.querySelectorAll(".prompt-item").forEach((el) => {
      const id = el.dataset.id;
      const isSelected = selectedIds.has(id);
      el.classList.toggle("selected", isSelected);
      el.querySelector("input[type=checkbox]").checked = isSelected;
    });
  }

  async function renderGallery() {
    galleryGrid.innerHTML = "";

    if (selectedIds.size === 0) {
      galleryGrid.innerHTML = '<p class="placeholder">Select a prompt to view images</p>';
      return;
    }

    // Fetch details for all selected prompts in parallel
    const details = await Promise.all(
      [...selectedIds].map((id) => fetchPromptDetail(id))
    );

    for (const detail of details) {
      for (const file of detail.files) {
        const div = document.createElement("div");
        div.className = "gallery-item";

        const img = document.createElement("img");
        img.loading = "lazy";
        img.src = `/api/image/${encodeURIComponent(file.path)}`;
        img.alt = detail.prompt.slice(0, 100);

        div.appendChild(img);
        div.addEventListener("click", () => {
          openModal(detail, file);
        });

        galleryGrid.appendChild(div);
      }
    }
  }

  // --- Modal ---

  function openModal(detail, file) {
    modalImage.src = `/api/image/${encodeURIComponent(file.path)}`;
    modalPositive.textContent = file.full_prompt || detail.prompt;
    modalNegative.textContent = file.negative_prompt || "(none)";
    modalSettings.textContent = file.settings || "(none)";
    // フルパスを構築
    const baseDirRaw = detail.files === file ? "" : "";
    modalPath.textContent = file.path;
    modal.hidden = false;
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
    statsEl.textContent = `${data.filtered_count} tags / ${data.total_files} files`;
    renderPromptList(allPrompts);
  }

  loadPrompts("");
})();
