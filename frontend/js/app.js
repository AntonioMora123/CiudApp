// ============================================================================
// CiudApp — Lógica del Prototipo Funcional MVP (SRS v1.0)
// Campus Irapuato-Salamanca | Universidad de Guanajuato
// ============================================================================

// Estado en memoria
let state = {
  reports: [],
  currentUser: null,
  locationConfirmed: false,
  selectedCoords: { x: 48, y: 45 },
  latitude: null,
  longitude: null,
  evidenceBase64: "",
  activeReportId: null,
  pendingStatusChange: null
};

const API_BASE = "/api";

async function apiRequest(path, options = {}) {
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: "same-origin",
    headers: isFormData
      ? (options.headers || {})
      : { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options
  });
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || "No se pudo completar la solicitud.");
  }

  return data;
}

async function loadReports() {
  if (!state.currentUser) {
    state.reports = [];
    return;
  }

  const data = await apiRequest(
    "/reports"
  );
  state.reports = data.reports || [];
}

async function initStorage() {
  state.reports = [];
  try {
    const data = await apiRequest("/auth/me");
    state.currentUser = data.user;
    await loadReports();
  } catch (error) {
    state.currentUser = null;
  }
}

function showBanner(message, type = "success") {
  const banner = document.getElementById("globalBanner");
  banner.textContent = message;
  banner.className = `global-banner ${type}`;
  banner.classList.remove("hidden");
  clearTimeout(banner._timer);
  banner._timer = setTimeout(() => {
    banner.classList.add("hidden");
  }, 5500);
}

function formatNow() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Control de navegación y permisos
function switchView(viewId) {
  if (!state.currentUser && viewId !== "view-auth") {
    showBanner("Debes iniciar sesión para acceder a las funciones privadas.", "error");
    viewId = "view-auth";
  }

  if (viewId === "view-admin-panel" && state.currentUser?.role !== "autorizado") {
    showBanner("Acceso denegado: Solo usuarios autorizados pueden gestionar reportes.", "error");
    return;
  }

  document.querySelectorAll(".view-section").forEach((sec) => sec.classList.add("hidden"));
  document.getElementById(viewId).classList.remove("hidden");

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === viewId);
  });

  if (viewId === "view-my-reports") renderMyReports();
  if (viewId === "view-admin-panel") renderAdminPanel();
  if (viewId === "view-new-report") resetNewReportForm();
}

function updateHeaderUI() {
  const nav = document.getElementById("mainNav");
  const sessionBox = document.getElementById("userSessionBox");
  const adminNavBtn = document.getElementById("navAdminBtn");

  if (!state.currentUser) {
    nav.classList.add("hidden");
    sessionBox.classList.add("hidden");
    adminNavBtn.classList.add("hidden");
    switchView("view-auth");
    return;
  }

  nav.classList.remove("hidden");
  sessionBox.classList.remove("hidden");
  adminNavBtn.classList.toggle("hidden", state.currentUser.role !== "autorizado");
  document.getElementById("currentUserName").textContent = state.currentUser.name;
  document.getElementById("currentUserRoleBadge").textContent =
    state.currentUser.role === "autorizado" ? "Usuario Autorizado" : "Ciudadano";

  // Mostrar vista inicial según rol
  if (state.currentUser.role === "autorizado") {
    switchView("view-admin-panel");
  } else {
    switchView("view-my-reports");
  }
}

async function loginUser(credentials) {
  const data = await apiRequest("/auth/login", {
    method: "POST",
    body: JSON.stringify(credentials)
  });
  state.currentUser = data.user;
  await loadReports();
  showBanner(`Bienvenido(a), ${data.user.name}.`, "success");
  updateHeaderUI();
}

async function logoutUser() {
  try {
    await apiRequest("/auth/logout", { method: "POST" });
  } catch (error) {
    showBanner(error.message, "error");
    return;
  }

  state.currentUser = null;
  state.reports = [];
  showBanner("Sesión cerrada correctamente. Tus reportes permanecen guardados.", "warning");
  updateHeaderUI();
}

// Renderizado de tarjetas de reporte
function statusClass(status) {
  return `status-${status.replace(/\s+/g, "-")}`;
}

