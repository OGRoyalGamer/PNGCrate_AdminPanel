import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword,
  signInWithPopup, GoogleAuthProvider, signOut,
  updateProfile, sendPasswordResetEmail, verifyBeforeUpdateEmail
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, doc, onSnapshot, addDoc, updateDoc,
  deleteDoc, setDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyA2z2VDMUVUD6MokpeHM6HHqYWTGv8zIaw",
  authDomain: "pngcrate-5db1e.firebaseapp.com",
  projectId: "pngcrate-5db1e",
  storageBucket: "pngcrate-5db1e.firebasestorage.app",
  messagingSenderId: "428514112762",
  appId: "1:428514112762:web:2b4170d3b0c45b9e70c543",
  measurementId: "G-6CG6BC58GH"
};

const CLOUDINARY_CLOUD_NAME = "vqdrm0pq";
const CLOUDINARY_UPLOAD_PRESET = "PNGCrate";

const ALLOWED_ADMINS = [
  "mirzarehanbaig18122006@gmail.com",
  "rehan18122006@gmail.com",
  "rehanbaig18122006@gmail.com"
];

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();

const $ = (id) => document.getElementById(id);
const fmtBytes = (b = 0) => b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(2)} MB`;

let allPngs = [];
let allUsers = [];
let allCategories = ["Minecraft", "Gaming", "Arrows", "Effects", "UI & Icons", "Templates"];
let ctxTargetPng = null;
let syncStarted = false;

function toast(msg, err = false) {
  const wrap = $("adminToastWrap");
  if (!wrap) return;
  wrap.innerHTML = `<div class="toast ${err ? "err" : ""}">${msg}</div>`;
  setTimeout(() => (wrap.innerHTML = ""), 2800);
}

function switchTab(tabId) {
  document.querySelectorAll(".tab-view").forEach((v) => v.classList.remove("active"));
  $(`tab-${tabId}`)?.classList.add("active");
  document.querySelectorAll(".fnav-link").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabId));
  $("navContentDropdown")?.classList.add("hidden");
  $("adminProfileDropdown")?.classList.add("hidden");
  if (tabId === "profile" || tabId === "settings") renderAdminProfileView();
}

// Nav Popovers & Routing
$("navContentDropBtn")?.addEventListener("click", (e) => {
  e.stopPropagation();
  const drop = $("navContentDropdown");
  const isOpen = !drop?.classList.toggle("hidden");
  $("navContentDropBtn")?.classList.toggle("open", isOpen);
  $("navContentDropBtn")?.setAttribute("aria-expanded", String(isOpen));
  $("adminProfileDropdown")?.classList.add("hidden");
});
$("adminProfileBtn")?.addEventListener("click", (e) => {
  e.stopPropagation();
  $("adminProfileDropdown")?.classList.toggle("hidden");
  $("navContentDropdown")?.classList.add("hidden");
  $("navContentDropBtn")?.classList.remove("open");
  $("navContentDropBtn")?.setAttribute("aria-expanded", "false");
});
document.addEventListener("click", () => {
  $("navContentDropdown")?.classList.add("hidden");
  $("navContentDropBtn")?.classList.remove("open");
  $("navContentDropBtn")?.setAttribute("aria-expanded", "false");
  $("adminProfileDropdown")?.classList.add("hidden");
  $("adminCtxMenu")?.classList.add("hidden");
});
document.querySelectorAll("[data-tab]").forEach((el) => el.addEventListener("click", () => switchTab(el.dataset.tab)));
document.querySelectorAll("[data-goto]").forEach((el) => el.addEventListener("click", () => switchTab(el.dataset.goto)));

// Top-Left Logo Click -> Home Page + Full Refresh
$("adminBrandLogo")?.addEventListener("click", (e) => {
  e.preventDefault();
  window.location.href = window.location.pathname;
});

// Auth Gate
onAuthStateChanged(auth, (user) => {
  const email = (user?.email || "").toLowerCase();
  if (user && ALLOWED_ADMINS.includes(email)) {
    $("adminLoginOverlay")?.classList.add("hidden");
    $("adminApp")?.classList.remove("hidden");
    if ($("adminDisplayEmail")) $("adminDisplayEmail").textContent = user.email;
    if ($("adminDisplayName")) $("adminDisplayName").textContent = user.displayName || "Rehan (Admin)";
    if ($("admSetEmail")) $("admSetEmail").value = user.email;
    if (user.photoURL) {
      if ($("adminAvatarImg")) $("adminAvatarImg").src = user.photoURL;
      if ($("admProfAvatar")) $("admProfAvatar").src = user.photoURL;
    }
    startLiveSync();
  } else {
    $("adminLoginOverlay")?.classList.remove("hidden");
    $("adminApp")?.classList.add("hidden");
    if (user) {
      signOut(auth);
      toast("Unauthorized account.", true);
    }
  }
});

$("adminLoginForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await signInWithEmailAndPassword(auth, $("adminEmailInput").value.trim(), $("adminPassInput").value);
  } catch (err) {
    toast(err.message, true);
  }
});
$("adminGoogleLoginBtn")?.addEventListener("click", () =>
  signInWithPopup(auth, googleProvider).catch((e) => toast(e.message, true))
);

// REAL-TIME FIRESTORE SYNC (onSnapshot)
function startLiveSync() {
  if (syncStarted) return;
  syncStarted = true;

  onSnapshot(collection(db, "pngs"), (snap) => {
    allPngs = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    renderStats();
    renderPngGrid();
    renderAnalytics();
    renderAdminProfileView();
  }, (err) => {
    console.error("PNGs sync error:", err);
    toast("Firestore error: " + err.message, true);
  });

  onSnapshot(collection(db, "users"), (snap) => {
    allUsers = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if ($("statTotalUsers")) $("statTotalUsers").textContent = allUsers.length;
    if ($("usersListCount")) $("usersListCount").textContent = allUsers.length;
    renderStats();
    if (typeof updateGoogleStorageUI === "function") updateGoogleStorageUI();
    if ($("adminUsersTbody")) {
      $("adminUsersTbody").innerHTML = allUsers.map((u) => `
        <tr>
          <td>${u.name || "Creator"}</td>
          <td>@${u.username || "user"}</td>
          <td>${u.email || "—"}</td>
          <td>${(u.saved || []).length}</td>
          <td>${(u.likes || []).length}</td>
        </tr>
      `).join("");
    }
  }, (err) => console.error("Users sync error:", err));

  onSnapshot(collection(db, "categories"), (snap) => {
    if (!snap.empty) allCategories = snap.docs.map((d) => d.data().name).filter(Boolean);
    renderCategories();
  }, (err) => console.error("Categories sync error:", err));

  onSnapshot(doc(db, "settings", "siteConfig"), (snap) => {
    if (!snap.exists()) return;
    const cfg = snap.data();
    if ($("ctrlMaintenance")) $("ctrlMaintenance").checked = Boolean(cfg.maintenanceMode);
    if ($("ctrlAnnEnabled")) $("ctrlAnnEnabled").checked = Boolean(cfg.announcementEnabled);
    if ($("ctrlAnnText")) $("ctrlAnnText").value = cfg.announcementText || "";
    if ($("ctrlContactEmail")) $("ctrlContactEmail").value = cfg.contactEmail || "info@pngcrate.com";
    if ($("ctrlCopyright")) $("ctrlCopyright").value = cfg.copyright || "";
  }, (err) => console.error("Settings sync error:", err));
}

function renderStats() {
  const downloads = allPngs.reduce((s, p) => s + (Number(p.downloads) || 0), 0);
  const likes = allPngs.reduce((s, p) => s + (Number(p.likes) || 0), 0);
  const pngBytes = allPngs.reduce((s, p) => s + (Number(p.fileSize) || 0), 0);
  const userBytes = allUsers.length * 4096;
  const metaBytes = Math.max(allPngs.length * 1024, 2048);
  const bytes = pngBytes + userBytes + metaBytes;
  const pct = Math.min(100, (bytes / (1024 * 1024 * 1024)) * 100);

  if ($("statTotalPngs")) $("statTotalPngs").textContent = allPngs.length;
  if ($("pngsListCount")) $("pngsListCount").textContent = allPngs.length;
  if ($("statTotalDownloads")) $("statTotalDownloads").textContent = downloads;
  if ($("statTotalLikes")) $("statTotalLikes").textContent = likes;
  if ($("statTotalCats")) $("statTotalCats").textContent = allCategories.length;
  if ($("statStorageUsed")) $("statStorageUsed").textContent = fmtBytes(bytes);
  if ($("storagePctLabel")) $("storagePctLabel").textContent = `${pct.toFixed(1)}%`;
  if ($("storageProgressFill")) $("storageProgressFill").style.width = `${Math.max(pct, bytes > 0 ? 1 : 0)}%`;
}

function openCardCtx(p, x, y) {
  ctxTargetPng = p;
  const m = $("adminCtxMenu");
  if (!m) return;
  m.classList.remove("hidden");
  m.style.left = `${Math.min(x, window.innerWidth - 180)}px`;
  m.style.top = `${Math.min(y, window.innerHeight - 140)}px`;
}

function renderPngGrid() {
  const q = ($("adminPngSearch")?.value || "").trim().toLowerCase();
  const list = q ? allPngs.filter((p) => (p.title || "").toLowerCase().includes(q) || (p.category || "").toLowerCase().includes(q)) : allPngs;
  const grid = $("adminPngGrid");
  if (!grid) return;
  grid.innerHTML = "";
  list.forEach((p) => {
    const card = document.createElement("article");
    card.className = "png-card";
    card.innerHTML = `
      <div class="png-card-stage"><img src="${p.imageUrl}" alt="${p.title || ""}" loading="lazy" /></div>
      <div class="png-card-body"><div class="png-card-title">${p.title || "Untitled"}</div></div>
    `;
    card.addEventListener("contextmenu", (e) => { e.preventDefault(); e.stopPropagation(); openCardCtx(p, e.clientX, e.clientY); });
    card.addEventListener("click", (e) => { e.stopPropagation(); openCardCtx(p, e.clientX, e.clientY); });
    grid.appendChild(card);
  });
}
$("adminPngSearch")?.addEventListener("input", renderPngGrid);

function renderAdminProfileView() {
  const q = ($("admProfSearch")?.value || "").trim().toLowerCase();
  const list = q ? allPngs.filter((p) => (p.title || "").toLowerCase().includes(q)) : allPngs;
  const totalDl = allPngs.reduce((s, p) => s + (Number(p.downloads) || 0), 0);
  const bytes = allPngs.reduce((s, p) => s + (Number(p.fileSize) || 0), 0);
  const pct = Math.min(100, (bytes / (1024 * 1024 * 1024)) * 100);

  if ($("admProfUploads")) $("admProfUploads").textContent = allPngs.length;
  if ($("admProfDownloads")) $("admProfDownloads").textContent = totalDl;
  if ($("admProfGridCount")) $("admProfGridCount").textContent = allPngs.length;
  if ($("admSetEmail")) $("admSetEmail").value = auth.currentUser?.email || "";
  if ($("admSetStorageUsed")) $("admSetStorageUsed").textContent = `${fmtBytes(bytes)} / 1 GB`;
  if ($("admSetStoragePct")) $("admSetStoragePct").textContent = `${pct.toFixed(1)}%`;
  if ($("admSetStorageFill")) $("admSetStorageFill").style.width = `${Math.max(pct, bytes > 0 ? 1 : 0)}%`;

  const grid = $("adminProfilePngGrid");
  if (!grid) return;
  grid.innerHTML = "";
  list.forEach((p) => {
    const card = document.createElement("article");
    card.className = "png-card";
    card.innerHTML = `
      <div class="png-card-stage"><img src="${p.imageUrl}" alt="${p.title || ""}" loading="lazy" /></div>
      <div class="png-card-body"><div class="png-card-title">${p.title || "Untitled"}</div></div>
    `;
    card.addEventListener("contextmenu", (e) => { e.preventDefault(); e.stopPropagation(); openCardCtx(p, e.clientX, e.clientY); });
    card.addEventListener("click", (e) => { e.stopPropagation(); openCardCtx(p, e.clientX, e.clientY); });
    grid.appendChild(card);
  });
}
$("admProfSearch")?.addEventListener("input", renderAdminProfileView);

function renderCategories() {
  const opts = allCategories.map((c) => `<option value="${c}">${c}</option>`).join("");
  if ($("aUpCategory")) $("aUpCategory").innerHTML = opts;
  if ($("editPngCategory")) $("editPngCategory").innerHTML = opts;
  if ($("categoriesList")) $("categoriesList").innerHTML = allCategories.map((c) => `<span class="cat-chip">${c}</span>`).join("");
}

function renderAnalytics() {
  const topDl = [...allPngs].sort((a, b) => (b.downloads || 0) - (a.downloads || 0)).slice(0, 8);
  const topLk = [...allPngs].sort((a, b) => (b.likes || 0) - (a.likes || 0)).slice(0, 8);
  if ($("topDownloadedList")) $("topDownloadedList").innerHTML = topDl.map((p) => `<div class="rank-row"><span>${p.title}</span><strong>${p.downloads || 0} dl</strong></div>`).join("");
  if ($("topLikedList")) $("topLikedList").innerHTML = topLk.map((p) => `<div class="rank-row"><span>${p.title}</span><strong>${p.likes || 0} likes</strong></div>`).join("");
}

// Context Menu Actions (Safe null checks)
$("ctxCopyPngBtn")?.addEventListener("click", async () => {
  if (!ctxTargetPng) return;
  try {
    const blob = await (await fetch(ctxTargetPng.imageUrl)).blob();
    await navigator.clipboard.write([new ClipboardItem({ [blob.type || "image/png"]: blob })]);
    toast("PNG copied to clipboard!");
  } catch {
    await navigator.clipboard.writeText(ctxTargetPng.imageUrl).catch(() => {});
    toast("PNG link copied!");
  }
});

$("ctxDownloadPngBtn")?.addEventListener("click", async () => {
  if (!ctxTargetPng) return;
  try {
    const blob = await (await fetch(ctxTargetPng.imageUrl)).blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${ctxTargetPng.slug || "pngcrate-image"}.png`;
    a.click();
    toast("Download started!");
  } catch {
    window.open(ctxTargetPng.imageUrl, "_blank");
  }
});

