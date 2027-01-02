import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword,
  signInWithPopup, GoogleAuthProvider, signOut,
  updateProfile, sendPasswordResetEmail, verifyBeforeUpdateEmail
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, doc, getDocs, onSnapshot, addDoc, updateDoc,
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

/* ===== REAL-TIME ANALYTICS DASHBOARD (ADMIN PANEL) ===== */
function fmtTimeAgo(ts) {
  const ms = ts?.toMillis?.() || 0;
  if (!ms) return "just now";
  const diff = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(ms).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

function renderMapList(containerId, obj = {}) {
  const el = $(containerId);
  if (!el) return;
  const entries = Object.entries(obj || {}).sort((a, b) => Number(b[1]) - Number(a[1])).slice(0, 10);
  if (!entries.length) {
    el.innerHTML = `<p class="muted">No data yet.</p>`;
    return;
  }
  el.innerHTML = entries
    .map(([name, count]) => `<div class="an-row"><span>${name}</span><strong>${count}</strong></div>`)
    .join("");
}

function startAdminAnalyticsListeners() {
  // 1. Summary KPIs
  onSnapshot(doc(db, "analytics", "summary"), (snap) => {
    const d = snap.exists() ? snap.data() : {};
    if ($("anSiteViews")) $("anSiteViews").textContent = d.totalSiteViews || 0;
    if ($("anPngViews")) $("anPngViews").textContent = d.totalPngViews || 0;
    if ($("anDownloads")) $("anDownloads").textContent = d.totalDownloads || 0;
    if ($("anCopies")) $("anCopies").textContent = d.totalCopies || 0;
    if ($("anLogins")) $("anLogins").textContent = d.todayLogins || 0;
  });

  // 2. Active Users (Presence within last 2 minutes)
  onSnapshot(collection(db, "presence"), (snap) => {
    const now = Date.now();
    const active = snap.docs
      .map((d) => d.data())
      .filter((p) => {
        const ms = p.lastSeen?.toMillis?.() || 0;
        return !ms || now - ms < 120000;
      });
    const logged = active.filter((p) => p.isLoggedIn).length;
    const guests = active.length - logged;
    if ($("anActiveNow")) $("anActiveNow").textContent = active.length;
    if ($("anActiveSub")) $("anActiveSub").textContent = `${logged} logged in · ${guests} guest`;
  });

  // 3. Countries, States & Devices
  onSnapshot(doc(db, "analytics", "geo"), (snap) => {
    const d = snap.exists() ? snap.data() : {};
    renderMapList("anCountriesList", d.countries);
    renderMapList("anStatesList", d.states);
    renderMapList("anDevicesList", d.devices);
  });

  // 4. Recent Logins
  onSnapshot(collection(db, "login_logs"), (snap) => {
    const el = $("anLoginLogs");
    if (!el) return;
    const list = snap.docs
      .map((d) => d.data())
      .sort((a, b) => (b.loggedInAt?.toMillis?.() || 0) - (a.loggedInAt?.toMillis?.() || 0))
      .slice(0, 15);
    if (!list.length) {
      el.innerHTML = `<p class="muted">No logins logged yet.</p>`;
      return;
    }
    el.innerHTML = list.map((l) => `
      <div class="an-log-item">
        <div class="an-log-meta">
          <b>${l.name || l.username || "User"} (${l.device || "PC"})</b>
          <span>${l.email || ""} · ${l.state || ""}, ${l.country || ""}</span>
        </div>
        <span class="muted" style="font-size:0.74rem;flex-shrink:0;">${fmtTimeAgo(l.loggedInAt)}</span>
      </div>
    `).join("");
  });

  // 5. Recent Downloads & Copies
  onSnapshot(collection(db, "download_logs"), (snap) => {
    const el = $("anDownloadLogs");
    if (!el) return;
    const list = snap.docs
      .map((d) => d.data())
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      .slice(0, 15);
    if (!list.length) {
      el.innerHTML = `<p class="muted">No downloads logged yet.</p>`;
      return;
    }
    el.innerHTML = list.map((l) => `
      <div class="an-log-item">
        <div class="an-log-meta">
          <b>${l.pngTitle || "PNG"}</b>
          <span>${l.userName || "Guest"} · ${l.country || "Unknown"} · ${l.device || "PC"} · ${fmtTimeAgo(l.createdAt)}</span>
        </div>
        <span class="an-badge ${l.action === "copy" ? "cp" : "dl"}">${l.action === "copy" ? "Copy" : "Download"}</span>
      </div>
    `).join("");
  });
}

onAuthStateChanged(auth, (user) => {
  if (user) startAdminAnalyticsListeners();
});

/* ===== MOBILE LEFT DRAWER + CHATGPT-STYLE FINGER SWIPE + MANAGE ACCORDION ===== */
const admMobDrawer = $("admMobileDrawer");
const admDrawerBackdrop = $("admDrawerBackdrop");
const admDrawerManageBtn = $("admDrawerManageBtn");
const admDrawerManageSub = $("admDrawerManageSub");
let admDrawerIsOpen = false;

function setDrawerState(open) {
  admDrawerIsOpen = open;
  if (!admMobDrawer || !admDrawerBackdrop) return;
  admMobDrawer.style.transition = "";
  admMobDrawer.style.transform = "";
  admDrawerBackdrop.style.transition = "";
  admDrawerBackdrop.style.opacity = "";

  if (open) {
    admDrawerBackdrop.classList.remove("hidden");
    requestAnimationFrame(() => {
      admDrawerBackdrop.classList.add("is-visible");
      admMobDrawer.classList.add("open");
    });
    document.body.style.overflow = "hidden";
  } else {
    admMobDrawer.classList.remove("open");
    admDrawerBackdrop.classList.remove("is-visible");
    document.body.style.overflow = "";
    setTimeout(() => {
      if (!admDrawerIsOpen) admDrawerBackdrop.classList.add("hidden");
    }, 260);
  }
}

$("admMobileMenuBtn")?.addEventListener("click", () => setDrawerState(true));
$("admDrawerCloseBtn")?.addEventListener("click", () => setDrawerState(false));
admDrawerBackdrop?.addEventListener("click", () => setDrawerState(false));

// Manage Accordion Dropdown (inside drawer)
admDrawerManageBtn?.addEventListener("click", () => {
  const isOpen = admDrawerManageSub?.classList.toggle("open");
  admDrawerManageBtn.classList.toggle("open", Boolean(isOpen));
  admDrawerManageBtn.setAttribute("aria-expanded", String(Boolean(isOpen)));
});

// Working Tab Switching
document.querySelectorAll("[data-drawer-tab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const tab = btn.dataset.drawerTab;
    document.querySelectorAll("[data-drawer-tab]").forEach((b) => {
      b.classList.toggle("active", b.dataset.drawerTab === tab);
    });
    if (typeof switchTab === "function") {
      switchTab(tab);
    } else {
      document.querySelectorAll(".tab-view").forEach((v) => v.classList.remove("active"));
      $(`tab-${tab}`)?.classList.add("active");
    }
    setDrawerState(false);
  });
});