function createReportCard(report, showAuthor = false) {
  const card = document.createElement("article");
  card.className = "report-card";
  card.innerHTML = `
    <div>
      <div class="report-card-top">
        <span class="folio-tag">${report.id}</span>
        <span class="status-pill ${statusClass(report.status)}">${report.status}</span>
      </div>
      <h3 style="margin-top:0.55rem;">${escapeHtml(report.title)}</h3>
      <div class="report-meta" style="margin-top:0.4rem;">
        <span><strong>Categoría:</strong> ${escapeHtml(report.category)}</span>
        <span><strong>Ubicación:</strong> ${escapeHtml(report.zone)}</span>
        ${showAuthor ? `<span><strong>Ciudadano:</strong> ${escapeHtml(report.authorName)}</span>` : ""}
        <span><strong>Fecha:</strong> ${report.createdAt}</span>
      </div>
    </div>
    <button type="button" class="btn btn-outline btn-sm btn-block">Ver detalle y seguimiento</button>
  `;
  card.querySelector("button").addEventListener("click", () => openReportDetail(report.id));
  return card;
}

async function renderMyReports() {
  try {
    await loadReports();
  } catch (error) {
    showBanner(error.message, "error");
    return;
  }
  const container = document.getElementById("myReportsList");
  const query = document.getElementById("mySearchInput").value.toLowerCase().trim();
  const statusFilter = document.getElementById("myStatusFilter").value;

  // Solo reportes creados por el usuario actual
  const filtered = state.reports.filter((r) => {
    if (r.authorId !== state.currentUser.id) return false;
    if (statusFilter !== "TODOS" && r.status !== statusFilter) return false;
    if (query && !(`${r.id} ${r.title} ${r.zone}`.toLowerCase().includes(query))) return false;
    return true;
  });

  container.innerHTML = "";
  if (filtered.length === 0) {
    container.innerHTML = `<div class="card"><p class="muted">No se encontraron reportes asociados a tu cuenta con los filtros actuales.</p></div>`;
    return;
  }

  filtered.forEach((rep) => container.appendChild(createReportCard(rep, false)));
}

async function renderAdminPanel() {
  try {
    await loadReports();
  } catch (error) {
    showBanner(error.message, "error");
    return;
  }
  const kpiContainer = document.getElementById("adminKpis");
  const counts = {
    total: state.reports.length,
    Reportado: state.reports.filter((r) => r.status === "Reportado").length,
    "En proceso": state.reports.filter((r) => r.status === "En proceso" || r.status === "Recibido").length,
    Resuelto: state.reports.filter((r) => r.status === "Resuelto").length
  };

  kpiContainer.innerHTML = `
    <div class="kpi-card"><span>Total Reportes CIS</span><strong>${counts.total}</strong></div>
    <div class="kpi-card"><span>Nuevos (Reportado)</span><strong>${counts.Reportado}</strong></div>
    <div class="kpi-card"><span>Recibidos / En proceso</span><strong>${counts["En proceso"]}</strong></div>
    <div class="kpi-card"><span>Resueltos</span><strong>${counts.Resuelto}</strong></div>
  `;

  const container = document.getElementById("adminReportsList");
  const query = document.getElementById("adminSearchInput").value.toLowerCase().trim();
  const catFilter = document.getElementById("adminCategoryFilter").value;
  const statusFilter = document.getElementById("adminStatusFilter").value;

  const filtered = state.reports.filter((r) => {
    if (catFilter !== "TODAS" && r.category !== catFilter) return false;
    if (statusFilter !== "TODOS" && r.status !== statusFilter) return false;
    if (query && !(`${r.id} ${r.title} ${r.zone} ${r.authorName}`.toLowerCase().includes(query))) return false;
    return true;
  });

  container.innerHTML = "";
  if (filtered.length === 0) {
    container.innerHTML = `<div class="card"><p class="muted">No hay reportes que coincidan con los criterios seleccionados.</p></div>`;
    return;
  }

  filtered.forEach((rep) => container.appendChild(createReportCard(rep, true)));
}

// Formulario de creación de reporte
function resetNewReportForm() {
  document.getElementById("newReportForm").reset();
  document.querySelectorAll(".field-error").forEach((el) => (el.textContent = ""));
  state.locationConfirmed = false;
  state.selectedCoords = { x: 48, y: 45 };
  state.latitude = null;
  state.longitude = null;
  state.evidenceBase64 = "";
  updateLocationConfirmationUI();
  document.getElementById("mapPin").style.left = "48%";
  document.getElementById("mapPin").style.top = "45%";
  document.getElementById("coordsDisplay").textContent = "Coordenadas relativas: X: 48%, Y: 45%";
  document.getElementById("evidencePreviewContainer").classList.add("hidden");
}