$("ctxEditBtn")?.addEventListener("click", () => {
  if (!ctxTargetPng) return;
  $("editPngId").value = ctxTargetPng.id;
  $("editPngTitle").value = ctxTargetPng.title || "";
  $("editPngTags").value = (ctxTargetPng.tags || []).join(", ");
  $("editPngModal")?.classList.remove("hidden");
});
$("editPngCancelBtn")?.addEventListener("click", () => $("editPngModal")?.classList.add("hidden"));
$("editPngForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = $("editPngId").value;
  const tags = $("editPngTags").value.split(",").map((t) => t.trim()).filter(Boolean);
  await updateDoc(doc(db, "pngs", id), {
    title: $("editPngTitle").value.trim(),
    tags
  });
  $("editPngModal")?.classList.add("hidden");
  toast("PNG updated live!");
});
let pendingDeletePng = null;

$("ctxDeleteBtn")?.addEventListener("click", () => {
  if (!ctxTargetPng) return;
  pendingDeletePng = ctxTargetPng;
  if ($("deletePngNameText")) $("deletePngNameText").textContent = `"${pendingDeletePng.title || "Untitled"}"`;
  $("adminCtxMenu")?.classList.add("hidden");
  $("deletePngModal")?.classList.remove("hidden");
});

$("deletePngCancelBtn")?.addEventListener("click", () => {
  pendingDeletePng = null;
  $("deletePngModal")?.classList.add("hidden");
});

