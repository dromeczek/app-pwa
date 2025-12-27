// ====== PWA / offline ======
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(()=>{}));
}

// ====== Prosty IndexedDB (obrazy jako Blob) ======
const DB_NAME = "magazyn_db";
const DB_VER = 1;
const STORE_IMAGES = "images";

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_IMAGES)) {
        db.createObjectStore(STORE_IMAGES, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbPutImage(id, blob) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_IMAGES, "readwrite");
    tx.objectStore(STORE_IMAGES).put({ id, blob });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbGetImage(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_IMAGES, "readonly");
    const req = tx.objectStore(STORE_IMAGES).get(id);
    req.onsuccess = () => resolve(req.result?.blob || null);
    req.onerror = () => reject(req.error);
  });
}

async function idbDeleteImage(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_IMAGES, "readwrite");
    tx.objectStore(STORE_IMAGES).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ====== Dane (metadata) w localStorage ======
const LS_KEY = "magazyn_state_v1";

function loadState() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return { categories: [] };
    return JSON.parse(raw);
  } catch {
    return { categories: [] };
  }
}
function saveState(state) {
  localStorage.setItem(LS_KEY, JSON.stringify(state));
}

const state = loadState();

// ====== UI refs ======
const viewCategories = document.getElementById("viewCategories");
const viewItems = document.getElementById("viewItems");

const titleEl = document.getElementById("title");
const backBtn = document.getElementById("backBtn");
const rightBtn = document.getElementById("rightBtn");

const catName = document.getElementById("catName");
const addCatBtn = document.getElementById("addCatBtn");
const catList = document.getElementById("catList");

const photoPicker = document.getElementById("photoPicker");
const itemsGrid = document.getElementById("itemsGrid");
const totalQty = document.getElementById("totalQty");

// ====== Navigation ======
let currentCategoryId = null;

function goCategories() {
  currentCategoryId = null;
  titleEl.textContent = "Magazyn";
  backBtn.classList.add("hidden");
  rightBtn.textContent = "Dodaj";
  viewItems.classList.add("hidden");
  viewCategories.classList.remove("hidden");
  renderCategories();
}

function goItems(categoryId) {
  currentCategoryId = categoryId;
  const cat = state.categories.find(c => c.id === categoryId);
  titleEl.textContent = cat?.name || "Kategoria";
  backBtn.classList.remove("hidden");
  rightBtn.textContent = "Zdjęcia";
  viewCategories.classList.add("hidden");
  viewItems.classList.remove("hidden");
  renderItems();
}

// ====== Helpers ======
function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : (Date.now() + "_" + Math.random());
}

function getCurrentCategory() {
  return state.categories.find(c => c.id === currentCategoryId) || null;
}

function computeTotalQty(cat) {
  return (cat?.items || []).reduce((a, it) => a + (it.quantity || 0), 0);
}

// ====== Render: Categories ======
function renderCategories() {
  catList.innerHTML = "";

  if (state.categories.length === 0) {
    const empty = document.createElement("div");
    empty.className = "muted";
    empty.textContent = "Brak kategorii. Dodaj pierwszą u góry.";
    catList.appendChild(empty);
    return;
  }

  for (const cat of state.categories) {
    const card = document.createElement("div");
    card.className = "card";

    const left = document.createElement("div");
    const t = document.createElement("div");
    t.className = "title";
    t.textContent = cat.name;

    const sub = document.createElement("div");
    sub.className = "muted";
    sub.textContent = `Zdjęć: ${cat.items?.length || 0} • Sztuk: ${computeTotalQty(cat)}`;

    left.appendChild(t);
    left.appendChild(sub);

    const actions = document.createElement("div");
    actions.style.display = "flex";
    actions.style.gap = "8px";

    const open = document.createElement("button");
    open.className = "btn primary";
    open.textContent = "Otwórz";
    open.onclick = () => goItems(cat.id);

    const del = document.createElement("button");
    del.className = "btn";
    del.textContent = "Usuń";
    del.onclick = async () => {
      if (!confirm(`Usunąć kategorię "${cat.name}"?`)) return;
      // usuń też obrazy z IDB
      for (const it of (cat.items || [])) await idbDeleteImage(it.imageId);
      state.categories = state.categories.filter(c => c.id !== cat.id);
      saveState(state);
      renderCategories();
    };

    actions.appendChild(open);
    actions.appendChild(del);

    card.appendChild(left);
    card.appendChild(actions);

    catList.appendChild(card);
  }
}