function updateLocationConfirmationUI() {
  const tag = document.getElementById("locationConfirmedTag");
  if (state.locationConfirmed) {
    tag.textContent = "✓ Ubicación confirmada";
    tag.className = "status-pill status-confirmed";
    document.getElementById("errLocationConfirm").textContent = "";
  } else {
    tag.textContent = "Pendiente de confirmar";
    tag.className = "status-pill status-pending";
  }
}

async function handleNewReportSubmit(e) {
  e.preventDefault();
  document.querySelectorAll(".field-error").forEach((el) => (el.textContent = ""));

  const title = document.getElementById("repTitle").value.trim();
  const category = document.getElementById("repCategory").value;
  const description = document.getElementById("repDescription").value.trim();
  const zone = document.getElementById("repCampusZone").value;
  const locationRef = document.getElementById("repLocationRef").value.trim();

  let valid = true;
  if (!title) {
    document.getElementById("errTitle").textContent = "El título del problema es obligatorio.";
    valid = false;
  }
  if (!category) {
    document.getElementById("errCategory").textContent = "Selecciona una categoría para clasificar el reporte.";
    valid = false;
  }
  if (!description) {
    document.getElementById("errDescription").textContent = "Describe brevemente el problema detectado.";
    valid = false;
  }
  if (!zone) {
    document.getElementById("errZone").textContent = "Selecciona la sede o edificio del campus.";
    valid = false;
  }
  if (!locationRef) {
    document.getElementById("errLocRef").textContent = "Indica una referencia específica (piso, aula, pasillo).";
    valid = false;
  }
  if (!state.locationConfirmed) {
    document.getElementById("errLocationConfirm").textContent =
      "Debes revisar y confirmar la ubicación antes de enviar el reporte.";
    valid = false;
  }

  if (!valid) {
    showBanner("Faltan campos obligatorios o confirmar la ubicación. Revisa los avisos en rojo.", "warning");
    return;
  }

  try {
    const formData = new FormData();
    formData.append("title", title);
    formData.append("category", category);
    formData.append("description", description);
    formData.append("zone", zone);
    formData.append("locationRef", locationRef);
    formData.append("locationConfirmed", String(state.locationConfirmed));
    if (state.latitude !== null && state.longitude !== null) {
      formData.append("latitude", String(state.latitude));
      formData.append("longitude", String(state.longitude));
    }

    const evidenceFile = document.getElementById("repEvidence").files[0];
    if (evidenceFile) formData.append("evidence", evidenceFile);

    const data = await apiRequest("/reports", {
      method: "POST",
      body: formData
    });

    state.reports.unshift(data.report);
    showBanner(`¡Reporte registrado con éxito! Folio asignado: ${data.report.id}.`, "success");
    switchView("view-my-reports");
  } catch (error) {
    showBanner(error.message, "error");
  }
}

// Modal de detalle y actualización de estado
async function openReportDetail(reportId) {
  let report;
  try {
    const data = await apiRequest(`/reports/${encodeURIComponent(reportId)}`);
    report = data.report;
  } catch (error) {
    showBanner(error.message, "error");
    return;
  }

  if (!report) return;

  state.activeReportId = report.id;
  document.getElementById("modalFolio").textContent = report.id;
  document.getElementById("modalReportTitle").textContent = report.title;
  document.getElementById("modalStatusBadge").innerHTML = `<span class="status-pill ${statusClass(report.status)}">${report.status}</span>`;
  document.getElementById("modalCategory").textContent = report.category;
  document.getElementById("modalAuthor").textContent = report.authorName;
  document.getElementById("modalDate").textContent = report.createdAt;
  const locationCoordinates = report.latitude !== null && report.longitude !== null
    ? `Latitud: ${report.latitude}, Longitud: ${report.longitude}`
    : `Croquis relativo X:${report.coords.x}%, Y:${report.coords.y}%`;
  document.getElementById("modalLocation").textContent =
    `${report.zone} — ${report.locationRef} (${locationCoordinates})`;
  document.getElementById("modalDescription").textContent = report.description;

  const evBlock = document.getElementById("modalEvidenceBlock");
  if (report.evidenceUrl) {
    document.getElementById("modalEvidenceImg").src = report.evidenceUrl;
    evBlock.classList.remove("hidden");
  } else {
    evBlock.classList.add("hidden");
  }

  // Solo usuarios autorizados ven controles de cambio de estado
  const adminBox = document.getElementById("adminActionBox");
  if (state.currentUser?.role === "autorizado") {
    adminBox.classList.remove("hidden");
    document.getElementById("newStatusSelect").value = report.status;
    document.getElementById("statusNoteInput").value = "";
  } else {
    adminBox.classList.add("hidden");
  }

  const historyList = document.getElementById("modalHistoryList");
  historyList.innerHTML = report.history
    .map(
      (h) => `
      <li>
        <strong>${h.status}</strong> • <span class="muted-sm">${h.date} (${escapeHtml(h.by)})</span>
        ${h.note ? `<div class="muted-sm">${escapeHtml(h.note)}</div>` : ""}
      </li>`
    )
    .join("");

  document.getElementById("detailModal").classList.remove("hidden");
}