$("deletePngConfirmBtn")?.addEventListener("click", async () => {
  if (!pendingDeletePng) return;
  const target = pendingDeletePng;
  pendingDeletePng = null;
  $("deletePngModal")?.classList.add("hidden");
  const { id, ...cleanData } = target;
  await setDoc(doc(db, "deleted_pngs", id), { ...cleanData, deletedAt: serverTimestamp() });
  await deleteDoc(doc(db, "pngs", id));
  toast("Moved to Deleted PNGs Bin!");
});

// Upload PNG
$("adminUploadForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("aUpSubmitBtn");
  btn.disabled = true;
  try {
    let imageUrl = $("aUpUrl").value.trim();
    let fileSize = 0;
    const file = $("aUpFile").files[0];
    if (file) {
      fileSize = file.size;
      const fd = new FormData();
      fd.append("file", file);
      fd.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
      const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`, { method: "POST", body: fd });
      const data = await res.json();
      imageUrl = data.secure_url;
    }
    if (!imageUrl) throw new Error("Select a file or paste an image URL.");
    const title = $("aUpTitle").value.trim();
    const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString().slice(-4)}`;
    await addDoc(collection(db, "pngs"), {
      title, slug, imageUrl,
      category: "General",
      tags: $("aUpTags").value.split(",").map((t) => t.trim()).filter(Boolean),
      description: $("aUpDesc").value.trim(),
      fileSize, sizeText: fmtBytes(fileSize), format: "PNG",
      downloads: 0, likes: 0, isAdminUpload: true,
      uploaderId: "admin", uploaderName: "PNGCrate Official", uploaderUsername: "admin",
      createdAt: serverTimestamp()
    });
    e.target.reset();
    toast("PNG published live!");
  } catch (err) { toast(err.message, true); }
  btn.disabled = false;
});