$("admDrawerLogoutBtn")?.addEventListener("click", () => {
  setDrawerState(false);
  $("adminLogoutBtn")?.click();
});

// ChatGPT-Style Smooth Finger Drag (Center -> Right to Open, Right -> Left to Close)
let dragActive = false;
let dragStartX = 0;
let dragStartY = 0;
let dragWidth = 268;
let dragDirectionLocked = false;
let currentTranslate = -268;

document.addEventListener("touchstart", (e) => {
  if (window.innerWidth > 820 || e.touches.length !== 1) return;
  if (e.target.closest("input, textarea, select, .m-settings-sidebar, .table-wrap")) return;
  dragStartX = e.touches[0].clientX;
  dragStartY = e.touches[0].clientY;
  dragWidth = admMobDrawer?.offsetWidth || 268;
  dragActive = true;
  dragDirectionLocked = false;
}, { passive: true });

document.addEventListener("touchmove", (e) => {
  if (!dragActive || window.innerWidth > 820 || !admMobDrawer || !admDrawerBackdrop) return;
  const dx = e.touches[0].clientX - dragStartX;
  const dy = e.touches[0].clientY - dragStartY;

  if (!dragDirectionLocked) {
    if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) {
      dragActive = false;
      return;
    }
    if (Math.abs(dx) > 10) {
      if (!admDrawerIsOpen && dx < 0) { dragActive = false; return; }
      if (admDrawerIsOpen && dx > 0) { dragActive = false; return; }
      dragDirectionLocked = true;
      admDrawerBackdrop.classList.remove("hidden");
      admMobDrawer.style.transition = "none";
      admDrawerBackdrop.style.transition = "none";
    } else {
      return;
    }
  }

  const base = admDrawerIsOpen ? 0 : -dragWidth;
  currentTranslate = Math.max(-dragWidth, Math.min(0, base + dx));
  const progress = (currentTranslate + dragWidth) / dragWidth;

  admMobDrawer.style.transform = `translateX(${currentTranslate}px)`;
  admDrawerBackdrop.style.opacity = String(progress);
}, { passive: true });

