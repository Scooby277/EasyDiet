const STORAGE_KEYS = {
  fridge: "easydiet_fridge_v1",
  customRecipes: "easydiet_custom_recipes_v1",
  syncUrl: "easydiet_sync_url_v1",
  cachedRemote: "easydiet_cached_remote_v1",
  lang: "easydiet_lang_v1",
  fontSize: "easydiet_fontsize_v1",
  restrictions: "easydiet_restrictions_v1",       // { [id]: "banned" | "rare" }
  customRestricted: "easydiet_custom_restricted_v1", // [{ id, name, status }]
  favorites: "easydiet_favorites_v1"
};

const state = {
  lang: "uk",
  fontSize: "normal",
  ingredients: [],
  recipes: [],
  customRecipes: [],
  fridge: new Set(["woda"]),
  favorites: new Set(),
  restrictions: {},
  customRestricted: [],
  search: "",
  globalCat: "slone", // slone | slodkie (kept strictly separate!)
  mode: "all",        // all | have | missing
  size: "all",        // all | przekaska | obiad
  msize: "all",
  portionMultiplier: 1,
  activeRecipe: null
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function t(key, ...args) {
  const dict = I18N[state.lang] || I18N.pl;
  const val = dict[key];
  if (typeof val === "function") return val(...args);
  return val !== undefined ? val : key;
}

function normalizeId(str) {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l")
    .replace(/[^a-z0-9а-яіїєґ]+/gi, "_")
    .replace(/^_|_$/g, "");
}

const GROUP_UK_MAP = {
  "Warzywa": "Овочі",
  "Owoce": "Фрукти",
  "Zboża, kasze i makaron": "Крупи, каші та локшина",
  "Mięso, ryby i jajka": "М'ясо, риба та яйця",
  "Nabiał i tłuszcze": "Молочні продукти та олії",
  "Napoje i zioła": "Напої та трави",
  "Produkty zakazane dla Twojej choroby": "Продукти, заборонені при вашому стані",
  "Dodane z przepisów": "Додані з рецептів",
  "Inne": "Інше"
};

function groupLabel(groupName) {
  if (state.lang === "uk" && GROUP_UK_MAP[groupName]) return GROUP_UK_MAP[groupName];
  return groupName;
}

function ingLabel(ing) {
  if (state.lang === "uk" && ing.nameUk) return ing.nameUk;
  return ing.name;
}

function recipeField(r, field) {
  if (state.lang === "uk") {
    const ukKey = field + "Uk";
    if (r[ukKey]) return r[ukKey];
  }
  return r[field] || "";
}

function showToast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add("hidden"), 2800);
}

function applyLanguage() {
  document.documentElement.lang = state.lang;
  $("#txt-brand-subtitle").textContent = t("brandSubtitle");
  $("#txt-notice-banner").innerHTML = t("noticeBanner");
  $("#txt-forbidden-help").innerHTML = t("forbiddenHelp");
  $("#ingredient-search").placeholder = t("searchPlaceholder");
  $("#custom-forbidden-input").placeholder = t("addCustomForbiddenPlaceholder");

  $$("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    el.textContent = t(key);
  });

  $$("[data-lang]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.lang === state.lang);
  });
}

function applyFontSize() {
  const root = document.documentElement;
  root.classList.remove("font-large", "font-xl");
  if (state.fontSize === "large") root.classList.add("font-large");
  if (state.fontSize === "xl") root.classList.add("font-xl");

  $$("[data-font]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.font === state.fontSize);
  });
}

function loadLocalState() {
  const savedLang = localStorage.getItem(STORAGE_KEYS.lang);
  if (savedLang === "pl" || savedLang === "uk") state.lang = savedLang;

  const savedFont = localStorage.getItem(STORAGE_KEYS.fontSize);
  if (["normal", "large", "xl"].includes(savedFont)) state.fontSize = savedFont;

  try {
    const savedFridge = JSON.parse(localStorage.getItem(STORAGE_KEYS.fridge) || "null");
    if (Array.isArray(savedFridge) && savedFridge.length > 0) {
      state.fridge = new Set(savedFridge);
    }
  } catch {}

  try {
    const savedCustom = JSON.parse(localStorage.getItem(STORAGE_KEYS.customRecipes) || "[]");
    if (Array.isArray(savedCustom)) state.customRecipes = savedCustom;
  } catch {}

  try {
    const savedRes = JSON.parse(localStorage.getItem(STORAGE_KEYS.restrictions) || "{}");
    if (savedRes && typeof savedRes === "object") state.restrictions = savedRes;
  } catch {}

  try {
    const savedCR = JSON.parse(localStorage.getItem(STORAGE_KEYS.customRestricted) || "[]");
    if (Array.isArray(savedCR)) state.customRestricted = savedCR;
  } catch {}

  try {
    const savedFavs = JSON.parse(localStorage.getItem(STORAGE_KEYS.favorites) || "[]");
    if (Array.isArray(savedFavs)) state.favorites = new Set(savedFavs);
  } catch {}

  $("#sync-url-input").value = localStorage.getItem(STORAGE_KEYS.syncUrl) || "";
}

