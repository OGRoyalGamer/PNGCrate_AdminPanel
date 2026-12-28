// ===== SECTION: FIREBASE & CLOUDINARY CONFIG =====
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  serverTimestamp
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

// Official Admin Email (Exact match with your Firebase Auth user email)
const ADMIN_EMAIL = "mirzarehanbaig18122006@gmail.com";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// ===== SECTION: CLOUDINARY UPLOAD HELPER =====
async function uploadToCloudinary(file, onProgress) {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status === 200) {
        resolve(JSON.parse(xhr.responseText).secure_url);
      } else {
        reject(new Error("Cloudinary upload failed."));
      }
    };
    xhr.onerror = () => reject(new Error("Network error during upload."));
    xhr.send(formData);
  });
}

// ===== SECTION: STATE & HELPERS =====
const state = {
  user: null,
  pngs: [],
  users: [],
  categories: ["Minecraft", "Gaming", "Arrows", "Effects", "UI & Icons", "Templates"],
  categoryDocs: [],
  siteConfig: {
    perPage: 12,
    allowUserUploads: true,
    maintenanceMode: false,
    announcementEnabled: false,
    announcementText: "",
    contactEmail: "info@pngcrate.com"
  },
  uploadFile: null,
  uploadTags: [],
  uploadSpecs: { width: 0, height: 0, sizeText: "", format: "PNG" },
  manageSearch: "",
  manageCategory: "all"
};

const $ = (id) => document.getElementById(id);

function escapeHtml(str = "") {
  return String(str).replace(/[&<>"']/g, (m) => ({
    "&": "&", "<": "<", ">": ">", '"': "", "": ""
  }[m]));
}