document.addEventListener("touchend", () => {
  if (!dragActive || !dragDirectionLocked) {
    dragActive = false;
    return;
  }
  dragActive = false;
  dragDirectionLocked = false;
  const progress = (currentTranslate + dragWidth) / dragWidth;
  setDrawerState(progress > 0.35);
}, { passive: true });

/* ===== ADDITIONALS DROPDOWN + DEDICATED BIN PAGE SYNC ===== */
const addDropBtn = $("navAdditionalsDropBtn");
const addDropMenu = $("navAdditionalsDropdown");

function closeAdditionalsDrop() {
  addDropMenu?.classList.add("hidden");
  addDropBtn?.classList.remove("open");
  addDropBtn?.setAttribute("aria-expanded", "false");
}

addDropBtn?.addEventListener("click", (e) => {
  e.stopPropagation();
  const isHidden = addDropMenu?.classList.toggle("hidden");
  const isOpen = !isHidden;
  addDropBtn.classList.toggle("open", isOpen);
  addDropBtn.setAttribute("aria-expanded", String(isOpen));
});

document.addEventListener("click", (e) => {
  if (!e.target.closest("#navAdditionalsDropBtn") && !e.target.closest("#navAdditionalsDropdown")) {
    closeAdditionalsDrop();
  }
});

// Handle Settings, Storage, Bin clicks inside Additionals dropdown
document.querySelectorAll("[data-add-action]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const action = btn.dataset.addAction;
    closeAdditionalsDrop();

    if (action === "settings") {
      if (typeof switchTab === "function") switchTab("settings");
      document.querySelector('.m-set-tab[data-stab="adm-profile"]')?.click();
    } else if (action === "storage") {
      if (typeof switchTab === "function") switchTab("settings");
      document.querySelector('.m-set-tab[data-stab="adm-storage"]')?.click();
    } else if (action === "bin") {
      if (typeof switchTab === "function") {
        switchTab("bin");
      } else {
        document.querySelectorAll(".tab-view").forEach((v) => v.classList.remove("active"));
        $("tab-bin")?.classList.add("active");
      }
      syncDedicatedBinGrid();
    }
  });
});

// Sync dedicated #tab-bin grid with Settings Bin grid automatically
function syncDedicatedBinGrid() {
  const srcGrid = $("binPngGrid");
  const destGrid = $("binPagePngGrid");
  const countEl = $("binPageCount");
  const srcCount = $("binCount");

  if (countEl && srcCount) countEl.textContent = srcCount.textContent || "0";
  if (srcGrid && destGrid) {
    destGrid.innerHTML = srcGrid.innerHTML || `<p class="muted" style="grid-column:1/-1;">Bin is empty.</p>`;
  }
}

const binSrcObserver = new MutationObserver(syncDedicatedBinGrid);
if ($("binPngGrid")) binSrcObserver.observe($("binPngGrid"), { childList: true, subtree: true });
if ($("binCount")) binSrcObserver.observe($("binCount"), { childList: true, characterData: true, subtree: true });

// Restore All (with Confirmation Modal)
$("binPageRestoreAllBtn")?.addEventListener("click", () => {
  const count = Number($("binCount")?.textContent || "0");
  if (!count) return;
  if ($("binRestoreCountText")) $("binRestoreCountText").textContent = `${count} PNG${count > 1 ? "s" : ""}`;
  $("binRestoreAllModal")?.classList.remove("hidden");
});