function saveFavorites() {
  localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(Array.from(state.favorites)));
}

function toggleFavorite(recipeId) {
  if (state.favorites.has(recipeId)) state.favorites.delete(recipeId);
  else state.favorites.add(recipeId);
  saveFavorites();
  updateFavCount();
  renderRecipes();
  renderMenu();
  renderFavoritesDrawer();
  if (state.activeRecipe && state.activeRecipe.id === recipeId) {
    renderRecipeModalContent();
  }
}

function updateFavCount() {
  const el = $("#fav-count");
  if (el) el.textContent = String(state.favorites.size);
}

function openFavDrawer() {
  renderFavoritesDrawer();
  $("#fav-drawer").classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeFavDrawer() {
  $("#fav-drawer").classList.add("hidden");
  document.body.style.overflow = "";
}

function renderFavoritesDrawer() {
  const list = $("#fav-list");
  if (!list) return;
  const favRecipes = getAllRecipes().filter((r) => state.favorites.has(r.id));
  if (favRecipes.length === 0) {
    list.innerHTML = `<p style="color:var(--text-muted); margin:0;">${t("favEmpty")}</p>`;
    return;
  }
  list.innerHTML = "";
  for (const r of favRecipes) {
    const row = document.createElement("div");
    row.className = "fav-item";
    const cat = r.category === "slodkie" ? t("badgeSweet") : t("badgeSavory");
    row.innerHTML = `
      <img src="${r.imageUrl || ""}" alt="" class="fav-item-img" onerror="this.style.visibility='hidden';" />
      <div class="fav-item-body">
        <div class="fav-item-title">${recipeField(r, "title")}</div>
        <div class="fav-item-meta">${cat} • ${r.portionWeightGrams} g • ⏱ ${r.cookingTimeMinutes} min</div>
      </div>
      <button type="button" class="fav-remove-btn" title="${t("likeRemove")}">💔</button>
    `;
    row.addEventListener("click", (e) => {
      if (e.target.closest(".fav-remove-btn")) {
        toggleFavorite(r.id);
        return;
      }
      closeFavDrawer();
      openRecipeModal(r);
    });
    list.appendChild(row);
  }
}

function saveFridge() {
  localStorage.setItem(STORAGE_KEYS.fridge, JSON.stringify(Array.from(state.fridge)));
}

function saveCustomRecipes() {
  localStorage.setItem(STORAGE_KEYS.customRecipes, JSON.stringify(state.customRecipes));
}

function saveRestrictions() {
  localStorage.setItem(STORAGE_KEYS.restrictions, JSON.stringify(state.restrictions));
  localStorage.setItem(STORAGE_KEYS.customRestricted, JSON.stringify(state.customRestricted));
}

function getAllRecipes() {
  return [...state.customRecipes, ...state.recipes];
}

function getMergedIngredients() {
  const knownIds = new Set(state.ingredients.map((i) => i.id));
  const merged = [...state.ingredients];
  for (const r of state.customRecipes) {
    for (const ing of r.ingredients || []) {
      if (!knownIds.has(ing.id)) {
        knownIds.add(ing.id);
        merged.push({ id: ing.id, name: ing.name, group: "Dodane z przepisów" });
      }
    }
  }
  return merged;
}

function getIngredientStatus(id) {
  return state.restrictions[id] || "allowed";
}

function getIngEmoji(id) {
  if (id === "woda") return "💧";
  const found = getMergedIngredients().find((i) => i.id === id);
  return (found && found.emoji) || "🍽️";
}

function getRestrictionName(id, fallback) {
  const found = getMergedIngredients().find((i) => i.id === id);
  if (found) return ingLabel(found);
  const custom = state.customRestricted.find((i) => i.id === id);
  if (custom) return custom.name;
  return fallback || id;
}

function analyzeRecipe(recipe) {
  const missing = [];
  const have = [];
  const banned = [];
  const rare = [];

  for (const ing of recipe.ingredients) {
    const status = getIngredientStatus(ing.id);
    if (status === "banned") banned.push(ing);
    if (status === "rare") rare.push(ing);

    if (ing.id === "woda" || state.fridge.has(ing.id)) {
      have.push(ing);
    } else {
      missing.push(ing);
    }
  }
  return {
    have,
    missing,
    missingCount: missing.length,
    banned,
    rare,
    isBanned: banned.length > 0
  };
}

function diffLabel(n) {
  const v = Math.max(1, Math.min(5, Number(n) || 4));
  return t(`diff${v}`);
}

function openInfoModal(title, text) {
  $("#info-modal-title").textContent = title;
  $("#info-modal-text").textContent = text;
  $("#info-modal").classList.remove("hidden");
}

function closeInfoModal() {
  $("#info-modal").classList.add("hidden");
}

function starsText(n) {
  const val = Math.max(1, Math.min(5, Number(n) || 4));
  return "★".repeat(val) + "☆".repeat(5 - val);
}

function updateSyncStatus(text) {
  $("#sync-status").innerHTML = text;
}

async function fetchData(url, isRemote = false) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data.recipes)) {
    throw new Error("Nieprawidłowy format JSON (brak listy recipes).");
  }
  state.ingredients = Array.isArray(data.ingredients) ? data.ingredients : [];
  state.recipes = data.recipes;

  // Apply medical default restrictions once if user hasn't saved custom ones yet
  const hasSavedRestrictions = localStorage.getItem(STORAGE_KEYS.restrictions) !== null;
  if (!hasSavedRestrictions && data.defaultRestrictions && typeof data.defaultRestrictions === "object") {
    state.restrictions = { ...data.defaultRestrictions };
    saveRestrictions();
  }

  if (isRemote) {
    localStorage.setItem(STORAGE_KEYS.cachedRemote, JSON.stringify(data));
    updateSyncStatus(`Cloud sync OK ✅ (${new Date().toLocaleTimeString()})`);
  } else {
    updateSyncStatus(`<code>data/recipes.json</code> (${state.recipes.length})`);
  }
}