// Add Category
$("addCategoryForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("newCatInput").value.trim();
  if (!name) return;
  await addDoc(collection(db, "categories"), { name });
  $("newCatInput").value = "";
  toast("Category added!");
});

// Save Live Site Controls
$("siteControlsForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  await setDoc(doc(db, "settings", "siteConfig"), {
    maintenanceMode: $("ctrlMaintenance").checked,
    announcementEnabled: $("ctrlAnnEnabled").checked,
    announcementText: $("ctrlAnnText").value.trim(),
    contactEmail: $("ctrlContactEmail").value.trim(),
    copyright: $("ctrlCopyright").value.trim()
  }, { merge: true });
  toast("Live site controls updated!");
});

// Settings 4-Tab Switcher
document.querySelectorAll(".m-set-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".m-set-tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".m-set-panel").forEach((p) => p.classList.add("hidden"));
    tab.classList.add("active");
    $(`stab-${tab.dataset.stab}`)?.classList.remove("hidden");
  });
});

// Profile Name/Username Save
$("admSetProfileForm")?.addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("admSetName").value.trim() || "Rehan";
  const user = $("admSetUsername").value.trim() || "admin";
  if ($("admProfName")) $("admProfName").textContent = name;
  if ($("admProfHandle")) $("admProfHandle").textContent = `@${user}`;
  toast("Profile updated!");
});

// Appearance Toggle
document.querySelectorAll("[data-adm-theme]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const mode = btn.dataset.admTheme;
    document.documentElement.setAttribute("data-theme", mode);
    document.querySelectorAll("[data-adm-theme]").forEach((b) => b.classList.toggle("active", b === btn));
    toast(`Theme switched to ${mode}`);
  });
});

// Export CSV
$("adminExportCsvBtn")?.addEventListener("click", () => {
  const rows = [["Title", "Category", "Downloads", "Likes", "URL"]];
  allPngs.forEach((p) => rows.push([`"${(p.title || "").replace(/"/g, '""')}"`, p.category || "", p.downloads || 0, p.likes || 0, p.imageUrl || ""]));
  const blob = new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "pngcrate-export.csv";
  a.click();
});

// Confirm Logout Modal
const openLogoutModal = () => $("admLogoutModal")?.classList.remove("hidden");
$("adminLogoutBtn")?.addEventListener("click", (e) => { e.stopImmediatePropagation(); openLogoutModal(); }, true);
$("admSetLogoutBtn")?.addEventListener("click", openLogoutModal);
$("admLogoutCancelBtn")?.addEventListener("click", () => $("admLogoutModal")?.classList.add("hidden"));
$("admLogoutConfirmBtn")?.addEventListener("click", () => {
  $("admLogoutModal")?.classList.add("hidden");
  signOut(auth);
});