$("binRestoreCancelBtn")?.addEventListener("click", () => {
  $("binRestoreAllModal")?.classList.add("hidden");
});

$("binRestoreConfirmBtn")?.addEventListener("click", () => {
  $("binRestoreAllModal")?.classList.add("hidden");
  $("binRestoreAllBtn")?.click();
});

// Delete All (uses existing Clear Bin Confirmation Modal)
$("binPageDeleteAllBtn")?.addEventListener("click", () => {
  $("binClearAllBtn")?.click();
});

/* ===== MOBILE DRAWER ADDITIONALS ACCORDION ===== */
const admDrawerAddBtn = $("admDrawerAddBtn");
const admDrawerAddSub = $("admDrawerAddSub");

admDrawerAddBtn?.addEventListener("click", () => {
  const isOpen = admDrawerAddSub?.classList.toggle("open");
  admDrawerAddBtn.classList.toggle("open", Boolean(isOpen));
  admDrawerAddBtn.setAttribute("aria-expanded", String(Boolean(isOpen)));
});

document.querySelectorAll("[data-drawer-add]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const action = btn.dataset.drawerAdd;
    if (action === "settings") {
      if (typeof switchTab === "function") switchTab("settings");
      document.querySelector('.m-set-tab[data-stab="adm-profile"]')?.click();
    } else if (action === "storage") {
      if (typeof switchTab === "function") switchTab("settings");
      document.querySelector('.m-set-tab[data-stab="adm-storage"]')?.click();
    } else if (action === "bin") {
      if (typeof switchTab === "function") {
        switchTab("bin");
      } else {
        document.querySelectorAll(".tab-view").forEach((v) => v.classList.remove("active"));
        $("tab-bin")?.classList.add("active");
      }
      if (typeof syncDedicatedBinGrid === "function") syncDedicatedBinGrid();
    }
    setDrawerState(false);
  });
});

/* ===== MODRINTH MILLISECOND TOP LOADER (ALL TABS & SECTIONS) ===== */
let mLoaderTimer = null;

function runModrinthLoader() {
  const bar = $("mTopLoader");
  if (!bar) return;

  if (mLoaderTimer) clearTimeout(mLoaderTimer);

  bar.style.transition = "none";
  bar.style.width = "0%";
  bar.classList.add("is-active");

  requestAnimationFrame(() => {
    bar.style.transition = "width 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms ease";
    bar.style.width = "100%";
  });

  mLoaderTimer = setTimeout(() => {
    bar.classList.remove("is-active");
    setTimeout(() => {
      if (!bar.classList.contains("is-active")) {
        bar.style.transition = "none";
        bar.style.width = "0%";
      }
    }, 150);
  }, 240);
}

// Auto-trigger on every tab, drawer, dropdown, KPI, and settings sub-tab click
document.addEventListener("click", (e) => {
  const trigger = e.target.closest(
    "[data-tab], [data-drawer-tab], [data-goto], [data-add-action], [data-drawer-add], .m-set-tab, #kpiStorageCard"
  );
  if (trigger) runModrinthLoader();
});

// Trigger once on initial page load / refresh
runModrinthLoader();

/* ===== LIVE STORAGE: REPLACE "HD PNGs" WITH "TEXTS" (TITLES, DESC, TAGS, LINKS, MESSAGES, COMMENTS) ===== */
function getUtf8Bytes(str = "") {
  return new TextEncoder().encode(String(str || "")).length;
}