async function initData() {
  const syncUrl = localStorage.getItem(STORAGE_KEYS.syncUrl);
  if (syncUrl) {
    try {
      await fetchData(syncUrl, true);
      return;
    } catch {
      const cached = localStorage.getItem(STORAGE_KEYS.cachedRemote);
      if (cached) {
        const data = JSON.parse(cached);
        state.ingredients = data.ingredients || [];
        state.recipes = data.recipes || [];
        updateSyncStatus("Offline cache");
        return;
      }
    }
  }

  try {
    await fetchData("./data/recipes.json", false);
  } catch {
    showToast("Nie udało się wczytać data/recipes.json");
  }
}

function renderIngredientGroups() {
  const container = $("#ingredient-groups");
  const q = state.search.trim().toLowerCase();
  const merged = getMergedIngredients().slice().sort((a, b) => (a.rank || 999) - (b.rank || 999));

  const createChip = (item) => {
    const status = getIngredientStatus(item.id);
    const isSelected = state.fridge.has(item.id);
    const cautionText = state.lang === "uk" ? (item.cautionUk || item.caution) : item.caution;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `ing-chip${isSelected ? " selected" : ""}${status === "banned" ? " is-banned" : ""}${status === "rare" ? " is-rare" : ""}`;
    btn.setAttribute("aria-pressed", String(isSelected));
    const tag = status === "banned" ? " ⛔" : status === "rare" ? " ⚠" : "";
    const emoji = item.emoji || "🍽️";
    btn.innerHTML = `<span class="ing-check">${isSelected ? "✓" : ""}</span><span class="ing-emoji">${emoji}</span><span>${ingLabel(item)}${tag}</span>`;
    btn.addEventListener("click", () => {
      if (state.fridge.has(item.id)) state.fridge.delete(item.id);
      else state.fridge.add(item.id);
      saveFridge();
      renderIngredientGroups();
      updateStickySummary();
      renderRecipes();
      renderMenu();
    });

    if (cautionText || status === "rare" || status === "banned") {
      const wrap = document.createElement("span");
      wrap.className = "ing-chip-wrap";
      wrap.appendChild(btn);
      const infoBtn = document.createElement("button");
      infoBtn.type = "button";
      infoBtn.className = `ing-info-btn${status === "banned" ? " is-banned" : ""}`;
      infoBtn.title = t("infoBtnTitle");
      infoBtn.textContent = "!";
      infoBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const fallback = status === "banned"
          ? t("legendBanned")
          : t("legendRare");
        openInfoModal(`${emoji} ${ingLabel(item)}`, cautionText || fallback);
      });
      wrap.appendChild(infoBtn);
      return wrap;
    }
    return btn;
  };

  container.innerHTML = "";

  // Show "Most frequently used" FIRST when not searching (skip water since everyone has it)
  if (!q) {
    const popular = merged.filter((i) => i.popular && !i.alwaysAvailable && i.id !== "woda");
    if (popular.length > 0) {
      const pBox = document.createElement("div");
      pBox.className = "ing-group popular-group";
      const pTitle = document.createElement("h3");
      pTitle.className = "ing-group-title";
      pTitle.textContent = t("popularGroupTitle");
      pBox.appendChild(pTitle);
      const pChips = document.createElement("div");
      pChips.className = "ing-chips";
      popular.forEach((item) => pChips.appendChild(createChip(item)));
      pBox.appendChild(pChips);
      container.appendChild(pBox);
    }
  }

  const groups = {};
  for (const ing of merged) {
    if (ing.alwaysAvailable || ing.id === "woda") continue; // everyone has water at home
    const label = ingLabel(ing);
    if (q && !label.toLowerCase().includes(q) && !ing.name.toLowerCase().includes(q)) continue;
    if (!q && ing.popular) continue; // already shown at the top
    const g = ing.group || "Inne";
    if (!groups[g]) groups[g] = [];
    groups[g].push(ing);
  }

  const entries = Object.entries(groups);
  if (entries.length === 0 && q) {
    container.innerHTML = `<div class="empty-state"><p class="empty-title">${t("emptyTitle")}</p></div>`;
    return;
  }

  for (const [groupName, items] of entries) {
    const box = document.createElement("div");
    box.className = "ing-group";
    const title = document.createElement("h3");
    title.className = "ing-group-title";
    title.textContent = groupLabel(groupName);
    box.appendChild(title);
    const chips = document.createElement("div");
    chips.className = "ing-chips";
    items.forEach((item) => chips.appendChild(createChip(item)));
    box.appendChild(chips);
    container.appendChild(box);
  }
}