/* ===== COMPACT SEARCH BAR: CLEAR (X) + LIVE SUGGESTIONS + FILL ARROW ===== */
function setupAdminSearch(inputId, clearId, sugId, onChangeFn) {
  const input = $(inputId);
  const clearBtn = $(clearId);
  const sugBox = $(sugId);
  if (!input || !clearBtn || !sugBox) return;

  function renderSuggestions() {
    const q = input.value.trim().toLowerCase();
    clearBtn.classList.toggle("hidden", !input.value.length);

    if (!q) {
      sugBox.classList.add("hidden");
      sugBox.innerHTML = "";
      return;
    }

    const pool = [...new Set([
      ...allPngs.map((p) => p.title).filter(Boolean),
      ...allCategories
    ])];
    const matches = pool
      .filter((t) => t.toLowerCase().includes(q))
      .slice(0, 6);

    if (!matches.length) {
      sugBox.classList.add("hidden");
      sugBox.innerHTML = "";
      return;
    }

    sugBox.innerHTML = "";
    matches.forEach((text) => {
      const row = document.createElement("div");
      row.className = "m-sug-row";

      const span = document.createElement("span");
      span.className = "m-sug-text";
      span.textContent = text;
      span.addEventListener("click", () => {
        input.value = text;
        clearBtn.classList.remove("hidden");
        sugBox.classList.add("hidden");
        onChangeFn();
      });

      const fillBtn = document.createElement("button");
      fillBtn.type = "button";
      fillBtn.className = "m-sug-fill";
      fillBtn.title = "Fill into search bar";
      fillBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="17" y1="17" x2="7" y2="7"/><polyline points="7 17 7 7 17 7"/></svg>`;
      fillBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        input.value = text;
        clearBtn.classList.remove("hidden");
        input.focus();
        onChangeFn();
        renderSuggestions();
      });

      row.appendChild(span);
      row.appendChild(fillBtn);
      sugBox.appendChild(row);
    });
    sugBox.classList.remove("hidden");
  }

  input.addEventListener("input", () => {
    renderSuggestions();
    onChangeFn();
  });
  input.addEventListener("focus", renderSuggestions);

  clearBtn.addEventListener("click", () => {
    input.value = "";
    clearBtn.classList.add("hidden");
    sugBox.classList.add("hidden");
    input.focus();
    onChangeFn();
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(`[data-search-for="${inputId}"]`)) {
      sugBox.classList.add("hidden");
    }
  });
}

setupAdminSearch("adminPngSearch", "adminPngSearchClear", "adminPngSearchSug", renderPngGrid);
setupAdminSearch("admProfSearch", "admProfSearchClear", "admProfSearchSug", renderAdminProfileView);

/* ===== MODRINTH MILLISECOND LOADER + DRAG/DROP PREVIEW + CLEAN NAME + WORKING TAGS ===== */
function triggerModrinthLoader() {
  const bar = $("mTopLoader");
  if (!bar) return;
  bar.classList.remove("run");
  void bar.offsetWidth;
  bar.classList.add("run");
}

// Fire top loader instantly whenever any Upload tab/button is clicked
document.querySelectorAll('[data-tab="upload"], [data-goto="upload"]').forEach((btn) => {
  btn.addEventListener("click", triggerModrinthLoader);
});

// Clean Filename: remove extension, replace _ / - / . with spaces, Capitalize First Letters
function formatCleanPngName(rawName = "") {
  const noExt = rawName.replace(/\.[^/.]+$/, "");
  const spaced = noExt.replace(/[._-]+/g, " ").replace(/\s+/g, " ").trim();
  if (!spaced) return "Untitled";
  return spaced.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

// Drag & Drop + File Picker + Live Preview
let uploadTags = [];
function renderUploadTags() {
  const chips = $("aUpTagsChips");
  const hidden = $("aUpTags");
  if (!chips || !hidden) return;
  hidden.value = uploadTags.join(", ");
  chips.innerHTML = "";
  uploadTags.forEach((tag, idx) => {
    const el = document.createElement("span");
    el.className = "m-tag-chip";
    el.innerHTML = `${tag} <button type="button" aria-label="Remove tag">&times;</button>`;
    el.querySelector("button").addEventListener("click", () => {
      uploadTags.splice(idx, 1);
      renderUploadTags();
    });
    chips.appendChild(el);
  });
}

function addUploadTag(raw) {
  const t = raw.trim().replace(/,+$/g, "");
  if (!t || uploadTags.includes(t)) return;
  uploadTags.push(t);
  renderUploadTags();
}

$("aUpTagsBox")?.addEventListener("click", () => $("aUpTagEntry")?.focus());
$("aUpTagEntry")?.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === ",") {
    e.preventDefault();
    addUploadTag(e.target.value);
    e.target.value = "";
  } else if (e.key === "Backspace" && !e.target.value && uploadTags.length) {
    uploadTags.pop();
    renderUploadTags();
  }
});
$("aUpTagEntry")?.addEventListener("blur", (e) => {
  if (e.target.value.trim()) {
    addUploadTag(e.target.value);
    e.target.value = "";
  }
});

function showUploadPreview(fileOrUrl, rawName) {
  const empty = $("aUpEmptyState");
  const prev = $("aUpPreviewState");
  const img = $("aUpPreviewImg");
  const nameEl = $("aUpPreviewName");
  if (!empty || !prev || !img || !nameEl) return;

  const cleanName = formatCleanPngName(rawName || "PNG Image");
  img.src = typeof fileOrUrl === "string" ? fileOrUrl : URL.createObjectURL(fileOrUrl);
  nameEl.textContent = cleanName;
  empty.classList.add("hidden");
  prev.classList.remove("hidden");

  if ($("aUpTitle") && !$("aUpTitle").value.trim()) {
    $("aUpTitle").value = cleanName;
  }
}

$("aUpPickBtn")?.addEventListener("click", () => $("aUpFile")?.click());
$("aUpChangeBtn")?.addEventListener("click", () => $("aUpFile")?.click());

$("aUpFile")?.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (file) showUploadPreview(file, file.name);
});

$("aUpUrl")?.addEventListener("input", (e) => {
  const url = e.target.value.trim();
  if (url.startsWith("http")) {
    const filePart = url.split("/").pop()?.split("?")[0] || "PNG Image";
    showUploadPreview(url, filePart);
  }
});

const dropZone = $("aUpDropZone");
if (dropZone) {
  ["dragenter", "dragover"].forEach((evt) => {
    dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropZone.classList.add("drag-over");
    });
  });
  ["dragleave", "drop"].forEach((evt) => {
    dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropZone.classList.remove("drag-over");
    });
  });
  dropZone.addEventListener("drop", (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    const dt = new DataTransfer();
    dt.items.add(file);
    $("aUpFile").files = dt.files;
    showUploadPreview(file, file.name);
  });
}

/* ===== MODRINTH PROFILE: EDIT BUTTON + 3-DOTS MENU (MY PROFILE + SIGN OUT CONFIRM) ===== */
$("admProfEditBtn")?.addEventListener("click", () => {
  switchTab("settings");
  document.querySelectorAll(".m-set-tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.stab === "adm-profile");
  });
  document.querySelectorAll(".m-set-panel").forEach((p) => {
    p.classList.toggle("hidden", p.id !== "stab-adm-profile");
  });
});

$("admProfMoreBtn")?.addEventListener("click", (e) => {
  e.stopPropagation();
  $("admProfMoreMenu")?.classList.toggle("hidden");
});

$("admProfLogoutBtn")?.addEventListener("click", (e) => {
  e.stopPropagation();
  $("admProfMoreMenu")?.classList.add("hidden");
  openLogoutModal();
});

document.addEventListener("click", () => {
  $("admProfMoreMenu")?.classList.add("hidden");
});

/* ===== LIVE MAIN-SITE PROFILE SYNC + FIREBASE EMAIL/PASSWORD LINKS ===== */
let pendingAdminPhotoFile = null;

function syncAdminProfileUI(data = {}) {
  const user = auth.currentUser;
  const name = data.name || user?.displayName || "Rehan";
  const username = data.username || "admin";
  const photo = data.photoURL || data.avatar || user?.photoURL || "PNGCrate.jpg";
  const email = user?.email || data.email || "";

  if ($("admSetName")) $("admSetName").value = name;
  if ($("admSetUsername")) $("admSetUsername").value = username;
  if ($("admSetEmail")) $("admSetEmail").value = email;
  if ($("admSetAvatarPreview")) $("admSetAvatarPreview").src = photo;
  if ($("adminAvatarImg")) $("adminAvatarImg").src = photo;
  if ($("admProfAvatar")) $("admProfAvatar").src = photo;
  if ($("admProfName")) $("admProfName").textContent = name;
  if ($("admProfHandle")) $("admProfHandle").textContent = `@${username}`;
}

// Start real-time listener on your main-site user doc
onAuthStateChanged(auth, (user) => {
  if (!user) return;
  onSnapshot(doc(db, "users", user.uid), (snap) => {
    syncAdminProfileUI(snap.exists() ? snap.data() : {});
  });
});

// Profile Photo Picker
$("admSetAvatarPickBtn")?.addEventListener("click", () => $("admSetAvatarFile")?.click());
$("admSetAvatarFile")?.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  pendingAdminPhotoFile = file;
  if ($("admSetAvatarPreview")) $("admSetAvatarPreview").src = URL.createObjectURL(file);
});

// Save Name, Username & Photo -> LIVE to Firestore users/{uid} + Firebase Auth
$("admSetProfileForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  e.stopImmediatePropagation();
  const user = auth.currentUser;
  if (!user) return;

  const btn = $("admSetProfileSaveBtn");
  if (btn) btn.disabled = true;

  try {
    const name = $("admSetName").value.trim() || "Rehan";
    const username = $("admSetUsername").value.trim().replace(/^@/, "") || "admin";
    let photoURL = user.photoURL || "";

    if (pendingAdminPhotoFile) {
      const fd = new FormData();
      fd.append("file", pendingAdminPhotoFile);
      fd.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
      const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`, { method: "POST", body: fd });
      const data = await res.json();
      if (data.secure_url) photoURL = data.secure_url;
      pendingAdminPhotoFile = null;
    }

    await setDoc(doc(db, "users", user.uid), {
      name,
      username,
      photoURL,
      email: user.email
    }, { merge: true });

    await updateProfile(user, { displayName: name, photoURL: photoURL || undefined }).catch(() => {});
    toast("Profile synced live to Main Website & Admin Panel!");
  } catch (err) {
    toast(err.message, true);
  }
  if (btn) btn.disabled = false;
}, true);