function closeDetailModal() {
  document.getElementById("detailModal").classList.add("hidden");
  state.activeReportId = null;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Eventos del DOM
document.addEventListener("DOMContentLoaded", async () => {
  await initStorage();
  updateHeaderUI();

  // Tabs de Auth
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const isLogin = btn.dataset.authTab === "login";
      document.getElementById("loginForm").classList.toggle("hidden", !isLogin);
      document.getElementById("registerForm").classList.toggle("hidden", isLogin);
    });
  });

  // Login manual
  document.getElementById("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("loginEmail").value.trim().toLowerCase();
    const pass = document.getElementById("loginPassword").value;
    const errEl = document.getElementById("loginError");

    try {
      await loginUser({ email, password: pass });
      errEl.classList.add("hidden");
    } catch (error) {
      errEl.textContent = error.message;
      errEl.classList.remove("hidden");
    }
  });

  // Registro manual
  document.getElementById("registerForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("regName").value.trim();
    const email = document.getElementById("regEmail").value.trim().toLowerCase();
    const password = document.getElementById("regPassword").value;
    const role = document.getElementById("regRole").value;
    const errEl = document.getElementById("registerError");

    if (!name || !email || password.length < 6) {
      errEl.textContent = "Completa todos los campos y usa una contraseña de al menos 6 caracteres.";
      errEl.classList.remove("hidden");
      return;
    }
    try {
      await apiRequest("/auth/register", {
        method: "POST",
        body: JSON.stringify({ name, email, password, role })
      });
      errEl.classList.add("hidden");
      showBanner("Cuenta creada correctamente. Ya puedes iniciar sesión.", "success");
      document.querySelector('[data-auth-tab="login"]').click();
      document.getElementById("loginEmail").value = email;
    } catch (error) {
      errEl.textContent = error.message;
      errEl.classList.remove("hidden");
    }
  });

  // Navegación principal
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  document.getElementById("logoutBtn").addEventListener("click", logoutUser);
  document.getElementById("goToNewReportBtn").addEventListener("click", () => switchView("view-new-report"));
  document.getElementById("cancelNewReportBtn").addEventListener("click", () => switchView("view-my-reports"));

  // Filtros de listado
  document.getElementById("mySearchInput").addEventListener("input", renderMyReports);
  document.getElementById("myStatusFilter").addEventListener("change", renderMyReports);
  document.getElementById("adminSearchInput").addEventListener("input", renderAdminPanel);
  document.getElementById("adminCategoryFilter").addEventListener("change", renderAdminPanel);
  document.getElementById("adminStatusFilter").addEventListener("change", renderAdminPanel);

  // Croquis interactivo y confirmación de ubicación
  const mapCanvas = document.getElementById("campusMapCanvas");
  mapCanvas.addEventListener("click", (e) => {
    const rect = mapCanvas.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    state.selectedCoords = { x, y };
    state.latitude = null;
    state.longitude = null;
    state.locationConfirmed = false;
    updateLocationConfirmationUI();
    document.getElementById("mapPin").style.left = `${x}%`;
    document.getElementById("mapPin").style.top = `${y}%`;
    document.getElementById("coordsDisplay").textContent = `Coordenadas relativas: X: ${x}%, Y: ${y}%`;
  });

  ["repCampusZone", "repLocationRef"].forEach((id) => {
    document.getElementById(id).addEventListener("input", () => {
      state.locationConfirmed = false;
      state.latitude = null;
      state.longitude = null;
      updateLocationConfirmationUI();
    });
  });

  document.getElementById("useCurrentLocationBtn").addEventListener("click", () => {
    if (!navigator.geolocation) {
      document.getElementById("errLocationConfirm").textContent =
        "Este navegador no permite obtener la ubicación actual.";
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        state.latitude = position.coords.latitude;
        state.longitude = position.coords.longitude;
        document.getElementById("coordsDisplay").textContent =
          `Ubicación actual: ${state.latitude.toFixed(6)}, ${state.longitude.toFixed(6)}`;
        showBanner("Ubicación actual obtenida. Revísala y confírmala antes de enviar.", "success");
      },
      () => {
        document.getElementById("errLocationConfirm").textContent =
          "No fue posible obtener la ubicación. Puedes continuar con la referencia textual del campus.";
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });

  document.getElementById("confirmLocationBtn").addEventListener("click", () => {
    const zone = document.getElementById("repCampusZone").value;
    const ref = document.getElementById("repLocationRef").value.trim();
    if (!zone || !ref) {
      document.getElementById("errLocationConfirm").textContent =
        "Selecciona primero la sede y escribe la referencia antes de confirmar.";
      return;
    }
    state.locationConfirmed = true;
    updateLocationConfirmationUI();
    showBanner(`Ubicación confirmada: ${zone} (${ref}).`, "success");
  });

  // Evidencia fotográfica opcional
  document.getElementById("repEvidence").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      state.evidenceBase64 = reader.result;
      document.getElementById("evidencePreviewImg").src = state.evidenceBase64;
      document.getElementById("evidencePreviewContainer").classList.remove("hidden");
    };
    reader.readAsDataURL(file);
  });

  document.getElementById("removeEvidenceBtn").addEventListener("click", () => {
    state.evidenceBase64 = "";
    document.getElementById("repEvidence").value = "";
    document.getElementById("evidencePreviewContainer").classList.add("hidden");
  });

  // Envío de nuevo reporte
  document.getElementById("newReportForm").addEventListener("submit", handleNewReportSubmit);

  // Cierre de modal detalle
  document.getElementById("closeModalBtn").addEventListener("click", closeDetailModal);
  document.getElementById("detailModal").addEventListener("click", (e) => {
    if (e.target.id === "detailModal") closeDetailModal();
  });

  // Solicitud de cambio de estado con confirmación explícita
  document.getElementById("requestStatusChangeBtn").addEventListener("click", () => {
    if (state.currentUser?.role !== "autorizado") return;
    const newStatus = document.getElementById("newStatusSelect").value;
    const note = document.getElementById("statusNoteInput").value.trim();
    state.pendingStatusChange = { newStatus, note };
    document.getElementById("confirmActionText").textContent =
      `¿Confirmas actualizar el reporte ${state.activeReportId} al estado "${newStatus}"?`;
    document.getElementById("confirmActionModal").classList.remove("hidden");
  });

  document.getElementById("cancelConfirmActionBtn").addEventListener("click", () => {
    state.pendingStatusChange = null;
    document.getElementById("confirmActionModal").classList.add("hidden");
  });

  document.getElementById("executeConfirmActionBtn").addEventListener("click", async () => {
    document.getElementById("confirmActionModal").classList.add("hidden");
    const report = state.reports.find((r) => r.id === state.activeReportId);
    if (!report || !state.pendingStatusChange) return;

    const { newStatus, note } = state.pendingStatusChange;

    try {
      const data = await apiRequest(`/reports/${encodeURIComponent(report.id)}/status`, {
        method: "PATCH",
        body: JSON.stringify({
          status: newStatus,
          note
        })
      });

      state.pendingStatusChange = null;
      const updatedReport = data.report;
      const index = state.reports.findIndex((item) => item.id === updatedReport.id);
      if (index >= 0) state.reports[index] = updatedReport;
      showBanner(`Estado del reporte ${updatedReport.id} actualizado a "${newStatus}".`, "success");
      openReportDetail(updatedReport.id);
      renderAdminPanel();
    } catch (error) {
      showBanner(error.message, "error");
    }
  });
});