function updateStickySummary() {
  const count = state.fridge.size;
  $("#selected-count").textContent = `${t("selectedLabel")}: ${count} ${t("selectedWord", count)}`;

  const allowed = getAllRecipes()
    .map((r) => ({ r, m: analyzeRecipe(r) }))
    .filter(({ m }) => !m.isBanned);

  const exact = allowed.filter(({ m }) => m.missingCount === 0).length;
  const almost = allowed.filter(({ m }) => m.missingCount >= 1 && m.missingCount <= 2).length;
  $("#match-preview").textContent = t("matchPreview", exact, almost);
}

function buildRecipeCard(recipe, match) {
  const card = document.createElement("article");
  card.className = "recipe-card";
  card.setAttribute("tabindex", "0");

  const catLabel = recipe.category === "slodkie" ? t("badgeSweet") : t("badgeSavory");
  const catClass = recipe.category === "slodkie" ? "badge-slodkie" : "badge-slone";
  const sizeText = recipe.portionType === "obiad" ? t("labelDinner") : t("labelSnack");
  const sizeLabel = `${sizeText} • ${recipe.portionWeightGrams} g`;

  const matchHtml = match.missingCount === 0
    ? `<div class="match-strip ok">${t("matchOk")}</div>`
    : `<div class="match-strip missing">${t("matchMissing", match.missingCount, match.missing.map((m) => getRestrictionName(m.id, m.name)).join(", "))}</div>`;

  const rareHtml = match.rare.length > 0
    ? `<div class="rare-strip">${t("rareWarning", match.rare.map((m) => getRestrictionName(m.id, m.name)).join(", "))}</div>`
    : "";

  const emojiFallback = recipe.category === "slodkie" ? "🍯" : "🥣";
  const rTitle = recipeField(recipe, "title");
  const rDesc = recipeField(recipe, "shortDescription");
  const isFav = state.favorites.has(recipe.id);

  const imgHtml = recipe.imageUrl
    ? `<img src="${recipe.imageUrl}" alt="${rTitle}" class="card-image" loading="lazy" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
       <div class="card-image-fallback" style="display:none;">${emojiFallback}</div>`
    : `<div class="card-image-fallback">${emojiFallback}</div>`;

  card.innerHTML = `
    <div class="card-image-wrap">
      ${imgHtml}
      <div class="card-badges">
        <span class="badge ${catClass}">${catLabel}</span>
        <span class="badge badge-size">${sizeLabel}</span>
      </div>
      <button type="button" class="card-fav-btn" aria-label="${isFav ? t("likeRemove") : t("likeAdd")}">${isFav ? "❤️" : "🤍"}</button>
    </div>
    ${matchHtml}
    ${rareHtml}
    <div class="card-body">
      <h3 class="card-title">${rTitle}</h3>
      <p class="card-desc">${rDesc}</p>
      <div class="card-meta">
        <span>⏱ ${recipe.cookingTimeMinutes} min</span>
        <div class="diff-wrap">
          <span class="stars">${starsText(recipe.difficulty)}</span>
          <span class="diff-caption">${t("difficultyPrefix")} ${diffLabel(recipe.difficulty)}</span>
        </div>
      </div>
    </div>
  `;

  card.querySelector(".card-fav-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    toggleFavorite(recipe.id);
  });

  card.addEventListener("click", () => openRecipeModal(recipe));
  card.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openRecipeModal(recipe);
    }
  });
  return card;
}