// Send Firebase Password Reset Link to Current Email
$("admSendPassLinkBtn")?.addEventListener("click", async () => {
  const email = auth.currentUser?.email;
  if (!email) return toast("No active email found.", true);
  try {
    await sendPasswordResetEmail(auth, email);
    toast(`Password reset link sent to ${email}`);
  } catch (err) {
    toast(err.message, true);
  }
});

// Send Firebase Email Change Verification Link
$("admSendEmailLinkBtn")?.addEventListener("click", async () => {
  const user = auth.currentUser;
  const newEmail = ($("admNewEmailInput")?.value || "").trim();
  if (!user || !newEmail) return toast("Enter a valid new email address.", true);
  try {
    await verifyBeforeUpdateEmail(user, newEmail);
    $("admNewEmailInput").value = "";
    toast(`Verification link sent to ${newEmail}`);
  } catch (err) {
    if (err.code === "auth/requires-recent-login") {
      toast("Please sign out and sign in again, then retry.", true);
    } else {
      toast(err.message, true);
    }
  }
});

/* ===== GOOGLE-STYLE RAINBOW STORAGE + 4 CARDS + DELETED PNGs BIN ===== */
let deletedPngs = [];
const ONE_GB = 1024 * 1024 * 1024;
const HD_THRESHOLD = 500 * 1024; // 500 KB+

