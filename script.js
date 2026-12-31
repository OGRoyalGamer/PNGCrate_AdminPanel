import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail,
  signOut, updateProfile, verifyBeforeUpdateEmail, updatePassword
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, increment, serverTimestamp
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

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const $ = (id) => document.getElementById(id);

const state = { user: null, userDoc: null, pngs: [], users: [], modalTags: [], editTags: [] };
let pendingDeletePng = null;
let pendingUploadFileSize = 0;

function showToast(msg, type = "success") {
  const wrap = $("toastContainer");
  if (!wrap) return;
  wrap.innerHTML = `<div class="toast ${type === "error" ? "error" : ""}">${msg}</div>`;
  setTimeout(() => (wrap.innerHTML = ""), 2800);
}

function escapeHtml(s = "") {
  return String(s).replace(/[&<>"']/g, (m) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[m]));
}

function formatBytes(b) {
  if (!b) return "0 KB";
  if (b >= 1073741824) return `${(b / 1073741824).toFixed(2)} GB`;
  if (b >= 1048576) return `${(b / 1048576).toFixed(2)} MB`;
  return `${(b / 1024).toFixed(1)} KB`;
}

async function uploadToCloudinary(file) {
  // Auto-trim, true-center & 1024x1024 razor-sharp pixel-art
  file = await autoTrimAndCenterPng(file, 1024, 0.05);

  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`, {
    method: "POST",
    body: formData
  });
  if (!res.ok) throw new Error("Image upload failed.");
  const data = await res.json();
  return data.secure_url;
}

// ===== 2-SECOND TOP BLUE LOADING BAR =====
function runBlueLoaderThen(cb) {
  const bar = $("topProgressBar");
  if (!bar) return cb?.();
  bar.style.transition = "none";
  bar.style.width = "0%";
  bar.classList.add("active");
  requestAnimationFrame(() => {
    bar.style.transition = "width 1.9s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease";
    bar.style.width = "92%";
  });
  setTimeout(() => {
    bar.style.width = "100%";
    cb?.();
    setTimeout(() => {
      bar.classList.remove("active");
      bar.style.width = "0%";
    }, 220);
  }, 2000);
}

// ===== MODRINTH 3-MODE THEME =====
function setAdminThemeMode(mode = "light") {
  const resolved = mode === "system"
    ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
    : mode;
  document.documentElement.setAttribute("data-theme", resolved);
  localStorage.setItem("pngcrate-admin-theme", mode);
  document.querySelectorAll(".m-theme-card").forEach((c) => {
    c.classList.toggle("active", c.dataset.themeMode === mode);
  });
}
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  if ((localStorage.getItem("pngcrate-admin-theme") || "light") === "system") {
    setAdminThemeMode("system");
  }
});

// ===== NAVIGATION & AUTH GUARD =====
function showView(name) {
  document.querySelectorAll(".page-view").forEach((v) => v.classList.remove("active"));
  $(`view-${name}`)?.classList.add("active");
  document.querySelectorAll(".tab-btn").forEach((t) => {
    t.classList.toggle("active", t.dataset.view === name);
  });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function requireLogin() {
  if (!state.user) {
    showToast("Please log in first to make changes.", "error");
    runBlueLoaderThen(() => $("loginPageOverlay")?.classList.remove("hidden"));
    return false;
  }
  return true;
}

// ===== YOUTUBE-STYLE TAGS (UPLOAD & EDIT MODALS) =====
function renderModalTags() {
  const list = $("mUploadTagsList");
  if (!list) return;
  list.innerHTML = state.modalTags.map((t, i) => `
    <span class="yt-tag-chip">${escapeHtml(t)} <button type="button" data-idx="${i}">×</button></span>
  `).join("");
  list.querySelectorAll("button").forEach((b) => {
    b.addEventListener("click", () => {
      state.modalTags.splice(Number(b.dataset.idx), 1);
      renderModalTags();
    });
  });
}

function renderEditTags() {
  const list = $("editPngTagsList");
  if (!list) return;
  list.innerHTML = state.editTags.map((t, i) => `
    <span class="yt-tag-chip">${escapeHtml(t)} <button type="button" data-idx="${i}">×</button></span>
  `).join("");
  list.querySelectorAll("button").forEach((b) => {
    b.addEventListener("click", () => {
      state.editTags.splice(Number(b.dataset.idx), 1);
      renderEditTags();
    });
  });
}

// ===== ADMIN PNG RIGHT-CLICK / LONG-PRESS CONTEXT MENU =====
let adminCtxActivePng = null;
let adminLongPressTimer = null;

function openAdminPngContextMenu(png, clientX, clientY) {
  const menu = $("adminPngContextMenu");
  if (!menu) return;
  adminCtxActivePng = png;

  menu.classList.remove("hidden");
  menu.style.animation = "none";
  void menu.offsetWidth;
  menu.style.animation = "";

  const menuW = 162;
  const menuH = 98;
  const x = Math.min(Math.max(8, clientX), window.innerWidth - menuW);
  const y = Math.min(Math.max(8, clientY), window.innerHeight - menuH);
  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;
}

function closeAdminPngContextMenu() {
  $("adminPngContextMenu")?.classList.add("hidden");
  adminCtxActivePng = null;
}

function openEditModalForPng(png) {
  if (!png || !requireLogin()) return;
  $("editPngId").value = png.id;
  $("editPngTitle").value = png.title || "";
  $("editPngDesc").value = png.description || "";
  $("editPngCategory").value = png.category || "General";
  $("editPngLicense").value = png.license || "Free for Creators";
  $("editPngUrl").value = png.imageUrl || "";
  if ($("editPngPreview")) $("editPngPreview").src = png.imageUrl || "";
  state.editTags = Array.isArray(png.tags) ? [...png.tags] : [];
  renderEditTags();
  $("editPngModal")?.classList.remove("hidden");
}

function openDeleteModalForPng(png) {
  if (!png || !requireLogin()) return;
  pendingDeletePng = png;
  if ($("deleteConfirmText")) {
    $("deleteConfirmText").textContent = `Are you sure you want to delete "${png.title}"? This action cannot be undone.`;
  }
  $("deleteConfirmModal")?.classList.remove("hidden");
}

// ===== MAIN WEBSITE STYLE PNG CARD (NO 3-DOTS, RIGHT-CLICK / LONG-PRESS) =====
function createAdminPngCard(png) {
  const card = document.createElement("article");
  card.className = "png-card";
  card.innerHTML = `
    <div class="png-card-stage">
      <img src="${escapeHtml(png.imageUrl)}" alt="${escapeHtml(png.title)}" loading="lazy" decoding="async" />
    </div>
    <div class="png-card-body">
      <h3 class="png-card-title">${escapeHtml(png.title)}</h3>
    </div>
  `;

  // PC: Right-click opens Edit / Delete menu
  card.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    e.stopPropagation();
    openAdminPngContextMenu(png, e.clientX, e.clientY);
  });

  // Mobile: Long-press (450ms) opens Edit / Delete menu
  card.addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    adminLongPressTimer = setTimeout(() => {
      openAdminPngContextMenu(png, t.clientX, t.clientY);
    }, 450);
  }, { passive: true });
  card.addEventListener("touchend", () => clearTimeout(adminLongPressTimer));
  card.addEventListener("touchmove", () => clearTimeout(adminLongPressTimer));

  return card;
}

// ===== LOAD DASHBOARD, INBOX USERS & STORAGE =====
async function loadData() {
  try {
    const [pngSnap, userSnap] = await Promise.all([
      getDocs(collection(db, "pngs")),
      getDocs(collection(db, "users"))
    ]);

    state.pngs = pngSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    state.users = userSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    // Dashboard stats (filtered by selected range)
    updateDashboardStats($("dashboardRangeSelect")?.value || "lifetime");

    // Recent Uploads
    $("dashboardRecentGrid").innerHTML = "";
    $("dashboardEmpty").classList.toggle("hidden", state.pngs.length > 0);
    state.pngs.slice(0, 8).forEach((p) => $("dashboardRecentGrid").appendChild(createAdminPngCard(p)));

    // Profile Uploaded PNGs & Modrinth Stats
    const totalDl = state.pngs.reduce((s, p) => s + (Number(p.downloads) || 0), 0);
    $("profileUploadsCount").textContent = state.pngs.length;
    if ($("mpStatPngs")) $("mpStatPngs").textContent = state.pngs.length;
    if ($("mpStatDownloads")) $("mpStatDownloads").textContent = totalDl;
    if ($("profilePageBio")) $("profilePageBio").textContent = state.userDoc?.bio || "PNGCrate Admin";
    $("profilePngGrid").innerHTML = "";
    $("profileEmpty").classList.toggle("hidden", state.pngs.length > 0);
    state.pngs.forEach((p) => $("profilePngGrid").appendChild(createAdminPngCard(p)));
    if ($("hoverUploads")) $("hoverUploads").textContent = state.pngs.length;

    // Inbox: Users Table + Ban/Unban
    const tbody = $("inboxUsersBody");
    if (tbody) {
      tbody.innerHTML = state.users.map((u) => {
        const uploads = state.pngs.filter((p) => p.uploaderId === u.id).length;
        const isBanned = Boolean(u.banned);
        const avatar = u.avatar || `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(u.name || "U")}`;
        return `
          <tr>
            <td>
              <div class="user-cell">
                <img src="${escapeHtml(avatar)}" alt="" />
                <span>${escapeHtml(u.name || "User")}</span>
              </div>
            </td>
            <td>@${escapeHtml(u.username || "user")}</td>
            <td>${escapeHtml(u.email || "—")}</td>
            <td>${uploads}</td>
            <td>
              <button type="button" class="btn btn-sm ${isBanned ? "btn-primary" : "btn-danger"} ban-user-btn" data-uid="${u.id}" data-banned="${isBanned}">
                ${isBanned ? "Unban" : "Ban"}
              </button>
            </td>
          </tr>
        `;
      }).join("");

      tbody.querySelectorAll(".ban-user-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (!requireLogin()) return;
          const currentlyBanned = btn.dataset.banned === "true";
          try {
            await updateDoc(doc(db, "users", btn.dataset.uid), { banned: !currentlyBanned });
            showToast(currentlyBanned ? "User unbanned." : "User banned.");
            loadData();
          } catch (err) {
            showToast(err.message, "error");
          }
        });
      });
      $("inboxUsersEmpty")?.classList.toggle("hidden", state.users.length > 0);
    }

    // Settings Multi-Color Segmented Storage Bar (Real-time 1 GB quota + 80%/95% alerts)
    const pngsBytes = state.pngs.reduce((s, p) => s + (Number(p.fileSize) || 0), 0);

    // Extra tracked categories (Guide images, Avatars/Banners, Biography text)
    let guidesBytes = 0;
    let avatarsBytes = 0;
    let bioBytes = 0;

    // Biography / Description text ka exact UTF-8 byte size calculate karo
    const textEncoder = new TextEncoder();
    state.pngs.forEach((p) => {
      const txt = `${p.title || ""}${p.description || ""}${p.biography || ""}${(p.tags || []).join(",")}`;
      bioBytes += textEncoder.encode(txt).length;
      if (p.guideImageSize) guidesBytes += Number(p.guideImageSize) || 0;
    });
    // Users ke profile avatars ka optional estimate/size agar saved ho
    state.users.forEach((u) => {
      if (u.avatarSize) avatarsBytes += Number(u.avatarSize) || 0;
    });

    const totalBytes = pngsBytes + guidesBytes + avatarsBytes + bioBytes;
    const limit = 1024 * 1024 * 1024; // 1 GB

    await setDoc(doc(db, "settings", "storageStats"), {
      totalBytes,
      pngsBytes,
      guidesBytes,
      avatarsBytes,
      bioBytes,
      updatedAt: serverTimestamp()
    }, { merge: true }).catch(() => {});

    const pctTotal = Math.min(100, (totalBytes / limit) * 100);
    const toPct = (bytes) => (bytes > 0 ? Math.max((bytes / limit) * 100, 1.2) : 0);

    if ($("storageStatsText")) {
      $("storageStatsText").textContent = `${formatBytes(totalBytes)} / 1 GB (${pctTotal.toFixed(2)}%)`;
    }
    if ($("segPngs")) $("segPngs").style.width = `${toPct(pngsBytes)}%`;
    if ($("segGuides")) $("segGuides").style.width = `${toPct(guidesBytes)}%`;
    if ($("segAvatars")) $("segAvatars").style.width = `${toPct(avatarsBytes)}%`;
    if ($("segBio")) $("segBio").style.width = `${toPct(bioBytes)}%`;

    if ($("legPngsSize")) $("legPngsSize").textContent = formatBytes(pngsBytes);
    if ($("legGuidesSize")) $("legGuidesSize").textContent = formatBytes(guidesBytes);
    if ($("legAvatarsSize")) $("legAvatarsSize").textContent = formatBytes(avatarsBytes);
    if ($("legBioSize")) $("legBioSize").textContent = formatBytes(bioBytes);

    // 80% / 95% Warning Alerts
    const alertEl = $("storageAlertBanner");
    const alertText = $("storageAlertText");
    if (alertEl && alertText) {
      alertEl.classList.remove("hidden", "warn", "critical");
      if (pctTotal >= 95) {
        alertEl.classList.add("critical");
        alertText.textContent = `Critical: Storage ${pctTotal.toFixed(1)}% full! Clean up unused files or upgrade your plan immediately.`;
      } else if (pctTotal >= 80) {
        alertEl.classList.add("warn");
        alertText.textContent = `Warning: Storage ${pctTotal.toFixed(1)}% used. Consider optimizing assets before reaching 1 GB.`;
      } else {
        alertEl.classList.add("hidden");
      }
    }
  } catch (err) {
    showToast("Could not load data.", "error");
  }
}

// ===== SESSIONS TRACKER & RENDERER =====
function getDeviceInfo() {
  const ua = navigator.userAgent;
  let os = "Unknown OS";
  if (/Windows/i.test(ua)) os = "Windows";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/iPhone|iPad/i.test(ua)) os = "iOS";
  else if (/Mac OS/i.test(ua)) os = "macOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/Brave/i.test(ua)) browser = "Brave";
  else if (/Chrome\//i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua)) browser = "Safari";

  return { label: `${os} · ${browser}`, isMobile: /Android|iPhone|iPad/i.test(ua) };
}

function getOrCreateSessionId() {
  let sid = localStorage.getItem("pngcrate-session-id");
  if (!sid) {
    sid = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem("pngcrate-session-id", sid);
  }
  return sid;
}

async function recordAndRenderSessions(user) {
  const list = $("sessionsList");
  if (!list || !user) return;
  const currentId = getOrCreateSessionId();
  const device = getDeviceInfo();
  const sessionsCol = collection(db, "users", user.uid, "sessions");

  try {
    await setDoc(doc(sessionsCol, currentId), {
      id: currentId,
      deviceLabel: device.label,
      isMobile: device.isMobile,
      lastActive: Date.now()
    }, { merge: true });

    const snap = await getDocs(sessionsCol);
    const sessions = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.id === currentId) - (a.id === currentId) || (b.lastActive || 0) - (a.lastActive || 0));

    list.innerHTML = sessions.map((s) => {
      const isCurrent = s.id === currentId;
      const timeStr = s.lastActive ? new Date(s.lastActive).toLocaleString() : "Just now";
      return `
        <div class="session-card ${isCurrent ? "current" : ""}">
          <div class="session-icon">
            <i class="fa-solid ${s.isMobile ? "fa-mobile-screen-button" : "fa-desktop"}"></i>
          </div>
          <div class="session-info">
            <div class="session-title-row">
              <strong>${escapeHtml(s.deviceLabel || "Unknown Device")}</strong>
              ${isCurrent ? `<span class="session-badge">● Current session</span>` : ""}
            </div>
            <div class="session-meta">Last accessed: ${escapeHtml(timeStr)}</div>
          </div>
          ${isCurrent ? "" : `
            <button type="button" class="session-revoke-btn" data-sid="${s.id}">
              <i class="fa-regular fa-circle-xmark"></i> Revoke session
            </button>
          `}
        </div>
      `;
    }).join("");

    list.querySelectorAll(".session-revoke-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("Revoke this session?")) return;
        try {
          await deleteDoc(doc(sessionsCol, btn.dataset.sid));
          showToast("Session revoked!");
          recordAndRenderSessions(user);
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });
  } catch (err) {
    list.innerHTML = `<div class="empty-state">Could not load sessions.</div>`;
  }
}

// ===== AUTH STATE =====
onAuthStateChanged(auth, async (user) => {
  state.user = user;
  if (user) {
    const snap = await getDoc(doc(db, "users", user.uid));
    state.userDoc = snap.exists()
      ? snap.data()
      : {
          name: user.displayName || "Admin",
          username: "admin",
          avatar: user.photoURL || `https://api.dicebear.com/9.x/initials/svg?seed=A`,
          followersCount: 0
        };

    $("loggedOutActions").classList.add("hidden");
    $("loggedInActions").classList.remove("hidden");

    const avatar = state.userDoc.avatar || `https://api.dicebear.com/9.x/initials/svg?seed=A`;
    $("navUserAvatar").src = avatar;
    $("hoverAvatar").src = avatar;
    $("hoverName").textContent = state.userDoc.name || "Admin";
    $("hoverFollowers").textContent = state.userDoc.followersCount || 0;

    $("profilePageAvatar").src = avatar;
    $("profilePageName").textContent = state.userDoc.name || "Admin";
    $("profilePageUsername").textContent = `@${state.userDoc.username || "admin"}`;

    // Populate Settings Manage Account
    if ($("setPfpPreview")) $("setPfpPreview").src = avatar;
    if ($("setAdminName")) $("setAdminName").value = state.userDoc.name || "";
    if ($("setAdminUsername")) $("setAdminUsername").value = state.userDoc.username || "";
    if ($("setAdminEmailReadonly")) $("setAdminEmailReadonly").textContent = user.email || "—";
    recordAndRenderSessions(user);
    if ($("setAdminBio")) {
      $("setAdminBio").value = state.userDoc.bio || "";
      if ($("bioCharCount")) $("bioCharCount").textContent = `${$("setAdminBio").value.length}/160`;
    }
  } else {
    state.userDoc = null;
    $("loggedOutActions").classList.remove("hidden");
    $("loggedInActions").classList.add("hidden");
  }
});