function renderRecipes() {
  const grid = $("#recipes-grid");
  const empty = $("#recipes-empty");
  const all = getAllRecipes();
  const analyzed = all.map((recipe) => ({ recipe, match: analyzeRecipe(recipe) }));
  const allowed = analyzed.filter(({ match }) => !match.isBanned);

  const items = allowed
    .filter(({ recipe, match }) => {
      if (recipe.category !== state.globalCat) return false;
      if (state.mode === "have" && match.missingCount !== 0) return false;
      if (state.mode === "missing" && (match.missingCount < 1 || match.missingCount > 2)) return false;
      if (state.size !== "all" && recipe.portionType !== state.size) return false;
      return true;
    })
    .sort((a, b) => a.match.missingCount - b.match.missingCount);

  const catTotal = allowed.filter(({ recipe }) => recipe.category === state.globalCat).length;
  $("#recipes-summary").textContent = t("recipesSummary", items.length, catTotal);
  grid.innerHTML = "";
  if (items.length === 0) {
    empty.classList.remove("hidden");
    return;
  }
  empty.classList.add("hidden");
  for (const { recipe, match } of items) {
    grid.appendChild(buildRecipeCard(recipe, match));
  }
}

function renderMenu() {
  const grid = $("#menu-grid");
  const all = getAllRecipes();
  const items = all
    .map((recipe) => ({ recipe, match: analyzeRecipe(recipe) }))
    .filter(({ recipe, match }) => {
      if (match.isBanned) return false;
      if (recipe.category !== state.globalCat) return false;
      if (state.msize !== "all" && recipe.portionType !== state.msize) return false;
      return true;
    });

  grid.innerHTML = "";
  if (items.length === 0) {
    grid.innerHTML = `<div class="empty-state"><p class="empty-title">${t("emptyTitle")}</p><p class="empty-desc">${t("emptyDesc")}</p></div>`;
    return;
  }
  for (const { recipe, match } of items) {
    grid.appendChild(buildRecipeCard(recipe, match));
  }
}

function renderForbiddenManager() {
  const container = $("#forbidden-chips");
  const all = getAllRecipes();
  const hiddenCount = all.filter((r) => analyzeRecipe(r).isBanned).length;
  $("#hidden-recipes-note").textContent = t("hiddenCountNote", hiddenCount);

  const merged = getMergedIngredients().filter((i) => !i.alwaysAvailable && i.id !== "woda");
  const ids = new Set(merged.map((i) => i.id));
  const combined = [...merged];
  for (const c of state.customRestricted) {
    if (!ids.has(c.id)) combined.push({ id: c.id, name: c.name, group: "Custom" });
  }

  container.innerHTML = "";
  for (const item of combined) {
    const status = getIngredientStatus(item.id);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `f-chip${status === "rare" ? " status-rare" : ""}${status === "banned" ? " status-banned" : ""}`;
    const icon = status === "banned" ? "⛔" : status === "rare" ? "⚠" : "✓";
    const statusText = status === "banned"
      ? ` — ${t("legendBanned")}`
      : status === "rare"
        ? ` — ${t("legendRare")}`
        : "";
    const emoji = item.emoji || "🍽️";
    btn.innerHTML = `<span>${icon}</span><span class="ing-emoji">${emoji}</span><span>${ingLabel(item)}${statusText}</span>`;
    btn.addEventListener("click", () => {
      const next = status === "allowed" ? "rare" : status === "rare" ? "banned" : "allowed";
      if (next === "allowed") {
        delete state.restrictions[item.id];
      } else {
        state.restrictions[item.id] = next;
      }
      saveRestrictions();
      renderForbiddenManager();
      renderIngredientGroups();
      updateStickySummary();
      renderRecipes();
      renderMenu();
    });
    container.appendChild(btn);
  }
}