// ====== Render: Items ======
async function renderItems() {
  const cat = getCurrentCategory();
  if (!cat) return goCategories();

  itemsGrid.innerHTML = "";
  totalQty.textContent = `Sztuk: ${computeTotalQty(cat)}`;

  if ((cat.items || []).length === 0) {
    const empty = document.createElement("div");
    empty.className = "muted";
    empty.textContent = "Brak zdjęć. Kliknij w prawym górnym rogu „Zdjęcia”.";
    itemsGrid.appendChild(empty);
    return;
  }

  for (const item of cat.items) {
    const tile = document.createElement("div");
    tile.className = "tile";

    const thumb = document.createElement("div");
    thumb.className = "thumb";

    const topbar = document.createElement("div");
    topbar.className = "topbar";

    const pill = document.createElement("div");
    pill.className = "pill";
    pill.textContent = String(item.quantity ?? 0);

    const trash = document.createElement("button");
    trash.className = "trash";
    trash.textContent = "🗑️";
    trash.onclick = async (e) => {
      e.stopPropagation();
      if (!confirm("Usunąć zdjęcie?")) return;
      await idbDeleteImage(item.imageId);
      cat.items = cat.items.filter(it => it.id !== item.id);
      saveState(state);
      renderItems();
    };

    topbar.appendChild(pill);
    topbar.appendChild(trash);

    const img = document.createElement("img");
    img.alt = "zdjęcie";

    // wczytaj blob z IDB i ustaw jako ObjectURL
    const blob = await idbGetImage(item.imageId);
    if (blob) img.src = URL.createObjectURL(blob);

    thumb.appendChild(img);
    thumb.appendChild(topbar);

    const footer = document.createElement("div");
    footer.className = "tileFooter";

    const qty = document.createElement("input");
    qty.className = "qtyInput";
    qty.inputMode = "numeric";
    qty.pattern = "[0-9]*";
    qty.type = "text"; // na iOS lepiej niż number (kontrola)
    qty.value = String(item.quantity ?? 0);

    qty.addEventListener("focus", () => {
      // zaznacz wszystko po tapnięciu
      setTimeout(() => qty.select(), 0);
    });

    qty.addEventListener("input", () => {
      // filtruj tylko cyfry
      qty.value = qty.value.replace(/[^\d]/g, "");
    });

    qty.addEventListener("blur", () => {
      const v = parseInt(qty.value || "0", 10);
      item.quantity = isNaN(v) ? 0 : Math.max(0, v);
      pill.textContent = String(item.quantity);
      saveState(state);
      totalQty.textContent = `Sztuk: ${computeTotalQty(cat)}`;
    });

    footer.appendChild(qty);
    tile.appendChild(thumb);
    tile.appendChild(footer);

    itemsGrid.appendChild(tile);
  }
}

// ====== Actions ======
addCatBtn.onclick = () => {
  const name = catName.value.trim();
  if (!name) return;
  state.categories.unshift({ id: uid(), name, items: [] });
  saveState(state);
  catName.value = "";
  renderCategories();
};

backBtn.onclick = () => goCategories();

// prawy górny przycisk
rightBtn.onclick = () => {
  if (!currentCategoryId) {
    // w widoku kategorii: dodaj kategorię
    addCatBtn.click();
  } else {
    // w widoku itemów: dodaj zdjęcia
    photoPicker.click();
  }
};

photoPicker.addEventListener("change", async () => {
  const files = [...photoPicker.files];
  photoPicker.value = ""; // reset

  const cat = getCurrentCategory();
  if (!cat) return;

  for (const file of files) {
    const blob = file; // Blob
    const imageId = uid();
    await idbPutImage(imageId, blob);

    cat.items.unshift({
      id: uid(),
      imageId,
      quantity: 0
    });
  }

  saveState(state);
  renderItems();
});

// start
goCategories();