function formatStorageSize(bytes = 0) {
  if (!bytes || bytes <= 0) return "0.0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function updateTextsStorageCard() {
  const CAP = 1024 * 1024 * 1024; // 1 GB cap

  // Gather all live PNG text fields (titles, descriptions, hashtags, links, comments, messages)
  let totalTextBytes = 0;
  let totalTextItems = 0;
  let allPngBytes = 0;

  const pngList = (typeof state !== "undefined" && Array.isArray(state.pngs))
    ? state.pngs
    : (typeof allPngs !== "undefined" && Array.isArray(allPngs) ? allPngs : []);

  pngList.forEach((p) => {
    allPngBytes += Number(p.fileSize) || 0;
    const tagsStr = Array.isArray(p.tags) ? p.tags.join(" ") : (p.tags || "");
    const commentsStr = Array.isArray(p.comments)
      ? p.comments.map((c) => (typeof c === "string" ? c : (c.text || c.message || ""))).join(" ")
      : "";
    const combined = [
      p.title || "",
      p.description || "",
      tagsStr,
      p.imageUrl || "",
      p.slug || "",
      p.license || "",
      p.category || "",
      p.message || "",
      commentsStr
    ].join(" ");

    totalTextBytes += getUtf8Bytes(combined);
    totalTextItems += 1;
  });

  // Update green "Texts" card
  if ($("gSizeHd")) $("gSizeHd").textContent = formatStorageSize(totalTextBytes);
  if ($("gCountHd")) $("gCountHd").textContent = `${totalTextItems} text items`;

  // Keep blue "Standard PNGs" showing all live PNG file sizes
  if ($("gSizeStd")) $("gSizeStd").textContent = formatStorageSize(allPngBytes);
  if ($("gCountStd")) $("gCountStd").textContent = `${pngList.length} files`;

  // Read existing Users & Meta sizes from UI (or default)
  const usersBytes = 16 * 1024;
  const metaBytes = 50 * 1024;
  const grandTotal = allPngBytes + totalTextBytes + usersBytes + metaBytes;
  const pct = Math.min(100, (grandTotal / CAP) * 100);

  // Update top-right total + percentage
  if ($("admSetStorageUsed")) $("admSetStorageUsed").textContent = `${formatStorageSize(grandTotal)} / 1 GB`;
  if ($("admSetStoragePct")) $("admSetStoragePct").textContent = `${pct.toFixed(2)}% used`;

  // Update rainbow bar segments
  const totalForBar = Math.max(grandTotal, 1);
  if ($("gSegBlue")) $("gSegBlue").style.width = `${Math.max((allPngBytes / totalForBar) * Math.max(pct, 4), allPngBytes > 0 ? 1.5 : 0)}%`;
  if ($("gSegGreen")) $("gSegGreen").style.width = `${Math.max((totalTextBytes / totalForBar) * Math.max(pct, 4), totalTextBytes > 0 ? 1.5 : 0)}%`;
}

// Live sync whenever PNGs collection changes
onSnapshot(collection(db, "pngs"), () => {
  setTimeout(updateTextsStorageCard, 120);
});

/* ===== 100% WORKING DELETE -> GALLERY ANIMATION + BIN + TOAST ===== */
window.__activeDelCard = null;
window.__activeDelTitle = "";
window.__activeDelImg = "";

// 1. Capture exact card & PNG on right-click (PC) or long-press (Mobile)
document.addEventListener("contextmenu", (e) => {
  const card = e.target.closest(".png-card");
  if (!card) return;
  window.__activeDelCard = card;
  window.__activeDelTitle = card.querySelector(".png-card-title")?.textContent?.trim() || "";
  window.__activeDelImg = card.querySelector("img")?.src || "";
}, true);

// 2. Capture exact card on Delete option click inside context menu
document.addEventListener("click", (e) => {
  const ctxDel = e.target.closest("#ctxDeleteBtn");
  if (ctxDel && $("deletePngNameText") && window.__activeDelTitle) {
    $("deletePngNameText").textContent = window.__activeDelTitle;
  }
}, true);