function showToast(msg, type = "success") {
  const el = document.createElement("div");
  el.className = `toast ${type === "error" ? "error" : ""}`;
  el.textContent = msg;
  $("toastContainer").appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function customConfirm(title, message, okText = "Confirm") {
  return new Promise((resolve) => {
    $("confirmModalTitle").textContent = title;
    $("confirmModalMessage").textContent = message;
    $("confirmOkBtn").textContent = okText;
    $("confirmModal").classList.remove("hidden");
    const done = (val) => {
      $("confirmModal").classList.add("hidden");
      $("confirmOkBtn").onclick = null;
      $("confirmCancelBtn").onclick = null;
      resolve(val);
    };
    $("confirmOkBtn").onclick = () => done(true);
    $("confirmCancelBtn").onclick = () => done(false);
  });
}

function formatBytes(b) {
  if (!b) return "0 KB";
  return b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(2)} MB`;
}

// ===== SECTION: THEME (DEFAULT LIGHT, PERSISTENT DARK) =====
function applyTheme(choice = "light") {
  document.documentElement.setAttribute("data-theme", choice);
  localStorage.setItem("pngcrate_admin_theme", choice);

  const iconClass = choice === "dark" ? "fa-regular fa-sun" : "fa-regular fa-moon";
  [$("adminThemeToggle"), $("loginThemeToggle")].forEach((btn) => {
    const icon = btn?.querySelector("i");
    if (icon) icon.className = iconClass;
  });
}

function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme") || "light";
  applyTheme(current === "dark" ? "light" : "dark");
}

// ===== SECTION: NAVIGATION TABS =====
const TAB_TITLES = {
  dashboard: "Dashboard",
  upload: "Upload PNG",
  manage: "Manage PNGs",
  pending: "Pending Queue",
  categories: "Categories",
  settings: "Site Settings"
};

function switchTab(tabName) {
  document.querySelectorAll(".tab-view").forEach((el) => el.classList.remove("active"));
  document.querySelectorAll(".nav-item").forEach((el) => el.classList.remove("active"));
  $(`tab-${tabName}`)?.classList.add("active");
  document.querySelector(`.nav-item[data-tab="${tabName}"]`)?.classList.add("active");
  $("topbarTitle").textContent = TAB_TITLES[tabName] || "Admin Panel";
  $("adminSidebar").classList.remove("open");
}

// ===== SECTION: AUTH STATE =====
onAuthStateChanged(auth, async (user) => {
  if (user && user.email === ADMIN_EMAIL) {
    state.user = user;
    $("adminLoginScreen").classList.add("hidden");
    $("adminApp").classList.remove("hidden");
    $("adminConnectedEmail").textContent = user.email;
    await loadAllData();
    switchTab("dashboard");
  } else {
    if (user) {
      await signOut(auth);
      showToast("Unauthorized account. Use Admin Email.", "error");
    }
    state.user = null;
    $("adminLoginScreen").classList.remove("hidden");
    $("adminApp").classList.add("hidden");
  }
});

// ===== SECTION: DATA LOADERS =====
async function loadAllData() {
  // Load PNGs
  try {
    const snap = await getDocs(query(collection(db, "pngs"), orderBy("createdAt", "desc")));
    state.pngs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (e) {
    const snap = await getDocs(collection(db, "pngs")).catch(() => ({ docs: [] }));
    state.pngs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  // Load Users
  const uSnap = await getDocs(collection(db, "users")).catch(() => ({ docs: [] }));
  state.users = uSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  // Load Categories
  const cSnap = await getDocs(collection(db, "categories")).catch(() => ({ docs: [] }));
  if (!cSnap.empty) {
    state.categoryDocs = cSnap.docs.map((d) => ({ id: d.id, name: d.data().name })).filter((c) => c.name);
    state.categories = state.categoryDocs.map((c) => c.name);
  }

  // Load Site Config
  const cfgSnap = await getDoc(doc(db, "settings", "siteConfig")).catch(() => null);
  if (cfgSnap && cfgSnap.exists()) {
    state.siteConfig = { ...state.siteConfig, ...cfgSnap.data() };
  }

  updateDashboardStats();
  renderCategoriesUI();
  renderManageList();
  renderPendingList();
  populateSiteSettingsForm();
}

function updateDashboardStats() {
  const approved = state.pngs.filter((p) => p.status !== "pending");
  const pending = state.pngs.filter((p) => p.status === "pending");

  $("statTotalPngs").textContent = approved.length;
  $("statTotalDownloads").textContent = approved.reduce((s, p) => s + (p.downloads || 0), 0);
  $("statTotalUsers").textContent = state.users.length;
  $("statPendingCount").textContent = pending.length;

  const badge = $("sidebarPendingBadge");
  badge.textContent = pending.length;
  badge.classList.toggle("hidden", pending.length === 0);
}

// ===== SECTION: CATEGORIES =====
function renderCategoriesUI() {
  $("aCategory").innerHTML = state.categories
    .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
    .join("");

  $("manageCategoryFilter").innerHTML =
    `<option value="all">All Categories</option>` +
    state.categories
      .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
      .join("");

  const listEl = $("categoryList");
  if (!state.categoryDocs.length) {
    listEl.innerHTML = `<p class="muted-note">Using default categories. Add one above to save in Firestore.</p>`;
    return;
  }
  listEl.innerHTML = state.categoryDocs
    .map((c) => `
      <div class="cat-row">
        <span>${escapeHtml(c.name)}</span>
        <button type="button" class="btn btn-danger-outline btn-sm" data-del-cat="${c.id}">
          <i class="fa-regular fa-trash-can"></i>
        </button>
      </div>
    `).join("");

  listEl.querySelectorAll("[data-del-cat]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (await customConfirm("Delete Category", "Remove this category?", "Delete")) {
        await deleteDoc(doc(db, "categories", btn.dataset.delCat));
        showToast("Category removed.");
        loadAllData();
      }
    });
  });
}

// ===== SECTION: MANAGE & PENDING LISTS =====
function renderManageList() {
  let list = state.pngs.filter((p) => p.status !== "pending");
  if (state.manageCategory !== "all") {
    list = list.filter((p) => (p.category || "").toLowerCase() === state.manageCategory.toLowerCase());
  }
  if (state.manageSearch.trim()) {
    const q = state.manageSearch.trim().toLowerCase();
    list = list.filter((p) => (p.title || "").toLowerCase().includes(q));
  }

  $("manageEmpty").classList.toggle("hidden", list.length > 0);
  $("manageList").innerHTML = list
    .map((p) => `
      <div class="admin-png-card">
        <div class="admin-png-thumb"><img src="${escapeHtml(p.imageUrl)}" alt="${escapeHtml(p.title)}" loading="lazy" /></div>
        <div class="admin-png-info">
          <h4>${escapeHtml(p.title)}</h4>
          <span class="admin-png-meta">${escapeHtml(p.category || "General")} • ${p.downloads || 0} DL</span>
          <div class="admin-png-actions">
            <button type="button" class="btn btn-danger-outline btn-sm" data-del="${p.id}">
              <i class="fa-regular fa-trash-can"></i> Delete
            </button>
          </div>
        </div>
      </div>
    `).join("");

  $("manageList").querySelectorAll("[data-del]").forEach((b) => {
    b.addEventListener("click", async () => {
      if (await customConfirm("Delete PNG", "Delete this PNG from Firestore?", "Delete")) {
        await deleteDoc(doc(db, "pngs", b.dataset.del));
        showToast("PNG deleted.");
        loadAllData();
      }
    });
  });
}

function renderPendingList() {
  const pending = state.pngs.filter((p) => p.status === "pending");
  $("pendingEmpty").classList.toggle("hidden", pending.length > 0);
  $("pendingList").innerHTML = pending
    .map((p) => `
      <div class="admin-png-card">
        <div class="admin-png-thumb"><img src="${escapeHtml(p.imageUrl)}" alt="${escapeHtml(p.title)}" loading="lazy" /></div>
        <div class="admin-png-info">
          <h4>${escapeHtml(p.title)}</h4>
          <span class="admin-png-meta">By ${escapeHtml(p.uploaderName || "User")}</span>
          <div class="admin-png-actions">
            <button type="button" class="btn btn-primary btn-sm" data-app="${p.id}">Approve</button>
            <button type="button" class="btn btn-danger-outline btn-sm" data-rej="${p.id}">Reject</button>
          </div>
        </div>
      </div>
    `).join("");

  $("pendingList").querySelectorAll("[data-app]").forEach((b) => {
    b.addEventListener("click", async () => {
      await updateDoc(doc(db, "pngs", b.dataset.app), { status: "approved" });
      showToast("PNG approved & live!");
      loadAllData();
    });
  });
  $("pendingList").querySelectorAll("[data-rej]").forEach((b) => {
    b.addEventListener("click", async () => {
      if (await customConfirm("Reject PNG", "Reject and delete this submission?", "Reject")) {
        await deleteDoc(doc(db, "pngs", b.dataset.rej));
        showToast("Submission rejected.");
        loadAllData();
      }
    });
  });
}

function populateSiteSettingsForm() {
  $("cfgPerPage").value = state.siteConfig.perPage || 12;
  $("cfgContactEmail").value = state.siteConfig.contactEmail || "info@pngcrate.com";
  $("cfgAnnouncement").value = state.siteConfig.announcementText || "";
  $("cfgAllowUploads").checked = state.siteConfig.allowUserUploads !== false;
  $("cfgAnnouncementEnabled").checked = Boolean(state.siteConfig.announcementEnabled);
  $("cfgMaintenance").checked = Boolean(state.siteConfig.maintenanceMode);
}

// ===== SECTION: ADMIN UPLOAD TAGS =====
function renderAdminTags() {
  $("aTagsList").innerHTML = state.uploadTags
    .map((t, i) => `<span class="tag-chip-edit">${escapeHtml(t)} <button type="button" data-idx="${i}"><i class="fa-solid fa-xmark"></i></button></span>`)
    .join("");
  $("aTagsList").querySelectorAll("button").forEach((b) => {
    b.addEventListener("click", () => {
      state.uploadTags.splice(Number(b.dataset.idx), 1);
      renderAdminTags();
    });
  });
}

// ===== SECTION: EVENTS =====
function initEvents() {
  // Theme toggles
  $("adminThemeToggle").addEventListener("click", toggleTheme);
  $("loginThemeToggle").addEventListener("click", toggleTheme);

  // Mobile sidebar
  $("openSidebarBtn").addEventListener("click", () => $("adminSidebar").classList.add("open"));
  $("closeSidebarBtn").addEventListener("click", () => $("adminSidebar").classList.remove("open"));

  // Admin Login / Logout
  $("adminLoginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("adminLoginBtn");
    btn.disabled = true;
    try {
      await signInWithEmailAndPassword(auth, $("adminEmailInput").value.trim(), $("adminPasswordInput").value);
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      btn.disabled = false;
    }
  });
  $("adminLogoutBtn").addEventListener("click", async () => {
    if (await customConfirm("Log Out", "Log out of Admin Panel?", "Log Out")) {
      await signOut(auth);
    }
  });

  // Navigation
  document.querySelectorAll(".nav-item").forEach((b) => {
    b.addEventListener("click", () => switchTab(b.dataset.tab));
  });
  document.querySelectorAll("[data-goto]").forEach((b) => {
    b.addEventListener("click", () => switchTab(b.dataset.goto));
  });

  // Manage filters
  $("manageSearchInput").addEventListener("input", (e) => {
    state.manageSearch = e.target.value;
    renderManageList();
  });
  $("manageCategoryFilter").addEventListener("change", (e) => {
    state.manageCategory = e.target.value;
    renderManageList();
  });

  // Categories form
  $("addCategoryForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("newCategoryInput").value.trim();
    if (!name) return;
    await addDoc(collection(db, "categories"), { name });
    $("newCategoryInput").value = "";
    showToast(`Added "${name}" category!`);
    loadAllData();
  });

  // Site Settings form
  $("siteConfigForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const updates = {
      perPage: Number($("cfgPerPage").value) || 12,
      contactEmail: $("cfgContactEmail").value.trim() || "info@pngcrate.com",
      announcementText: $("cfgAnnouncement").value.trim(),
      allowUserUploads: $("cfgAllowUploads").checked,
      announcementEnabled: $("cfgAnnouncementEnabled").checked,
      maintenanceMode: $("cfgMaintenance").checked
    };
    await setDoc(doc(db, "settings", "siteConfig"), updates, { merge: true });
    state.siteConfig = { ...state.siteConfig, ...updates };
    showToast("Site settings saved!");
  });

  // Upload file preview
  $("aUploadFile").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    state.uploadFile = file;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        state.uploadSpecs = {
          width: img.width,
          height: img.height,
          sizeText: formatBytes(file.size),
          format: file.type.includes("webp") ? "WEBP" : "PNG"
        };
        $("aSpecRes").textContent = `${img.width} × ${img.height} px`;
        $("aSpecSize").textContent = state.uploadSpecs.sizeText;
        $("aSpecFmt").textContent = state.uploadSpecs.format;
      };
      img.src = ev.target.result;
      $("aUploadPreview").src = ev.target.result;
      $("aUploadPreview").classList.remove("hidden");
      $("aDropPlaceholder").classList.add("hidden");
    };
    reader.readAsDataURL(file);
  });

  // Tags input
  $("aTagInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const val = e.target.value.trim().replace(/^#/, "");
      if (val && !state.uploadTags.includes(val)) {
        state.uploadTags.push(val);
        renderAdminTags();
      }
      e.target.value = "";
    }
  });

  // Admin Upload Submit (Cloudinary)
  $("adminUploadForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.uploadFile) return showToast("Select a PNG first.", "error");
    const btn = $("aPublishBtn");
    btn.disabled = true;
    $("aUploadProgressWrap").classList.remove("hidden");

    try {
      const title = $("aTitle").value.trim();
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + Date.now().toString().slice(-4);
      const imageUrl = await uploadToCloudinary(state.uploadFile, (pct) => {
        $("aUploadProgressBar").style.width = `${pct}%`;
        $("aUploadProgressText").textContent = `${pct}%`;
      });

      await addDoc(collection(db, "pngs"), {
        title,
        slug,
        category: $("aCategory").value,
        license: $("aLicense").value,
        tags: state.uploadTags,
        description: $("aDescription").value.trim(),
        imageUrl,
        width: state.uploadSpecs.width,
        height: state.uploadSpecs.height,
        resolution: `${state.uploadSpecs.width} × ${state.uploadSpecs.height} px`,
        fileSize: state.uploadFile.size,
        sizeText: state.uploadSpecs.sizeText,
        format: state.uploadSpecs.format,
        status: "approved",
        downloads: 0,
        likes: 0,
        uploaderId: state.user.uid,
        uploaderName: "PNGCrate Official",
        uploaderUsername: "admin",
        uploaderEmail: state.user.email,
        uploaderVerified: true,
        createdAt: serverTimestamp()
      });

      showToast("PNG published live with Verified Badge!");
      $("adminUploadForm").reset();
      state.uploadFile = null;
      state.uploadTags = [];
      renderAdminTags();
      $("aUploadPreview").classList.add("hidden");
      $("aDropPlaceholder").classList.remove("hidden");
      $("aUploadProgressWrap").classList.add("hidden");
      await loadAllData();
      switchTab("manage");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      btn.disabled = false;
    }
  });
}

applyTheme(localStorage.getItem("pngcrate_admin_theme") || "light");
initEvents();