function updateGoogleStorageUI() {
  const stdPngs = allPngs.filter((p) => (Number(p.fileSize) || 0) < HD_THRESHOLD);
  const hdPngs = allPngs.filter((p) => (Number(p.fileSize) || 0) >= HD_THRESHOLD);

  const stdBytes = stdPngs.reduce((s, p) => s + (Number(p.fileSize) || 0), 0);
  const hdBytes = hdPngs.reduce((s, p) => s + (Number(p.fileSize) || 0), 0);
  const userBytes = allUsers.length * 4096; // ~4 KB per account metadata
  const metaBytes = Math.max(allPngs.length * 1024, 2048); // ~1 KB Firestore doc meta
  const totalBytes = stdBytes + hdBytes + userBytes + metaBytes;

  const pct = (val) => Math.min(100, (val / ONE_GB) * 100);
  const totalPct = pct(totalBytes);

  if ($("gSegBlue")) $("gSegBlue").style.width = `${stdBytes ? Math.max(pct(stdBytes), 1.5) : 0}%`;
  if ($("gSegGreen")) $("gSegGreen").style.width = `${hdBytes ? Math.max(pct(hdBytes), 1.5) : 0}%`;
  if ($("gSegYellow")) $("gSegYellow").style.width = `${userBytes ? Math.max(pct(userBytes), 1.2) : 0}%`;
  if ($("gSegRed")) $("gSegRed").style.width = `${metaBytes ? Math.max(pct(metaBytes), 1) : 0}%`;

  if ($("admSetStorageUsed")) $("admSetStorageUsed").textContent = `${fmtBytes(totalBytes)} / 1 GB`;
  if ($("admSetStoragePct")) $("admSetStoragePct").textContent = `${totalPct.toFixed(2)}% used`;

  if ($("gSizeStd")) $("gSizeStd").textContent = fmtBytes(stdBytes);
  if ($("gCountStd")) $("gCountStd").textContent = `${stdPngs.length} files`;
  if ($("gSizeHd")) $("gSizeHd").textContent = fmtBytes(hdBytes);
  if ($("gCountHd")) $("gCountHd").textContent = `${hdPngs.length} files`;
  if ($("gSizeUsers")) $("gSizeUsers").textContent = fmtBytes(userBytes);
  if ($("gCountUsers")) $("gCountUsers").textContent = `${allUsers.length} accounts`;
  if ($("gSizeMeta")) $("gSizeMeta").textContent = fmtBytes(metaBytes);
}

function renderDeletedBin() {
  const grid = $("binPngGrid");
  if ($("binCount")) $("binCount").textContent = deletedPngs.length;
  if (!grid) return;

  if (!deletedPngs.length) {
    grid.innerHTML = `<p class="muted" style="grid-column:1/-1;">Bin is empty.</p>`;
    return;
  }

  grid.innerHTML = "";
  deletedPngs.forEach((p) => {
    const card = document.createElement("div");
    card.className = "bin-card";
    card.innerHTML = `
      <div class="bin-stage"><img src="${p.imageUrl}" alt="${p.title || ""}" loading="lazy" /></div>
      <div class="bin-title">${p.title || "Untitled"}</div>
      <div class="bin-actions">
        <button type="button" class="bin-restore-btn m-press">Restore</button>
        <button type="button" class="bin-del-btn m-press">Delete</button>
      </div>
    `;

    card.querySelector(".bin-restore-btn").addEventListener("click", async (e) => {
      e.stopPropagation();
      const { id, deletedAt, ...restoreData } = p;
      await setDoc(doc(db, "pngs", id), restoreData);
      await deleteDoc(doc(db, "deleted_pngs", id));
      toast(`Restored "${p.title || "PNG"}" live!`);
    });

    card.querySelector(".bin-del-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      openBinSingleDeleteModal(p);
    });

    card.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openBinCtx(p, e.clientX, e.clientY);
    });

    grid.appendChild(card);
  });
}