// ===== EVENTS =====
function initEvents() {
  $("ctxAdminEditBtn")?.addEventListener("click", () => {
    const p = adminCtxActivePng;
    closeAdminPngContextMenu();
    openEditModalForPng(p);
  });
  $("ctxAdminDeleteBtn")?.addEventListener("click", () => {
    const p = adminCtxActivePng;
    closeAdminPngContextMenu();
    openDeleteModalForPng(p);
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#adminPngContextMenu")) {
      closeAdminPngContextMenu();
    }
  });
  window.addEventListener("scroll", closeAdminPngContextMenu, { passive: true });

  // Mobile Drawer Controls
  function openAdminDrawer() {
    document.body.classList.add("drawer-open");
    $("adminDrawerBackdrop")?.classList.remove("hidden");
    requestAnimationFrame(() => {
      $("adminDrawerBackdrop")?.classList.add("open");
      $("adminMobileDrawer")?.classList.add("open");
    });
  }
  function closeAdminDrawer() {
    document.body.classList.remove("drawer-open");
    $("adminDrawerBackdrop")?.classList.remove("open");
    $("adminMobileDrawer")?.classList.remove("open");
    setTimeout(() => $("adminDrawerBackdrop")?.classList.add("hidden"), 280);
  }

  $("adminMobileMenuBtn")?.addEventListener("click", openAdminDrawer);
  $("adminCloseDrawerBtn")?.addEventListener("click", closeAdminDrawer);
  $("adminDrawerBackdrop")?.addEventListener("click", closeAdminDrawer);

  // Top Bar Tabs + Mobile Drawer Tabs
  document.querySelectorAll(".tab-btn[data-view], .drawer-tab-btn[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      showView(btn.dataset.view);
      document.querySelectorAll(".drawer-tab-btn[data-view]").forEach((d) => {
        d.classList.toggle("active", d.dataset.view === btn.dataset.view);
      });
      closeAdminDrawer();
    });
  });

  $("drawerUploadBtn")?.addEventListener("click", () => {
    closeAdminDrawer();
    if (!requireLogin()) return;
    $("uploadCardModal")?.classList.remove("hidden");
  });

  $("brandLogo")?.addEventListener("click", (e) => {
    e.preventDefault();
    showView("dashboard");
  });

  // Profile Dropdown Menu Toggle (Modrinth Style)
  const profileMenu = $("profileDropdownMenu");
  $("profileAvatarBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    profileMenu?.classList.toggle("hidden");
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".profile-wrap")) {
      profileMenu?.classList.add("hidden");
    }
  });
  document.querySelectorAll("[data-dropdown-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      profileMenu?.classList.add("hidden");
      showView(btn.dataset.dropdownView);
    });
  });
  $("mpdUploadBtn")?.addEventListener("click", () => {
    profileMenu?.classList.add("hidden");
    if (!requireLogin()) return;
    $("uploadCardModal")?.classList.remove("hidden");
  });
  $("mpdLogoutBtn")?.addEventListener("click", async () => {
    profileMenu?.classList.add("hidden");
    await signOut(auth);
    showView("dashboard");
    showToast("Logged out.");
  });

  // Profile Header "Edit" Button -> Opens Settings > Profile
  $("mpEditProfileBtn")?.addEventListener("click", () => {
    showView("settings");
    document.querySelector('.m-stab[data-mstab="profile"]')?.click();
  });

  $("profileLogoutBtn")?.addEventListener("click", async () => {
    await signOut(auth);
    showView("dashboard");
    showToast("Logged out.");
  });

  // Login Flow (2s blue loader -> Split Card)
  $("navLoginBtn")?.addEventListener("click", () => {
    runBlueLoaderThen(() => $("loginPageOverlay").classList.remove("hidden"));
  });
  $("closeLoginPageBtn")?.addEventListener("click", () => $("loginPageOverlay").classList.add("hidden"));
  $("adminLoginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await signInWithEmailAndPassword(auth, $("loginEmail").value.trim(), $("loginPassword").value);
      $("loginPageOverlay").classList.add("hidden");
      showToast("Logged in!");
    } catch (err) {
      showToast(err.message, "error");
    }
  });
  $("forgotPasswordBtn")?.addEventListener("click", async () => {
    const email = $("loginEmail").value.trim();
    if (!email) return showToast("Enter your email first.", "error");
    try {
      await sendPasswordResetEmail(auth, email);
      showToast("Password reset email sent!");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Upload Card Modal
  $("openUploadModalBtn")?.addEventListener("click", () => {
    if (!requireLogin()) return;
    $("uploadCardModal").classList.remove("hidden");
  });
  $("closeUploadModalBtn")?.addEventListener("click", () => $("uploadCardModal").classList.add("hidden"));

  $("mUploadUrl")?.addEventListener("input", () => {
    const url = $("mUploadUrl").value.trim();
    if (url) {
      $("modalUploadPreview").src = url;
      $("modalUploadPreview").classList.remove("hidden");
      $("modalPreviewPlaceholder").classList.add("hidden");
    } else {
      $("modalUploadPreview").classList.add("hidden");
      $("modalPreviewPlaceholder").classList.remove("hidden");
    }
  });

  // <-- UPLOAD MODAL FILE PICKER + DRAG & DROP (PC + MOBILE) -->
  async function handleModalPngFile(file) {
    if (!file || !file.type.startsWith("image/")) {
      return showToast("Please select a valid image file.", "error");
    }
    try {
      if ($("modalUploadFileName")) {
        $("modalUploadFileName").textContent = file.name;
        $("modalUploadFileName").classList.remove("hidden");
      }
      showToast("Uploading image to Cloudinary...");
      pendingUploadFileSize = Number(file.size) || 0;
      const url = await uploadToCloudinary(file);
      $("mUploadUrl").value = url;
      $("modalUploadPreview").src = url;
      $("modalUploadPreview").classList.remove("hidden");
      $("modalPreviewPlaceholder").classList.add("hidden");
      showToast("Image ready! Now click Upload PNG.");
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  $("mUploadFileInput")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) handleModalPngFile(file);
  });

  const dropZone = $("modalDropZone");
  dropZone?.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.style.borderColor = "var(--primary)";
  });
  dropZone?.addEventListener("dragleave", () => {
    dropZone.style.borderColor = "var(--border)";
  });
  dropZone?.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.style.borderColor = "var(--border)";
    const file = e.dataTransfer?.files?.[0];
    if (file) handleModalPngFile(file);
  });
  // END UPLOAD MODAL FILE PICKER

  $("mUploadTagInput")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      const val = $("mUploadTagInput").value.replace(/[#,\s]+/g, " ").trim();
      if (val && !state.modalTags.includes(val)) {
        state.modalTags.push(val);
        renderModalTags();
      }
      $("mUploadTagInput").value = "";
    }
  });

  // Create New Category (+ button)
  $("addNewCategoryBtn")?.addEventListener("click", () => {
    const newCat = prompt("Enter new category name:")?.trim();
    if (!newCat) return;
    const sel = $("mUploadCategory");
    if (!sel) return;
    const exists = Array.from(sel.options).some((o) => o.value.toLowerCase() === newCat.toLowerCase());
    if (!exists) {
      const opt = document.createElement("option");
      opt.value = newCat;
      opt.textContent = newCat;
      sel.appendChild(opt);
    }
    sel.value = newCat;
    showToast(`Category "${newCat}" selected!`);
  });

  $("modalUploadForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!requireLogin()) return;
    const title = $("mUploadTitle").value.trim();
    try {
      await addDoc(collection(db, "pngs"), {
        title,
        slug: `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString().slice(-4)}`,
        imageUrl: $("mUploadUrl").value.trim(),
        category: $("mUploadCategory")?.value || "General",
        license: $("mUploadLicense").value,
        description: $("mUploadDesc").value.trim(),
        tags: state.modalTags,
        status: "approved",
        downloads: 0,
        likes: 0,
        fileSize: pendingUploadFileSize || 0,
        uploaderId: "admin",
        uploaderName: "PNGCrate Official",
        uploaderUsername: "admin",
        uploaderAvatar: "PNGCrate.jpg",
        uploaderVerified: true,
        isAdminUpload: true,
        createdAt: serverTimestamp()
      });
      if (pendingUploadFileSize > 0) {
        await setDoc(doc(db, "settings", "storageStats"), {
          totalBytes: increment(pendingUploadFileSize),
          pngsBytes: increment(pendingUploadFileSize),
          updatedAt: serverTimestamp()
        }, { merge: true }).catch(() => {});
      }
      pendingUploadFileSize = 0;
      state.modalTags = [];
      renderModalTags();
      $("modalUploadForm").reset();
      $("modalUploadPreview").classList.add("hidden");
      $("modalPreviewPlaceholder").classList.remove("hidden");
      $("modalUploadFileName")?.classList.add("hidden");
      $("uploadCardModal").classList.add("hidden");
      showToast("PNG uploaded!");
      loadData();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Edit PNG Tags Input
  $("editPngTagInput")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      const val = $("editPngTagInput").value.replace(/[#,\s]+/g, " ").trim();
      if (val && !state.editTags.includes(val)) {
        state.editTags.push(val);
        renderEditTags();
      }
      $("editPngTagInput").value = "";
    }
  });

  $("editPngUrl")?.addEventListener("input", () => {
    const url = $("editPngUrl").value.trim();
    if (url && $("editPngPreview")) $("editPngPreview").src = url;
  });

  // Close Edit Modal (Cancel, X, Backdrop)
  const closeEditModal = () => $("editPngModal")?.classList.add("hidden");
  $("editCancelBtn")?.addEventListener("click", closeEditModal);
  $("editCloseXBtn")?.addEventListener("click", closeEditModal);
  $("editPngModal")?.addEventListener("click", (e) => {
    if (e.target === $("editPngModal")) closeEditModal();
  });

  // Custom Delete Confirmation Modal Controls
  const closeDeleteModal = () => {
    pendingDeletePng = null;
    $("deleteConfirmModal")?.classList.add("hidden");
  };
  $("delCancelBtn")?.addEventListener("click", closeDeleteModal);
  $("delCloseXBtn")?.addEventListener("click", closeDeleteModal);
  $("deleteConfirmModal")?.addEventListener("click", (e) => {
    if (e.target === $("deleteConfirmModal")) closeDeleteModal();
  });
  $("delConfirmBtn")?.addEventListener("click", async () => {
    if (!pendingDeletePng) return;
    const target = pendingDeletePng;
    try {
      await deleteDoc(doc(db, "pngs", target.id));
      const deletedBytes = Number(target.fileSize) || 0;
      if (deletedBytes > 0) {
        await setDoc(doc(db, "settings", "storageStats"), {
          totalBytes: increment(-deletedBytes),
          pngsBytes: increment(-deletedBytes),
          updatedAt: serverTimestamp()
        }, { merge: true }).catch(() => {});
      }
      closeDeleteModal();
      showToast("PNG deleted!");
      loadData();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // ESC Key closes Edit, Upload, and Delete modals
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!$("editPngModal")?.classList.contains("hidden")) closeEditModal();
      if (!$("uploadCardModal")?.classList.contains("hidden")) $("uploadCardModal")?.classList.add("hidden");
      if (!$("deleteConfirmModal")?.classList.contains("hidden")) closeDeleteModal();
    }
  });

  // Edit PNG Form Submit (Live update on Firestore -> both websites sync)
  $("editPngForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!requireLogin()) return;
    try {
      await updateDoc(doc(db, "pngs", $("editPngId").value), {
        title: $("editPngTitle").value.trim(),
        description: $("editPngDesc").value.trim(),
        tags: state.editTags,
        license: $("editPngLicense").value,
        category: $("editPngCategory").value.trim() || "General",
        imageUrl: $("editPngUrl").value.trim(),
        updatedAt: serverTimestamp()
      });
      closeEditModal();
      showToast("PNG updated live!");
      loadData();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Modrinth Settings Tabs
  document.querySelectorAll(".m-stab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".m-stab").forEach((t) => t.classList.remove("active"));
      document.querySelectorAll(".m-panel").forEach((p) => p.classList.add("hidden"));
      tab.classList.add("active");
      $(`mstab-${tab.dataset.mstab}`)?.classList.remove("hidden");
    });
  });

  // Appearance 3 Theme Cards
  document.querySelectorAll(".m-theme-card").forEach((card) => {
    card.addEventListener("click", () => {
      setAdminThemeMode(card.dataset.themeMode);
      showToast(`Theme: ${card.dataset.themeMode}`);
    });
  });

  // Pfp Upload / Change
  $("setPfpInput")?.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file || !requireLogin()) return;
    try {
      showToast("Uploading profile picture...");
      const url = await uploadToCloudinary(file);
      await updateDoc(doc(db, "users", state.user.uid), { avatar: url });
      state.userDoc.avatar = url;
      $("setPfpPreview").src = url;
      $("navUserAvatar").src = url;
      $("hoverAvatar").src = url;
      $("profilePageAvatar").src = url;
      showToast("Profile picture updated!");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Pfp Remove (with confirmation)
  $("setPfpRemoveBtn")?.addEventListener("click", async () => {
    if (!requireLogin()) return;
    if (!confirm("Are you sure you want to remove your profile picture?")) return;
    const fallback = `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(state.userDoc?.name || "A")}`;
    await updateDoc(doc(db, "users", state.user.uid), { avatar: fallback });
    state.userDoc.avatar = fallback;
    $("setPfpPreview").src = fallback;
    $("navUserAvatar").src = fallback;
    $("hoverAvatar").src = fallback;
    $("profilePageAvatar").src = fallback;
    showToast("Profile picture removed.");
  });

  // Live Bio character counter
  $("setAdminBio")?.addEventListener("input", () => {
    if ($("bioCharCount")) $("bioCharCount").textContent = `${$("setAdminBio").value.length}/160`;
  });

  // Save Username, Name & Bio
  $("adminAccountForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!requireLogin()) return;
    const name = $("setAdminName").value.trim();
    const username = $("setAdminUsername").value.trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
    const bio = $("setAdminBio")?.value.trim() || "";
    try {
      await updateDoc(doc(db, "users", state.user.uid), { name, username, bio });
      await updateProfile(state.user, { displayName: name });
      state.userDoc.name = name;
      state.userDoc.username = username;
      state.userDoc.bio = bio;
      $("hoverName").textContent = name;
      $("profilePageName").textContent = name;
      $("profilePageUsername").textContent = `@${username}`;
      showToast("Profile saved!");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Change Email & Password (Modrinth toggle boxes)
  $("btnChangeEmail")?.addEventListener("click", () => {
    if (!requireLogin()) return;
    $("changeEmailBox")?.classList.toggle("hidden");
  });
  $("btnConfirmChangeEmail")?.addEventListener("click", async () => {
    if (!requireLogin()) return;
    const newEmail = $("setNewEmail").value.trim();
    if (!newEmail) return showToast("Enter a new email.", "error");
    try {
      await verifyBeforeUpdateEmail(state.user, newEmail);
      $("setNewEmail").value = "";
      $("changeEmailBox")?.classList.add("hidden");
      showToast("Verification link sent to your new email!");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  $("btnChangePassword")?.addEventListener("click", () => {
    if (!requireLogin()) return;
    $("changePassBox")?.classList.toggle("hidden");
  });
  $("btnConfirmChangePassword")?.addEventListener("click", async () => {
    if (!requireLogin()) return;
    const newPass = $("setNewPassword").value;
    if (newPass.length < 6) return showToast("Password must be at least 6 characters.", "error");
    try {
      await updatePassword(state.user, newPass);
      $("setNewPassword").value = "";
      $("changePassBox")?.classList.add("hidden");
      showToast("Password updated!");
    } catch (err) {
      showToast(err.message, "error");
    }
  });
}

setAdminThemeMode(localStorage.getItem("pngcrate-admin-theme") || "light");
initEvents();
loadData();

// ===== BACK TO TOP ARROW =====
const backToTopBtn = $("backToTopBtn");
window.addEventListener("scroll", () => {
  if (!backToTopBtn) return;
  backToTopBtn.classList.toggle("show", window.scrollY > 220);
}, { passive: true });

backToTopBtn?.addEventListener("click", () => {
  window.scrollTo({ top: 0, behavior: "smooth" });
});

// ===== DASHBOARD TIMEFRAME FILTER (7 / 28 / 90 / 365 / Lifetime) =====
function getMillis(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  if (typeof ts === "number") return ts;
  if (typeof ts.seconds === "number") return ts.seconds * 1000;
  const parsed = Date.parse(ts);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function updateDashboardStats(rangeValue = "lifetime") {
  let filteredPngs = state.pngs;
  let filteredUsers = state.users;

  if (rangeValue !== "lifetime") {
    const days = Number(rangeValue);
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    filteredPngs = state.pngs.filter((p) => {
      const ms = getMillis(p.createdAt);
      return ms > 0 && ms >= cutoff;
    });
    filteredUsers = state.users.filter((u) => {
      const ms = getMillis(u.createdAt || u.joinedAt);
      return ms > 0 && ms >= cutoff;
    });
  }

  if ($("statTotalPngs")) $("statTotalPngs").textContent = filteredPngs.length;
  if ($("statTotalDownloads")) {
    $("statTotalDownloads").textContent = filteredPngs.reduce((s, p) => s + (Number(p.downloads) || 0), 0);
  }
  if ($("statTotalUsers")) $("statTotalUsers").textContent = filteredUsers.length;
  if ($("statTotalLikes")) {
    $("statTotalLikes").textContent = filteredPngs.reduce((s, p) => s + (Number(p.likes) || 0), 0);
  }
}

$("dashboardRangeSelect")?.addEventListener("change", (e) => {
  updateDashboardStats(e.target.value);
});

/**
 * Auto-Trim, Center & Keep Sharp Pixel-Art for Minecraft PNGs
 */
function autoTrimAndCenterPng(file, targetSize = 1024, paddingRatio = 0.05) {
  return new Promise((resolve) => {
    if (!file || !file.type.startsWith("image/")) return resolve(file);

    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      const tempCanvas = document.createElement("canvas");
      tempCanvas.width = img.naturalWidth;
      tempCanvas.height = img.naturalHeight;
      const tCtx = tempCanvas.getContext("2d", { willReadFrequently: true });
      tCtx.imageSmoothingEnabled = false;
      tCtx.drawImage(img, 0, 0);

      const { data, width, height } = tCtx.getImageData(0, 0, tempCanvas.width, tempCanvas.height);

      let minX = width, minY = height, maxX = -1, maxY = -1;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (data[(y * width + x) * 4 + 3] > 20) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }

      if (maxX === -1 || maxY === -1) return resolve(file);

      const cropW = maxX - minX + 1;
      const cropH = maxY - minY + 1;

      const croppedCanvas = document.createElement("canvas");
      croppedCanvas.width = cropW;
      croppedCanvas.height = cropH;
      const cCtx = croppedCanvas.getContext("2d");
      cCtx.imageSmoothingEnabled = false;
      cCtx.drawImage(tempCanvas, minX, minY, cropW, cropH, 0, 0, cropW, cropH);

      const finalCanvas = document.createElement("canvas");
      finalCanvas.width = targetSize;
      finalCanvas.height = targetSize;
      const fCtx = finalCanvas.getContext("2d");

      // Sharp Nearest-Neighbor Pixel-Art Rendering (Zero Blur)
      fCtx.imageSmoothingEnabled = false;
      fCtx.mozImageSmoothingEnabled = false;
      fCtx.webkitImageSmoothingEnabled = false;
      fCtx.msImageSmoothingEnabled = false;
      fCtx.clearRect(0, 0, targetSize, targetSize);

      const usableSize = Math.floor(targetSize * (1 - paddingRatio * 2));
      const scale = Math.min(usableSize / cropW, usableSize / cropH);
      const drawW = Math.max(1, Math.round(cropW * scale));
      const drawH = Math.max(1, Math.round(cropH * scale));
      const offsetX = Math.floor((targetSize - drawW) / 2);
      const offsetY = Math.floor((targetSize - drawH) / 2);

      fCtx.drawImage(croppedCanvas, 0, 0, cropW, cropH, offsetX, offsetY, drawW, drawH);

      finalCanvas.toBlob((blob) => {
        if (!blob) return resolve(file);
        const cleanFileName = file.name.replace(/\.[^.]+$/, "") + ".png";
        resolve(new File([blob], cleanFileName, {
          type: "image/png",
          lastModified: Date.now()
        }));
      }, "image/png");
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}