function addCustomForbidden(status) {
  const input = $("#custom-forbidden-input");
  const name = input.value.trim();
  if (!name) return;
  const id = normalizeId(name);
  state.restrictions[id] = status;
  if (!state.customRestricted.some((i) => i.id === id)) {
    state.customRestricted.push({ id, name, status });
  }
  input.value = "";
  saveRestrictions();
  renderForbiddenManager();
  renderIngredientGroups();
  updateStickySummary();
  renderRecipes();
  renderMenu();
  showToast(`${name}: ${status === "banned" ? t("legendBanned") : t("legendRare")}`);
}

function openRecipeModal(recipe) {
  state.activeRecipe = recipe;
  state.portionMultiplier = 1;
  renderRecipeModalContent();
  $("#recipe-modal").classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeRecipeModal() {
  $("#recipe-modal").classList.add("hidden");
  document.body.style.overflow = "";
}

function renderRecipeModalContent() {
  const r = state.activeRecipe;
  if (!r) return;
  const mult = state.portionMultiplier;
  const totalWeight = Math.round(r.portionWeightGrams * mult);
  const catLabel = r.category === "slodkie" ? t("badgeSweet") : t("badgeSavory");
  const catClass = r.category === "slodkie" ? "badge-slodkie" : "badge-slone";
  const emojiFallback = r.category === "slodkie" ? "🍯" : "🥣";

  const ingRows = r.ingredients.map((ing) => {
    const hasIt = ing.id === "woda" || state.fridge.has(ing.id);
    const status = getIngredientStatus(ing.id);
    const amount = Math.round(ing.grams * mult * 10) / 10;
    const unit = ing.unit || "g";
    const rTag = status === "rare" ? ` <strong>(⚠ ${t("legendRare")})</strong>` : "";
    return `
      <li class="detail-ing-item${hasIt ? "" : " missing"}">
        <span>${hasIt ? "✅" : "🛒"} <span class="ing-emoji">${getIngEmoji(ing.id)}</span> ${getRestrictionName(ing.id, ing.name)} ${hasIt ? "" : `<strong>${t("toBuy")}</strong>`}${rTag}</span>
        <span class="detail-ing-grams">${amount} ${unit}</span>
      </li>
    `;
  }).join("");

  const activeSteps = (state.lang === "uk" && Array.isArray(r.stepsUk) && r.stepsUk.length > 0)
    ? r.stepsUk
    : r.steps;
  const stepsHtml = activeSteps.map((s) => `<li>${s}</li>`).join("");
  const tbText = r.timeBreakdown
    ? (state.lang === "uk" ? r.timeBreakdown.replace("Razem ok.", "Разом бл.").replace("min", "хв") : r.timeBreakdown)
    : "";

  $("#modal-content").innerHTML = `
    ${
      r.imageUrl
        ? `<img src="${r.imageUrl}" alt="${r.title}" class="modal-hero" onerror="this.style.display='none';" />`
        : `<div class="modal-hero card-image-fallback">${emojiFallback}</div>`
    }
    <div class="modal-body">
      <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; justify-content:space-between;">
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <span class="badge ${catClass}">${catLabel}</span>
          <span class="badge badge-size">${r.portionType === "obiad" ? t("labelDinner") : t("labelSnack")}</span>
        </div>
        <button type="button" id="modal-fav-btn" class="modal-fav-btn${state.favorites.has(r.id) ? " active" : ""}">
          ${state.favorites.has(r.id) ? "❤️ " + t("likeRemove") : "🤍 " + t("likeAdd")}
        </button>
      </div>
      <h2 class="modal-title" id="modal-title">${recipeField(r, "title")}</h2>
      <p style="margin:0; color: var(--text-muted);">${recipeField(r, "shortDescription")}</p>

      <div class="modal-meta-grid">
        <div class="meta-tile">
          <span class="meta-tile-label">${t("detailTime")}</span>
          <span class="meta-tile-value">⏱ ${r.cookingTimeMinutes} min</span>
        </div>
        <div class="meta-tile">
          <span class="meta-tile-label">${t("detailWeight")}</span>
          <span class="meta-tile-value">⚖️ ${totalWeight} g</span>
        </div>
        <div class="meta-tile">
          <span class="meta-tile-label">${t("detailDifficulty")}</span>
          <span class="meta-tile-value stars">${starsText(r.difficulty)}</span>
          <span class="diff-caption" style="display:block; margin-top:2px;">${diffLabel(r.difficulty)}</span>
        </div>
        <div class="meta-tile">
          <span class="meta-tile-label">${t("detailTexture")}</span>
          <span class="meta-tile-value">${recipeField(r, "texture") || "Pure / Krem"}</span>
        </div>
      </div>

      ${tbText ? `<p style="margin:0 0 10px; font-size:0.9rem; color:var(--text-muted);"><strong>${t("detailTimeBreakdown")}:</strong> ${tbText}</p>` : ""}

      <h3 class="modal-section-title">${t("detailIngredients")}</h3>
      <div class="portion-switcher" role="group">
        <button type="button" class="portion-btn${mult === 1 ? " active" : ""}" data-mult="1">${t("portion1")}</button>
        <button type="button" class="portion-btn${mult === 2 ? " active" : ""}" data-mult="2">${t("portion2")}</button>
      </div>
      <ul class="detail-ing-list">${ingRows}</ul>

      <h3 class="modal-section-title">${t("detailSteps")}</h3>
      <ol class="detail-steps">${stepsHtml}</ol>

      <div class="diet-note">
        <strong>ℹ️ ${t("detailDietNote")}:</strong> ${recipeField(r, "dietNote")}
      </div>
    </div>
  `;

  $$(".portion-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.portionMultiplier = Number(btn.dataset.mult);
      renderRecipeModalContent();
    });
  });
  const mFavBtn = $("#modal-fav-btn");
  if (mFavBtn) mFavBtn.addEventListener("click", () => toggleFavorite(r.id));
}