// Live listener for Deleted PNGs Bin
onAuthStateChanged(auth, (user) => {
  if (!user) return;
  onSnapshot(collection(db, "deleted_pngs"), (snap) => {
    deletedPngs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderDeletedBin();
    updateGoogleStorageUI();
  });
});

// Keep Storage UI synced whenever opening Settings -> Storage
document.querySelectorAll('[data-tab="settings"], [data-stab="adm-storage"]').forEach((el) => {
  el.addEventListener("click", () => setTimeout(() => {
    updateGoogleStorageUI();
    renderDeletedBin();
  }, 50));
});

// Restore All Bin PNGs
$("binRestoreAllBtn")?.addEventListener("click", async () => {
  if (!deletedPngs.length) return toast("Bin is already empty.");
  for (const p of [...deletedPngs]) {
    const { id, deletedAt, ...restoreData } = p;
    await setDoc(doc(db, "pngs", id), restoreData);
    await deleteDoc(doc(db, "deleted_pngs", id));
  }
  toast("All PNGs restored live!");
});

/* ===== BIN CONTEXT MENU + SINGLE DELETE CONFIRM + CLEAR BIN CONFIRM ===== */
let binCtxTarget = null;
let pendingBinDelTarget = null;

function openBinCtx(p, x, y) {
  binCtxTarget = p;
  $("adminCtxMenu")?.classList.add("hidden");
  const m = $("binCtxMenu");
  if (!m) return;
  m.classList.remove("hidden");
  m.style.left = `${Math.min(x, window.innerWidth - 180)}px`;
  m.style.top = `${Math.min(y, window.innerHeight - 110)}px`;
}

function openBinSingleDeleteModal(p) {
  pendingBinDelTarget = p;
  if ($("binSingleDelName")) $("binSingleDelName").textContent = `"${p.title || "Untitled"}"`;
  $("binCtxMenu")?.classList.add("hidden");
  $("binSingleDelModal")?.classList.remove("hidden");
}

document.addEventListener("click", () => {
  $("binCtxMenu")?.classList.add("hidden");
});

$("binCtxRestoreBtn")?.addEventListener("click", async () => {
  if (!binCtxTarget) return;
  const p = binCtxTarget;
  binCtxTarget = null;
  const { id, deletedAt, ...restoreData } = p;
  await setDoc(doc(db, "pngs", id), restoreData);
  await deleteDoc(doc(db, "deleted_pngs", id));
  toast(`Restored "${p.title || "PNG"}" live!`);
});

$("binCtxDeleteBtn")?.addEventListener("click", () => {
  if (!binCtxTarget) return;
  openBinSingleDeleteModal(binCtxTarget);
});

$("binSingleDelCancelBtn")?.addEventListener("click", () => {
  pendingBinDelTarget = null;
  $("binSingleDelModal")?.classList.add("hidden");
});

$("binSingleDelConfirmBtn")?.addEventListener("click", async () => {
  if (!pendingBinDelTarget) return;
  const target = pendingBinDelTarget;
  pendingBinDelTarget = null;
  $("binSingleDelModal")?.classList.add("hidden");
  await deleteDoc(doc(db, "deleted_pngs", target.id));
  toast(`Permanently deleted "${target.title || "PNG"}".`);
});

// Clear Bin (with Confirmation Modal)
$("binClearAllBtn")?.addEventListener("click", () => {
  if (!deletedPngs.length) return toast("Bin is already empty.");
  if ($("binClearCountText")) $("binClearCountText").textContent = `all ${deletedPngs.length} PNGs`;
  $("binClearModal")?.classList.remove("hidden");
});

$("binClearCancelBtn")?.addEventListener("click", () => {
  $("binClearModal")?.classList.add("hidden");
});

$("binClearConfirmBtn")?.addEventListener("click", async () => {
  $("binClearModal")?.classList.add("hidden");
  for (const p of [...deletedPngs]) {
    await deleteDoc(doc(db, "deleted_pngs", p.id));
  }
  toast("Bin cleared permanently!");
});

// Dashboard "Storage Used" Card -> Direct Settings > Storage tab
$("kpiStorageCard")?.addEventListener("click", () => {
  switchTab("settings");
  document.querySelectorAll(".m-set-tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.stab === "adm-storage");
  });
  document.querySelectorAll(".m-set-panel").forEach((p) => {
    p.classList.toggle("hidden", p.id !== "stab-adm-storage");
  });
  updateGoogleStorageUI();
  renderDeletedBin();
});