// Helper: Toast notification (works even if showAdminToast name is different)
function showDelToast(msg, isErr = false) {
  if (typeof showAdminToast === "function") return showAdminToast(msg, isErr ? "error" : "success");
  const wrap = $("adminToastWrap") || document.body;
  const t = document.createElement("div");
  t.className = `toast ${isErr ? "error" : "success"}`;
  t.textContent = msg;
  t.style.cssText = `
    display:flex; align-items:center; gap:8px;
    background:#16181c; color:${isErr ? "#f87171" : "#2ecc71"};
    border:1px solid ${isErr ? "#ef4444" : "#2ecc71"};
    padding:10px 16px; border-radius:10px;
    font-family:"Inter",sans-serif; font-size:0.88rem; font-weight:600;
    box-shadow:0 10px 28px rgba(0,0,0,0.45);
  `;
  wrap.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

// 3. Intercept Delete Confirm Button (capture: true so it always runs first)
$("deletePngConfirmBtn")?.addEventListener("click", async (e) => {
  e.preventDefault();
  e.stopImmediatePropagation();

  $("deletePngModal")?.classList.add("hidden");

  const card = window.__activeDelCard;
  const title = window.__activeDelTitle || $("deletePngNameText")?.textContent?.trim() || "";
  const imgSrc = window.__activeDelImg || "";

  // Find PNG object from memory OR directly from Firestore by title/imageUrl
  let pngList = (typeof state !== "undefined" && Array.isArray(state.pngs))
    ? state.pngs
    : (typeof allPngs !== "undefined" && Array.isArray(allPngs) ? allPngs : []);

  let targetPng = pngList.find((p) =>
    (card?.dataset?.id && p.id === card.dataset.id) ||
    (imgSrc && p.imageUrl && imgSrc.includes(p.imageUrl)) ||
    (title && p.title && p.title.trim() === title)
  );

  // Fallback: live Firestore lookup if local array wasn't matched
  if (!targetPng && (title || imgSrc)) {
    try {
      const snap = await getDocs(collection(db, "pngs"));
      const found = snap.docs.find((d) => {
        const data = d.data();
        return (imgSrc && data.imageUrl && imgSrc.includes(data.imageUrl)) ||
               (title && data.title && data.title.trim() === title);
      });
      if (found) targetPng = { id: found.id, ...found.data() };
    } catch (err) {
      console.error("Lookup error:", err);
    }
  }

  // Play gallery-style shrink + fade animation on ALL matching cards
  const matchingCards = Array.from(document.querySelectorAll(".png-card")).filter((c) => {
    const t = c.querySelector(".png-card-title")?.textContent?.trim();
    const s = c.querySelector("img")?.src || "";
    return c === card || (title && t === title) || (imgSrc && s && s === imgSrc);
  });

  matchingCards.forEach((c) => c.classList.add("is-deleting"));
  await new Promise((r) => setTimeout(r, 270));
  matchingCards.forEach((c) => c.remove());

  if (!targetPng?.id) {
    showDelToast("Removed from view, but PNG ID not found in Firestore.", true);
    return;
  }

  // Move to Bin ("deleted_pngs") & delete from live "pngs"
  try {
    await setDoc(doc(db, "deleted_pngs", targetPng.id), {
      ...targetPng,
      deletedAt: serverTimestamp()
    });
    await deleteDoc(doc(db, "pngs", targetPng.id));

    // Update counts immediately
    const c1 = $("pngsListCount");
    if (c1 && Number(c1.textContent) > 0) c1.textContent = String(Number(c1.textContent) - 1);
    const c2 = $("admProfGridCount");
    if (c2 && Number(c2.textContent) > 0) c2.textContent = String(Number(c2.textContent) - 1);

    showDelToast(`"${targetPng.title || "PNG"}" deleted & moved to Bin!`);
  } catch (err) {
    console.error("Delete Firestore error:", err);
    showDelToast("Delete error: " + err.message, true);
  }
}, true);

/* ===== BIN POPOVER: PC RIGHT-CLICK + MOBILE LONG-PRESS (2 BUTTONS: RESTORE & DELETE) ===== */
let __activeBinCard = null;
let __activeBinTitle = "";
let __activeBinImg = "";
let __binLongPressTimer = null;

function openBinMenu(card, clientX, clientY) {
  const menu = $("binCtxMenu");
  if (!menu || !card) return;

  __activeBinCard = card;
  __activeBinTitle = card.querySelector(".png-card-title, .bin-title, strong, span")?.textContent?.trim() || "this PNG";
  __activeBinImg = card.querySelector("img")?.src || "";

  menu.classList.remove("hidden");

  const x = Math.min(window.innerWidth - 175, Math.max(10, clientX));
  const y = Math.min(window.innerHeight - 110, Math.max(10, clientY));
  menu.style.position = "fixed";
  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;
  menu.style.zIndex = "99999";
}

// 1. PC: Right-Click (contextmenu) on any Bin card
document.addEventListener("contextmenu", (e) => {
  const card = e.target.closest("#binPagePngGrid .png-card, #binPagePngGrid .bin-card, #binPngGrid .bin-card");
  if (!card) return;
  e.preventDefault();
  e.stopPropagation();
  openBinMenu(card, e.clientX, e.clientY);
});

// 2. Mobile: Long-Press (daba kar rakhna ~450ms) on any Bin card
document.addEventListener("touchstart", (e) => {
  const card = e.target.closest("#binPagePngGrid .png-card, #binPagePngGrid .bin-card, #binPngGrid .bin-card");
  if (!card || e.touches.length !== 1) return;

  const touch = e.touches[0];
  __binLongPressTimer = setTimeout(() => {
    openBinMenu(card, touch.clientX, touch.clientY);
    if (navigator.vibrate) navigator.vibrate(25);
  }, 450);
}, { passive: true });

document.addEventListener("touchmove", () => {
  if (__binLongPressTimer) {
    clearTimeout(__binLongPressTimer);
    __binLongPressTimer = null;
  }
}, { passive: true });

document.addEventListener("touchend", () => {
  if (__binLongPressTimer) {
    clearTimeout(__binLongPressTimer);
    __binLongPressTimer = null;
  }
}, { passive: true });

// 3. Close popover when clicking outside
document.addEventListener("click", (e) => {
  if (!e.target.closest("#binCtxMenu")) {
    $("binCtxMenu")?.classList.add("hidden");
  }
});

// 4. Popover "Restore" -> Opens Restore Confirmation Modal
$("binCtxRestoreBtn")?.addEventListener("click", (e) => {
  e.stopPropagation();
  $("binCtxMenu")?.classList.add("hidden");
  if ($("binSingleRestoreName")) $("binSingleRestoreName").textContent = __activeBinTitle;
  $("binSingleRestoreModal")?.classList.remove("hidden");
});

$("binSingleRestoreCancelBtn")?.addEventListener("click", () => {
  $("binSingleRestoreModal")?.classList.add("hidden");
});

$("binSingleRestoreConfirmBtn")?.addEventListener("click", async () => {
  $("binSingleRestoreModal")?.classList.add("hidden");
  try {
    const snap = await getDocs(collection(db, "deleted_pngs"));
    const found = snap.docs.find((d) => {
      const data = d.data();
      return (__activeBinImg && data.imageUrl && __activeBinImg.includes(data.imageUrl)) ||
             (__activeBinTitle && data.title && data.title.trim() === __activeBinTitle);
    });
    if (found) {
      await setDoc(doc(db, "pngs", found.id), { ...found.data(), deletedAt: null });
      await deleteDoc(doc(db, "deleted_pngs", found.id));
      if (typeof showDelToast === "function") showDelToast(`"${__activeBinTitle}" restored to live site!`);
    }
  } catch (err) {
    if (typeof showDelToast === "function") showDelToast("Restore failed: " + err.message, true);
  }
});

// 5. Popover "Delete" -> Opens Delete Permanently Confirmation Modal
$("binCtxDeleteBtn")?.addEventListener("click", (e) => {
  e.stopPropagation();
  $("binCtxMenu")?.classList.add("hidden");
  if ($("binSingleDelName")) $("binSingleDelName").textContent = __activeBinTitle;
  $("binSingleDelModal")?.classList.remove("hidden");
});

$("binSingleDelCancelBtn")?.addEventListener("click", () => {
  $("binSingleDelModal")?.classList.add("hidden");
});

$("binSingleDelConfirmBtn")?.addEventListener("click", async () => {
  $("binSingleDelModal")?.classList.add("hidden");
  try {
    const snap = await getDocs(collection(db, "deleted_pngs"));
    const found = snap.docs.find((d) => {
      const data = d.data();
      return (__activeBinImg && data.imageUrl && __activeBinImg.includes(data.imageUrl)) ||
             (__activeBinTitle && data.title && data.title.trim() === __activeBinTitle);
    });
    if (found) {
      await deleteDoc(doc(db, "deleted_pngs", found.id));
      if (typeof showDelToast === "function") showDelToast(`"${__activeBinTitle}" permanently deleted!`);
    }
  } catch (err) {
    if (typeof showDelToast === "function") showDelToast("Delete failed: " + err.message, true);
  }
});