function renderCustomRecipesList() {
  const list = $("#custom-recipes-list");
  if (state.customRecipes.length === 0) {
    list.innerHTML = `<p style="color:var(--text-muted); margin:0;">${t("noCustomRecipes")}</p>`;
    return;
  }

  list.innerHTML = "";
  for (const r of state.customRecipes) {
    const row = document.createElement("div");
    row.className = "custom-item";
    row.innerHTML = `
      <div>
        <strong>${r.title}</strong>
        <div style="font-size:0.86rem; color:var(--text-muted);">
          ${r.category === "slodkie" ? t("badgeSweet") : t("badgeSavory")} • ${r.portionWeightGrams} g • ${r.cookingTimeMinutes} min
        </div>
      </div>
      <button type="button" class="btn-danger">${t("btnDelete")}</button>
    `;
    row.querySelector("button").addEventListener("click", () => {
      state.customRecipes = state.customRecipes.filter((x) => x.id !== r.id);
      saveCustomRecipes();
      renderAll();
    });
    list.appendChild(row);
  }
}

function switchTab(tabName) {
  $$(".tab-panel").forEach((p) => p.classList.remove("active"));
  $(`#tab-${tabName}`).classList.add("active");
  $$(".nav-btn, .bnav-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === tabName);
  });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function bindEvents() {
  $$(".nav-btn, .bnav-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });
  $("#btn-go-recipes").addEventListener("click", () => switchTab("recipes"));
  $("#btn-open-favs").addEventListener("click", openFavDrawer);
  $("#fav-close").addEventListener("click", closeFavDrawer);
  $("#fav-backdrop").addEventListener("click", closeFavDrawer);

  // Global top Savory / Sweet switcher (synchronized across Przepisy and Menu)
  $$(".type-switch-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.globalCat = btn.dataset.globalCat;
      $$(".type-switch-btn").forEach((x) => {
        x.classList.toggle("active", x.dataset.globalCat === state.globalCat);
      });
      renderRecipes();
      renderMenu();
    });
  });

  // Language switcher
  $$("[data-lang]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.lang = btn.dataset.lang;
      localStorage.setItem(STORAGE_KEYS.lang, state.lang);
      applyLanguage();
      renderAll();
    });
  });

  // Font size switcher
  $$("[data-font]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.fontSize = btn.dataset.font;
      localStorage.setItem(STORAGE_KEYS.fontSize, state.fontSize);
      applyFontSize();
    });
  });

  // Custom forbidden buttons
  $("#btn-add-banned").addEventListener("click", () => addCustomForbidden("banned"));
  $("#btn-add-rare").addEventListener("click", () => addCustomForbidden("rare"));

  $("#ingredient-search").addEventListener("input", (e) => {
    state.search = e.target.value;
    renderIngredientGroups();
  });

  $("#btn-select-sample").addEventListener("click", () => {
    state.fridge = new Set(["woda", "marchew", "ziemniak", "maslo", "jablko", "rumianek", "platki_owsiane", "banan"]);
    saveFridge();
    renderAll();
  });

  $("#btn-clear-fridge").addEventListener("click", () => {
    state.fridge = new Set(["woda"]);
    saveFridge();
    renderAll();
  });

  $$(".pill-mode").forEach((p) => {
    p.addEventListener("click", () => {
      $$(".pill-mode").forEach((x) => x.classList.remove("active"));
      p.classList.add("active");
      state.mode = p.dataset.mode;
      renderRecipes();
    });
  });

  $$(".pill-size").forEach((p) => {
    p.addEventListener("click", () => {
      $$(".pill-size").forEach((x) => x.classList.remove("active"));
      p.classList.add("active");
      state.size = p.dataset.size;
      renderRecipes();
    });
  });

  $$(".pill-msize").forEach((p) => {
    p.addEventListener("click", () => {
      $$(".pill-msize").forEach((x) => x.classList.remove("active"));
      p.classList.add("active");
      state.msize = p.dataset.msize;
      renderMenu();
    });
  });

  $("#btn-reset-filters").addEventListener("click", () => {
    state.mode = "all";
    state.size = "all";
    $$(".pill-mode, .pill-size").forEach((x) => x.classList.remove("active"));
    $('.pill-mode[data-mode="all"]').classList.add("active");
    $('.pill-size[data-size="all"]').classList.add("active");
    renderRecipes();
  });

  $("#modal-close").addEventListener("click", closeRecipeModal);
  $("#modal-backdrop").addEventListener("click", closeRecipeModal);
  $("#info-close").addEventListener("click", closeInfoModal);
  $("#info-backdrop").addEventListener("click", closeInfoModal);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closeRecipeModal(); closeInfoModal(); }
  });

  // Add Recipe Form
  $("#add-recipe-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const title = $("#r-title").value.trim();
    const ingredients = $("#r-ingredients").value
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const parts = line.split("|").map((p) => p.trim());
        return {
          id: normalizeId(parts[0]),
          name: parts[0],
          grams: Number(parts[1]) || 100,
          unit: parts[2] || "g"
        };
      });

    const steps = $("#r-steps").value.split("\n").map((l) => l.trim()).filter(Boolean);

    state.customRecipes.unshift({
      id: `custom_${Date.now()}`,
      title,
      category: $("#r-category").value,
      portionType: $("#r-size").value,
      portionWeightGrams: Number($("#r-weight").value) || 300,
      cookingTimeMinutes: Number($("#r-time").value) || 20,
      timeBreakdown: "",
      difficulty: Number($("#r-difficulty").value) || 5,
      texture: $("#r-texture").value.trim() || "Gładkie purée",
      shortDescription: $("#r-desc").value.trim(),
      imageUrl: $("#r-image").value.trim(),
      ingredients,
      steps,
      dietNote: "Przepis dodany ręcznie."
    });

    saveCustomRecipes();
    renderAll();
    e.target.reset();
    showToast(`+ ${title}`);
  });

  // Sync URL
  $("#btn-save-sync").addEventListener("click", async () => {
    const url = $("#sync-url-input").value.trim();
    if (!url) {
      localStorage.removeItem(STORAGE_KEYS.syncUrl);
      await fetchData("./data/recipes.json", false);
      renderAll();
      return;
    }
    try {
      await fetchData(url, true);
      localStorage.setItem(STORAGE_KEYS.syncUrl, url);
      renderAll();
      showToast("Sync OK ✅");
    } catch (err) {
      showToast(`Sync error: ${err.message}`);
    }
  });

  $("#btn-sync-now").addEventListener("click", async () => {
    const url = localStorage.getItem(STORAGE_KEYS.syncUrl);
    if (!url) {
      await fetchData("./data/recipes.json", false);
      renderAll();
      return;
    }
    try {
      await fetchData(url, true);
      renderAll();
      showToast("Updated ✅");
    } catch (err) {
      showToast(`Sync error: ${err.message}`);
    }
  });

  // Export JSON
  $("#btn-export-json").addEventListener("click", () => {
    const payload = {
      version: "1.1.0",
      updatedAt: new Date().toISOString(),
      ingredients: getMergedIngredients(),
      recipes: getAllRecipes()
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "recipes.json";
    a.click();
    URL.revokeObjectURL(a.href);
    showToast("Downloaded recipes.json");
  });

  // Import JSON
  $("#import-json-input").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.recipes)) throw new Error("No recipes array");
      state.ingredients = data.ingredients || state.ingredients;
      state.recipes = data.recipes;
      localStorage.setItem(STORAGE_KEYS.cachedRemote, JSON.stringify(data));
      renderAll();
      showToast(`Imported ${data.recipes.length} recipes`);
    } catch (err) {
      showToast(`JSON error: ${err.message}`);
    }
    e.target.value = "";
  });
}

function renderAll() {
  updateFavCount();
  renderIngredientGroups();
  updateStickySummary();
  renderRecipes();
  renderMenu();
  renderForbiddenManager();
  renderCustomRecipesList();
  renderFavoritesDrawer();
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

(async function start() {
  loadLocalState();
  applyLanguage();
  applyFontSize();
  bindEvents();
  await initData();
  renderAll();
  registerServiceWorker();
})();
