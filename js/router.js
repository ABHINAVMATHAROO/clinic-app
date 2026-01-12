import { watchAuth, loginEmail, signupEmail, logout, requireAuthOrMessage } from "./auth.js";
import { runSmokeTest } from "./smoke-test.js";
import { getPublicConfig, getDoctorAvailability } from "./repo.js";
import { generateSlotsForRange, generateSlotsForDate, toISODateLocal } from "./slots.js";
import { loadAvailability, saveAvailability } from "./admin-availability.js";
import { bookSlotTransactional } from "./booking.js";
import { getBookedSlotsInRange, getAppointmentsInRange} from "./repo.js";
import { setAppointmentStatus, cancelAndReopen } from "./appointments-admin.js";

const appEl = document.getElementById("app");
let authReady = false;

function notFoundPage() {
  return `
    <div class="card">
      <h2>404</h2>
      <p>Page not found.</p>
      <div class="row" style="margin-top:12px;">
        <a href="./index.html#/">Reception</a>
        <a href="./index.html#/doctor">Doctor</a>
      </div>
    </div>
  `;
}

function patientPage() {
  return `
    <div class="patient">
      <div class="hero">
        <div class="hero-title">RECEPTION</div>
      </div>

      <div class="card panel">
        <div class="tabs" style="margin-top:0;">
          <div class="row tabs-row">
            <button class="tabBtn" data-tab="new">New</button>
            <button class="tabBtn" data-tab="modify">Modify</button>
          </div>

          <div id="tab-new" class="tab-panel" style="margin-top:12px;">
            <div class="panel-head">
              <h3>Available slots</h3>
              <button id="refreshSlotsBtn" class="btn-secondary">Refresh</button>
            </div>
            <div id="slotsAccordion" class="accordion"></div>
            <div id="bookingPanel" class="booking-panel"></div>
          </div>

          <div id="tab-modify" class="tab-panel" style="margin-top:12px;">
            <div class="row search-row" style="gap:12px;">
              <input id="searchName" placeholder="Patient name" />
              <span class="search-or">OR</span>
              <input id="searchPhone" placeholder="Phone number" />
              <span class="search-or">OR</span>
              <input id="searchDate" type="date" />
            </div>
            <div class="row search-row" style="margin-top:12px;">
              <button id="searchApptsBtn" class="btn-secondary">Search</button>
            </div>
            <div id="searchStatus" class="status muted"></div>
            <div id="searchResults" class="accordion"></div>
          </div>
        </div>
      </div>
      <div id="modalHost"></div>
    </div>
  `;
}


function adminPage(isAuthReady) {
  if (!isAuthReady) {
    return `
      <div class="doctor">
        <div class="hero">
          <div class="hero-title">DOCTOR</div>
        </div>

        <div class="card doctor-card">
          <div class="tabs" style="margin-top:0;">
            <div class="row tabs-row">
              <button class="tabBtn" data-tab="today" disabled>Appointments</button>
              <button class="tabBtn" data-tab="dashboard" disabled>Dashboard</button>
            </div>

            <div id="tab-today" class="tab-panel active" style="margin-top:12px;">
              <div class="status muted">
                <span class="spinner" aria-hidden="true"></span>
                Checking your sign-in...
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  return requireAuthOrMessage(
    (user) => `
      <div class="doctor">
        <div class="hero">
          <div class="hero-title">DOCTOR</div>
        </div>

        <div class="card doctor-card">
          <div class="tabs" style="margin-top:0;">
            <div class="row tabs-row">
              <button class="tabBtn" data-tab="today">Appointments</button>
              <button class="tabBtn" data-tab="dashboard">Dashboard</button>
            </div>

            <div id="tab-today" class="tab-panel" style="margin-top:12px;">
              <div id="apptsStatus" class="status muted">Loading appointments...</div>
              <div id="apptsOut" style="margin-top:12px;"></div>
            </div>

            <div id="tab-dashboard" class="tab-panel" style="margin-top:12px;">
              <div class="row dash-controls">
                <select id="dashRange">
                  <option value="week">This week</option>
                  <option value="month">This month</option>
                  <option value="year">This year</option>
                </select>
                <button id="loadDashBtn">Load stats</button>
              </div>
              <div id="dashOut" style="margin-top:12px;"></div>
              <div id="dashChart" style="margin-top:12px;"></div>
              <div class="row" style="margin-top:12px; justify-content:space-between; width:100%;">
                <div>Logged in as: <b>${user.email ?? "(no email)"}</b></div>
                <button id="logoutBtn" class="btn-secondary">Logout</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `,
    () => `
      <div class="doctor">
        <div class="hero">
          <div class="hero-title">LOGIN</div>
        </div>

        <div class="card doctor-card login-card">
          <div class="login-stack">
            <label for="email">Username</label>
            <input id="email" placeholder="Email" />
            <label for="password">Password</label>
            <input id="password" type="password" placeholder="Password" />
            <button id="loginEmailBtn">Login</button>
            <button id="signupEmailBtn" class="btn-secondary">Sign up</button>
          </div>

          <pre id="authOut" style="margin-top:12px; white-space:pre-wrap;"></pre>
        </div>
      </div>
    `
  );
}



function render() {
  const hash = location.hash || "#/";
  if (hash === "#/") {
    document.title = "Reception";
    appEl.innerHTML = patientPage();
    wirePatient();
  } else if (hash === "#/doctor") {
    document.title = "Doctor";
    appEl.innerHTML = adminPage(authReady);
    wireAdmin();
  } else {
    document.title = "404";
    appEl.innerHTML = notFoundPage();
  }
}

async function wirePatient() {
  const refreshBtn = document.getElementById("refreshSlotsBtn");
  const slotsStatus = document.getElementById("slotsStatus");
  const slotsAccordion = document.getElementById("slotsAccordion");
  const bookingPanel = document.getElementById("bookingPanel");
  const searchName = document.getElementById("searchName");
  const searchPhone = document.getElementById("searchPhone");
  const searchDate = document.getElementById("searchDate");
  const searchBtn = document.getElementById("searchApptsBtn");
  const searchStatus = document.getElementById("searchStatus");
  const searchResults = document.getElementById("searchResults");
  const modalHost = document.getElementById("modalHost");
  const tabButtons = Array.from(document.querySelectorAll(".tabBtn"));
  const tabPanels = Array.from(document.querySelectorAll(".tab-panel"));

  function setActiveTab(name) {
    for (const btn of tabButtons) {
      btn.classList.toggle("active", btn.getAttribute("data-tab") === name);
    }
    for (const panel of tabPanels) {
      panel.classList.toggle("active", panel.id === `tab-${name}`);
    }
  }

  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const name = btn.getAttribute("data-tab");
      if (name) setActiveTab(name);
    });
  });

  setActiveTab("new");

  function normalizePhone(value) {
    return String(value ?? "").replace(/\D/g, "");
  }

  function escapeAttr(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function renderSearchCards(list) {
    if (!list.length) return `<div class="empty">No appointments.</div>`;
    return list.map((a) => {
      const start = new Date(a.start);
      const dateText = start.toLocaleDateString([], { dateStyle: "medium" });
      const timeText = start.toLocaleTimeString([], { timeStyle: "short" });
      const status = a.status ?? "booked";
      const cardClass = status === "completed" ? "card appt-completed" : "card";
      const canModify = status === "booked";
      const canCancel = status === "booked";
      return `
        <div class="${cardClass}" style="margin-top:10px;">
          <div><b>${dateText}</b> ${timeText}</div>
          <div>${a.patientName ?? "(no name)"} - ${a.patientPhone ?? ""}</div>
          <div><small>Status: <b>${status}</b></small></div>
          <div class="row appt-actions" style="margin-top:10px;">
            <button class="apptActionBtn appt-complete modifyApptBtn"
                    data-apptid="${a.id}"
                    data-slotid="${a.slotId ?? a.id}"
                    data-name="${escapeAttr(a.patientName ?? "")}"
                    data-phone="${escapeAttr(a.patientPhone ?? "")}"
                    ${canModify ? "" : "disabled"}>Modify</button>
            <button class="apptActionBtn appt-cancel cancelApptBtn"
                    data-apptid="${a.id}"
                    data-slotid="${a.slotId ?? a.id}"
                    ${canCancel ? "" : "disabled"}>Cancel</button>
          </div>
        </div>
      `;
    }).join("");
  }

  async function searchAppointments() {
    if (!searchResults) return;
    const nameQuery = (searchName?.value ?? "").trim().toLowerCase();
    const phoneQuery = normalizePhone(searchPhone?.value ?? "");
    const dateQuery = (searchDate?.value ?? "").trim();

    if (!nameQuery && !phoneQuery && !dateQuery) {
      if (searchStatus) searchStatus.textContent = "Enter name, phone, or date.";
      searchResults.innerHTML = "";
      return;
    }

    if (searchStatus) searchStatus.textContent = "Searching appointments...";
    searchResults.innerHTML = "";

    try {
      const rangeStart = new Date();
      rangeStart.setDate(rangeStart.getDate() - 180);
      rangeStart.setHours(0, 0, 0, 0);
      const rangeEnd = new Date();
      rangeEnd.setDate(rangeEnd.getDate() + 180);
      rangeEnd.setHours(23, 59, 59, 999);

      const appts = await getAppointmentsInRange(
        rangeStart.toISOString(),
        rangeEnd.toISOString()
      );

      const matches = appts.filter((a) => {
        const name = String(a.patientName ?? "").toLowerCase();
        const phone = normalizePhone(a.patientPhone ?? "");
        const start = new Date(a.start);
        const apptDate = toISODateLocal(start);

        if (nameQuery && name.includes(nameQuery)) return true;
        if (phoneQuery && phone.includes(phoneQuery)) return true;
        if (dateQuery && apptDate === dateQuery) return true;
        return false;
      });

      const booked = matches.filter((a) => (a.status ?? "booked") === "booked");
      const completed = matches.filter((a) => (a.status ?? "booked") === "completed");
      const cancelled = matches.filter((a) => (a.status ?? "booked") === "cancelled");

      const html = `
        <div class="accordion">
          <div class="accordion-item expanded" data-search-section="booked">
            <button class="accordion-header" type="button">
              <span class="accordion-title">Booked</span>
              <span class="accordion-meta">${booked.length} appointments</span>
            </button>
            <div class="accordion-body">
              ${renderSearchCards(booked)}
            </div>
          </div>
          <div class="accordion-item" data-search-section="completed">
            <button class="accordion-header" type="button">
              <span class="accordion-title">Completed</span>
              <span class="accordion-meta">${completed.length} appointments</span>
            </button>
            <div class="accordion-body">
              ${renderSearchCards(completed)}
            </div>
          </div>
          <div class="accordion-item" data-search-section="cancelled">
            <button class="accordion-header" type="button">
              <span class="accordion-title">Cancelled</span>
              <span class="accordion-meta">${cancelled.length} appointments</span>
            </button>
            <div class="accordion-body">
              ${renderSearchCards(cancelled)}
            </div>
          </div>
        </div>
      `;

      if (searchStatus) searchStatus.textContent = "";
      searchResults.innerHTML = html;
    } catch (e) {
      if (searchStatus) searchStatus.textContent = "";
      searchResults.innerHTML = `<pre style="white-space:pre-wrap;">Failed:\n${e?.message ?? String(e)}</pre>`;
    }
  }

  let cancelTarget = null;

  function renderCancelDialog() {
    if (!modalHost) return;
    if (!cancelTarget) {
      modalHost.innerHTML = "";
      return;
    }

    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-dialog modal-center">
          <button id="closeCancelBtn" class="modal-close" type="button" aria-label="Close">x</button>
          <h3>Delete appointment?</h3>
          <p class="subtle">Are you sure you want to delete this appointment?</p>
          <div class="row appt-actions" style="margin-top:12px;">
            <button id="confirmCancelYes" class="apptActionBtn appt-cancel">Yes, delete</button>
            <button id="confirmCancelNo" class="apptActionBtn appt-complete">No</button>
          </div>
        </div>
      </div>
    `;

    document.getElementById("closeCancelBtn")?.addEventListener("click", () => {
      cancelTarget = null;
      renderCancelDialog();
    });
    document.getElementById("confirmCancelNo")?.addEventListener("click", () => {
      cancelTarget = null;
      renderCancelDialog();
    });
    document.getElementById("confirmCancelYes")?.addEventListener("click", async () => {
      try {
        await cancelAndReopen({ slotId: cancelTarget.slotId });
        cancelTarget = null;
        renderCancelDialog();
        await searchAppointments();
      } catch (e) {
        cancelTarget = null;
        renderCancelDialog();
      }
    });
  }

  searchBtn?.addEventListener("click", searchAppointments);
  searchResults?.addEventListener("click", (e) => {
    const modifyBtn = e.target?.closest?.(".modifyApptBtn");
    if (modifyBtn) {
      modifyAppt = {
        id: modifyBtn.getAttribute("data-apptid"),
        slotId: modifyBtn.getAttribute("data-slotid"),
        patientName: modifyBtn.getAttribute("data-name") ?? "",
        patientPhone: modifyBtn.getAttribute("data-phone") ?? "",
      };
      setActiveTab("new");
      loadSlots();
      return;
    }

    const cancelBtn = e.target?.closest?.(".cancelApptBtn");
    if (cancelBtn) {
      cancelTarget = {
        apptId: cancelBtn.getAttribute("data-apptid"),
        slotId: cancelBtn.getAttribute("data-slotid"),
      };
      renderCancelDialog();
      return;
    }

    const header = e.target?.closest?.(".accordion-header");
    if (!header) return;
    const item = header.closest(".accordion-item");
    if (item) item.classList.toggle("expanded");
  });

  let selectedSlot = null;
  let modifyAppt = null;
  let slotsByDate = new Map();
  let dateOrder = [];
  let cachedConfig = null;
  let cachedAvail = null;

  function setStatus(message) {
    if (!slotsStatus) return;
    slotsStatus.textContent = message;
  }

  function formatDateLabel(date) {
    return date.toLocaleDateString([], {
      weekday: "long",
      month: "short",
      day: "numeric",
    });
  }

  function renderSlotsList(list) {
    if (!list.length) {
      return `<div class="empty">No slots available.</div>`;
    }

    const sorted = [...list].sort(
      (a, b) => new Date(a.startISO) - new Date(b.startISO)
    );
    const slotDurationMin = sorted.length
      ? Math.max(
          5,
          Math.round(
            (new Date(sorted[0].endISO) - new Date(sorted[0].startISO)) / 60000
          )
        )
      : 15;
    const cols = Math.max(1, Math.floor(60 / slotDurationMin));

    const slotsByHour = new Map();
    for (const s of sorted) {
      const start = new Date(s.startISO);
      const hourKey = start.getHours();
      if (!slotsByHour.has(hourKey)) slotsByHour.set(hourKey, []);
      slotsByHour.get(hourKey).push(s);
    }

    const hours = Array.from(slotsByHour.keys()).sort((a, b) => a - b);
    let html = `<div class="slot-grid-hours">`;

    for (const hour of hours) {
      const hourDate = new Date();
      hourDate.setHours(hour, 0, 0, 0);
      const hourLabel = hourDate.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });

      const rowSlots = slotsByHour.get(hour) ?? [];
      html += `
        <div class="slot-hour-row">
          <div class="slot-hour-label">${hourLabel}</div>
          <div class="slot-hour-grid" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">
            ${rowSlots
              .map((s) => {
                const start = new Date(s.startISO);
                const label = start.toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                });
                const isBooked = !!s.booked;
                const btnClass = isBooked ? "slotBtn booked" : "slotBtn";
                const disabledAttr = isBooked ? "disabled" : "";
                return `<button class="${btnClass}" data-start="${s.startISO}" data-end="${s.endISO}" data-booked="${isBooked}" ${disabledAttr}>${label}</button>`;
              })
              .join("")}
          </div>
        </div>
      `;
    }

    html += `</div>`;
    return html;
  }

  function renderDateBody(dateKey, bodyEl) {
    const list = slotsByDate.get(dateKey) ?? [];
    bodyEl.innerHTML = renderSlotsList(list);
    bodyEl.dataset.loaded = "true";
  }

  function buildAccordion() {
    if (!slotsAccordion) return;
    const today = new Date();
    const todayKey = toISODateLocal(today);

    let html = "";
    for (let i = 0; i < dateOrder.length; i++) {
      const dateKey = dateOrder[i];
      const dateObj = new Date(dateKey + "T00:00:00");
      const isToday = dateKey === todayKey;
      const title = isToday ? `Today - ${formatDateLabel(dateObj)}` : formatDateLabel(dateObj);
      const count = (slotsByDate.get(dateKey) ?? []).filter((s) => !s.booked).length;
      const expandedClass = isToday ? "expanded" : "";
      const bodyContent = isToday
        ? renderSlotsList(slotsByDate.get(dateKey) ?? [])
        : `<div class="muted">Expand to view slots.</div>`;

      html += `
        <div class="accordion-item ${expandedClass}" data-date="${dateKey}">
          <button class="accordion-header" type="button">
            <span class="accordion-title">${title}</span>
            <span class="accordion-meta">${count} slots</span>
          </button>
          <div class="accordion-body" data-loaded="${isToday ? "true" : "false"}">
            ${bodyContent}
          </div>
        </div>
      `;
    }

    html += `
      <div class="accordion-item" data-custom="true">
        <button class="accordion-header" type="button">
          <span class="accordion-title">Custom date</span>
          <span class="accordion-meta">Pick a date</span>
        </button>
        <div class="accordion-body">
          <div class="row" style="gap:12px;">
            <label>
              Date
              <input id="customDateInput" type="date" />
            </label>
            <button id="customDateBtn" class="btn-secondary">Show slots</button>
          </div>
          <div id="customSlotsOut" style="margin-top:12px;"></div>
        </div>
      </div>
    `;

    slotsAccordion.innerHTML = html;

    const customInput = document.getElementById("customDateInput");
    if (customInput) {
      customInput.min = todayKey;
      customInput.value = todayKey;
    }
    document.getElementById("customDateBtn")?.addEventListener("click", loadCustomDate);
  }

  async function ensureConfigAvail() {
    if (!cachedConfig) cachedConfig = await getPublicConfig();
    if (!cachedAvail) cachedAvail = await getDoctorAvailability();
    return { config: cachedConfig, avail: cachedAvail };
  }

  async function loadSlots() {
    try {
      setStatus("Loading availability...");
      slotsByDate = new Map();
      dateOrder = [];

      const { config, avail } = await ensureConfigAvail();
      const slotDurationMin = config.slotDurationMin ?? 15;

      const startLocal = new Date();
      startLocal.setHours(0, 0, 0, 0);

      const days = 7;
      const rangeStartISO = new Date(startLocal).toISOString();
      const rangeEndLocal = new Date(startLocal);
      rangeEndLocal.setDate(rangeEndLocal.getDate() + days);
      const rangeEndISO = rangeEndLocal.toISOString();

      const booked = await getBookedSlotsInRange(rangeStartISO, rangeEndISO);

      const slots = generateSlotsForRange({
        startDateLocal: startLocal,
        days,
        weekly: avail.weekly,
        exceptions: avail.exceptions,
        slotDurationMin,
      });

      // Mark booked slots so they can be shown as disabled in the grid.
      const bookedStartSet = new Set((booked ?? []).map((b) => b.start));
      let allSlots = slots.map((s) => ({
        ...s,
        booked: bookedStartSet.has(s.startISO),
      }));

      // Hide past slots for today
      const now = new Date();
      const todayIsoDate = toISODateLocal(now);
      allSlots = allSlots.filter((s) => {
        if (s.isoDate !== todayIsoDate) return true;
        return new Date(s.startISO) > now;
      });

      for (let i = 0; i < days; i++) {
        const d = new Date(startLocal);
        d.setDate(d.getDate() + i);
        const isoDate = toISODateLocal(d);
        dateOrder.push(isoDate);
        slotsByDate.set(isoDate, []);
      }

      for (const s of allSlots) {
        if (!slotsByDate.has(s.isoDate)) slotsByDate.set(s.isoDate, []);
        slotsByDate.get(s.isoDate).push(s);
      }

      buildAccordion();
      setStatus("Updated just now.");
      selectedSlot = null;
      renderBookingPanel();
    } catch (e) {
      setStatus("Failed to load availability.");
      if (slotsAccordion) {
        slotsAccordion.innerHTML = `<div class="empty">Unable to load slots.</div>`;
      }
    }
  }

  async function loadCustomDate() {
    const out = document.getElementById("customSlotsOut");
    const input = document.getElementById("customDateInput");
    if (!out || !input) return;

    const value = input.value;
    if (!value) {
      out.innerHTML = `<div class="empty">Choose a date to view slots.</div>`;
      return;
    }

    try {
      out.textContent = "Loading...";
      const { config, avail } = await ensureConfigAvail();
      const slotDurationMin = config.slotDurationMin ?? 15;

      const dayStart = new Date(value + "T00:00:00");
      const dayEnd = new Date(dayStart);
      dayEnd.setDate(dayEnd.getDate() + 1);

      const booked = await getBookedSlotsInRange(
        dayStart.toISOString(),
        dayEnd.toISOString()
      );
      const bookedStartSet = new Set((booked ?? []).map((b) => b.start));

      let slots = generateSlotsForDate({
        isoDate: value,
        weekly: avail.weekly,
        exceptions: avail.exceptions,
        slotDurationMin,
      }).map((s) => ({
        ...s,
        booked: bookedStartSet.has(s.startISO),
      }));

      const now = new Date();
      const todayIsoDate = toISODateLocal(now);
      if (value === todayIsoDate) {
        slots = slots.filter((s) => new Date(s.startISO) > now);
      }

      out.innerHTML = renderSlotsList(slots);
    } catch (e) {
      out.innerHTML = `<div class="empty">Failed to load slots.</div>`;
    }
  }

  function renderBookingPanel(message = null) {
    if (!bookingPanel) return;

    if (!selectedSlot && !message) {
      bookingPanel.innerHTML = "";
      return;
    }

    if (!selectedSlot && message && message.type === "success") {
      bookingPanel.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-dialog modal-center modal-success">
            <button id="closeBookingBtn" class="modal-close" type="button" aria-label="Close">x</button>
            <div class="modal-check">&#10003;</div>
            <h3>Book appointment</h3>
            <div class="status">
              <div>Booking confirmed for</div>
              <div><b>'${message.name}'</b></div>
              <div>${message.date}</div>
              <div>${message.time}</div>
            </div>
          </div>
        </div>
      `;

      const closeBtn = document.getElementById("closeBookingBtn");
      closeBtn?.addEventListener("click", () => {
        bookingPanel.innerHTML = "";
      });

      setTimeout(() => {
        bookingPanel.innerHTML = "";
      }, 3000);
      return;
    }

    const start = new Date(selectedSlot.startISO);
    const when = `${start.toLocaleDateString()} ${start.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    })}`;

    const prefillName = modifyAppt?.patientName ?? "";
    const prefillPhone = modifyAppt?.patientPhone ?? "";

    bookingPanel.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-dialog modal-center">
          <button id="closeBookingBtn" class="modal-close" type="button" aria-label="Close">x</button>
          <h3>Book appointment</h3>
          <p class="subtle">Selected: <b>${when}</b></p>

          <div class="row" style="margin-top:12px;">
            <input id="pName" placeholder="Patient name" value="${escapeAttr(prefillName)}" />
            <input id="pPhone" placeholder="Phone number" value="${escapeAttr(prefillPhone)}" />
          </div>

          <div class="row" style="margin-top:12px;">
            <button id="confirmBookingBtn">Book appointment</button>
          </div>

          <div id="bookOut" class="status" style="margin-top:12px;"></div>
        </div>
      </div>
    `;

    document.getElementById("closeBookingBtn")?.addEventListener("click", () => {
      selectedSlot = null;
      modifyAppt = null;
      renderBookingPanel();
    });

    document.getElementById("confirmBookingBtn")?.addEventListener("click", async () => {
      const out = document.getElementById("bookOut");
      if (out) out.textContent = "Booking...";

      try {
        const patientName = document.getElementById("pName")?.value ?? "";
        const patientPhone = document.getElementById("pPhone")?.value ?? "";
        const phoneDigits = patientPhone.replace(/\D/g, "");

        if (phoneDigits.length !== 10) {
          if (out) out.textContent = "Please enter a 10 digit phone number.";
          return;
        }

        await bookSlotTransactional({
          startISO: selectedSlot.startISO,
          endISO: selectedSlot.endISO,
          patientName,
          patientPhone: phoneDigits,
        });

        if (modifyAppt?.slotId) {
          try {
            await cancelAndReopen({ slotId: modifyAppt.slotId });
          } catch {}
        }

        const confirmedStart = new Date(selectedSlot.startISO);
        const confirmedDate = confirmedStart.toLocaleDateString();
        const confirmedTime = confirmedStart.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });
        const confirmedName = patientName.trim() || "Patient";

        selectedSlot = null;
        modifyAppt = null;
        await loadSlots();
        renderBookingPanel({
          type: "success",
          name: confirmedName,
          date: confirmedDate,
          time: confirmedTime,
        });
      } catch (e) {
        if (out) out.textContent = "Booking failed: " + (e?.message ?? String(e));
      }
    });
  }

  slotsAccordion?.addEventListener("click", (e) => {
    const slotBtn = e.target?.closest?.(".slotBtn");
    if (slotBtn) {
      if (slotBtn.disabled) return;
      selectedSlot = {
        startISO: slotBtn.getAttribute("data-start"),
        endISO: slotBtn.getAttribute("data-end"),
      };
      renderBookingPanel();
      return;
    }

    const header = e.target?.closest?.(".accordion-header");
    if (!header) return;
    const item = header.closest(".accordion-item");
    if (!item) return;

    const isExpanded = item.classList.contains("expanded");
    if (isExpanded) {
      item.classList.remove("expanded");
      return;
    }

    item.classList.add("expanded");
    const body = item.querySelector(".accordion-body");
    const dateKey = item.getAttribute("data-date");
    if (body && dateKey && body.dataset.loaded !== "true") {
      renderDateBody(dateKey, body);
    }
  });

  refreshBtn?.addEventListener("click", loadSlots);
  await loadSlots();
}



function wireAdmin() {
  const loginEmailBtn = document.getElementById("loginEmailBtn");
  const signupEmailBtn = document.getElementById("signupEmailBtn");
  const logoutBtn = document.getElementById("logoutBtn");
  const authOut = document.getElementById("authOut");
  const loadAvailBtn = document.getElementById("loadAvailBtn");
  const saveAvailBtn = document.getElementById("saveAvailBtn");
  const availJson = document.getElementById("availJson");
  const adminOut = document.getElementById("adminOut");
  const apptsOut = document.getElementById("apptsOut");
  const apptsStatus = document.getElementById("apptsStatus");
  const dashRange = document.getElementById("dashRange");
  const loadDashBtn = document.getElementById("loadDashBtn");
  const dashOut = document.getElementById("dashOut");
  const dashChart = document.getElementById("dashChart");
  const tabButtons = Array.from(document.querySelectorAll(".tabBtn"));
  const tabPanels = Array.from(document.querySelectorAll(".tab-panel"));

  function setActiveTab(name) {
    for (const btn of tabButtons) {
      btn.classList.toggle("active", btn.getAttribute("data-tab") === name);
    }
    for (const panel of tabPanels) {
      panel.classList.toggle("active", panel.id === `tab-${name}`);
    }
  }

  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const name = btn.getAttribute("data-tab");
      if (name) setActiveTab(name);
      if (name === "today") loadAppointments();
    });
  });

  setActiveTab("today");
  loadAppointments();

  function getDashboardRange(rangeKey) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let start = new Date(today);
    let end = new Date(today);

    if (rangeKey === "week") {
      const offset = (today.getDay() + 6) % 7; // Monday=0
      start.setDate(today.getDate() - offset);
      end = new Date(start);
      end.setDate(start.getDate() + 6);
    } else if (rangeKey === "month") {
      start = new Date(today.getFullYear(), today.getMonth(), 1);
      end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    } else if (rangeKey === "year") {
      start = new Date(today.getFullYear(), 0, 1);
      end = new Date(today.getFullYear(), 11, 31);
    }

    end.setHours(23, 59, 59, 999);
    return { start, end };
  }

  function renderWeekChart(appts, start, end) {
    const maxBarHeight = 120;
    const counts = [];
    const labels = [];

    const cur = new Date(start);
    while (cur <= end) {
      const label = cur.toLocaleDateString([], { weekday: "short" });
      labels.push(label);
      counts.push(0);
      cur.setDate(cur.getDate() + 1);
    }

    for (const a of appts) {
      const d = new Date(a.start);
      const dayIndex = Math.floor((d - start) / (24 * 60 * 60 * 1000));
      if (dayIndex >= 0 && dayIndex < counts.length) counts[dayIndex] += 1;
    }

    const maxCount = Math.max(1, ...counts);
      let html = `<div class="dash-chart">`;
    for (let i = 0; i < counts.length; i++) {
      const height = Math.round((counts[i] / maxCount) * maxBarHeight);
      html += `
        <div class="dash-bar-col">
          <div class="dash-bar-tip">${counts[i]} ${counts[i] === 1 ? "appointment" : "appointments"}</div>
          <div class="dash-bar" style="height:${height}px"></div>
          <div class="dash-bar-label">${labels[i]}</div>
          <div class="dash-bar-count">${counts[i]}</div>
        </div>
      `;
    }
    html += `</div>`;
    return html;
  }

  async function loadDashboard() {
    if (!dashOut) return;
    dashOut.textContent = "Loading...";
    if (dashChart) dashChart.innerHTML = "";

    try {
      const rangeKey = dashRange?.value ?? "week";
      const { start, end } = getDashboardRange(rangeKey);
      const appts = await getAppointmentsInRange(start.toISOString(), end.toISOString());

      const total = appts.length;
      const completed = appts.filter(a => (a.status ?? "booked") === "completed").length;
      const cancelled = appts.filter(a => (a.status ?? "booked") === "cancelled").length;

      const completedPct = total ? ((completed / total) * 100).toFixed(1) : "0.0";
      const cancelledPct = total ? ((cancelled / total) * 100).toFixed(1) : "0.0";

      dashOut.innerHTML = `
        <div class="dash-cards">
          <div class="card dash-card">
            <div class="dash-number">${total}</div>
            <div class="dash-percent">&nbsp;</div>
            <div class="dash-label">Booked</div>
          </div>
          <div class="card dash-card">
            <div class="dash-number">${completed}</div>
            <div class="dash-percent">${completedPct}%</div>
            <div class="dash-label">Completed</div>
          </div>
          <div class="card dash-card">
            <div class="dash-number">${cancelled}</div>
            <div class="dash-percent">${cancelledPct}%</div>
            <div class="dash-label">Cancelled</div>
          </div>
        </div>
        <div class="dash-divider"></div>
      `;

      if (rangeKey === "week" && dashChart) {
        dashChart.innerHTML = `
          <div class="dash-chart-title">Appointments</div>
          ${renderWeekChart(appts, start, end)}
        `;
      }
    } catch (e) {
      dashOut.innerHTML = `<pre style="white-space:pre-wrap;">Failed:\n${e?.message ?? String(e)}</pre>`;
    }
  }

  loadDashBtn?.addEventListener("click", loadDashboard);
  dashRange?.addEventListener("change", loadDashboard);


  loginEmailBtn?.addEventListener("click", async () => {
    const email = document.getElementById("email")?.value?.trim();
    const password = document.getElementById("password")?.value;
    authOut.textContent = "Logging in...";
    try {
      await loginEmail(email, password);
      authOut.textContent = "Logged in.";
    } catch (e) {
      authOut.textContent = "Login failed:\n" + (e?.message ?? String(e));
    }
  });

  signupEmailBtn?.addEventListener("click", async () => {
    const email = document.getElementById("email")?.value?.trim();
    const password = document.getElementById("password")?.value;
    authOut.textContent = "Signing up...";
    try {
      await signupEmail(email, password);
      authOut.textContent = "Signed up & logged in.";
    } catch (e) {
      authOut.textContent = "Signup failed:\n" + (e?.message ?? String(e));
    }
  });

  logoutBtn?.addEventListener("click", async () => {
    try {
      await logout();
      location.hash = "#/doctor";
      render();
    } catch {}
  });

  loadAvailBtn?.addEventListener("click", async () => {
    adminOut.textContent = "Loading availability...";
    try {
      const data = await loadAvailability();
      availJson.value = JSON.stringify(
        {
          weekly: data.weekly,
          exceptions: data.exceptions ?? {},
        },
        null,
        2
      );
      adminOut.textContent = "Loaded.";
    } catch (e) {
      adminOut.textContent =
        "Load failed:\n" + (e?.message ?? String(e));
    }
  });

  saveAvailBtn?.addEventListener("click", async () => {
    adminOut.textContent = "Saving availability...";
    try {
      const parsed = JSON.parse(availJson.value);
      if (!parsed.weekly)
        throw new Error(
          "JSON must include { weekly: { mon..sun: [...] } }"
        );

      await saveAvailability(
        parsed.weekly,
        parsed.exceptions ?? {}
      );
      adminOut.textContent = "Saved.";
    } catch (e) {
      adminOut.textContent =
        "Save failed:\n" + (e?.message ?? String(e));
    }
  });

  async function loadAppointments() {
    if (!apptsOut) return;
    if (apptsStatus) apptsStatus.textContent = "Loading appointments...";
    apptsOut.innerHTML = "";

    try {
      const start = new Date();
      start.setHours(0,0,0,0);
      const startISO = start.toISOString();

      const end = new Date(start);
      end.setDate(end.getDate() + 1);
      const endISO = end.toISOString();

      let appts = await getAppointmentsInRange(startISO, endISO);
      appts = appts.filter(a => (a.status ?? "booked") !== "cancelled");

      if (!appts.length) {
        if (apptsStatus) apptsStatus.textContent = "";
        apptsOut.innerHTML = "<small>No appointments.</small>";
        return;
      }

      // Sort by start time
      appts.sort((a,b) => new Date(a.start) - new Date(b.start));

      const now = new Date();
      const completed = appts.filter(a => (a.status ?? "booked") === "completed");
      const todayKey = now.toLocaleDateString([], { dateStyle: "short" });
      const past = appts.filter(a => {
        const start = new Date(a.start);
        const apptDay = start.toLocaleDateString([], { dateStyle: "short" });
        if (start < now) return true;
        return (a.status ?? "booked") === "completed" && apptDay === todayKey;
      });
      const future = appts.filter(a => new Date(a.start) >= now);
      const futureOpen = future.filter(a => (a.status ?? "booked") !== "completed");

      const currentIndex = futureOpen.findIndex(a => {
        const s = new Date(a.start);
        const e = a.end ? new Date(a.end) : null;
        return s <= now && (!e || e > now);
      });

      let upcoming = [];
      let currentId = null;
      if (currentIndex !== -1) {
        upcoming = futureOpen.slice(currentIndex, currentIndex + 5);
        currentId = futureOpen[currentIndex].id;
      } else {
        const nextIndex = futureOpen.findIndex(a => new Date(a.start) > now);
        if (nextIndex !== -1) {
          upcoming = futureOpen.slice(nextIndex, nextIndex + 5);
        }
      }

      const upcomingIds = new Set(upcoming.map(a => a.id));
      const restOfDay = future.filter(a => {
        if (upcomingIds.has(a.id)) return false;
        if ((a.status ?? "booked") === "completed") return false;
        const apptDay = new Date(a.start).toLocaleDateString([], { dateStyle: "short" });
        return apptDay === todayKey;
      });

      function renderApptCards(list) {
        if (!list.length) return `<div class="empty">No appointments.</div>`;
        return list.map(a => {
          const when = new Date(a.start).toLocaleTimeString([], { timeStyle: "short" });
          const status = a.status ?? "booked";
          const isCompleted = status === "completed";
          const cardClass = isCompleted ? "card appt-completed" : "card";
          const disabledAttr = isCompleted ? "disabled" : "";
          const currentTag = a.id === currentId ? `<span class="current-tag">Current</span>` : "";
          return `
            <div class="${cardClass}" style="margin-top:10px;">
              <div><b>${when}</b> ${currentTag}</div>
              <div>${a.patientName ?? "(no name)"} - ${a.patientPhone ?? ""}</div>
              <div><small>Status: <b>${status}</b></small></div>

              <div class="row appt-actions" style="margin-top:10px;">

                <button class="apptActionBtn appt-complete"
                        data-apptid="${a.id}"
                        data-slotid="${a.slotId ?? a.id}"
                        data-action="completed" ${disabledAttr}>Complete</button>

                <button class="apptActionBtn appt-cancel"
                        data-apptid="${a.id}"
                        data-slotid="${a.slotId ?? a.id}"
                        data-action="cancelled" ${disabledAttr}>Cancel / No-show</button>

              </div>
            </div>
          `;
        }).join("");
      }

      let html = `
        <div class="accordion">
          <div class="accordion-item expanded" data-appt-section="upcoming">
            <button class="accordion-header" type="button">
              <span class="accordion-title">Upcoming</span>
              <span class="accordion-meta">${upcoming.length} appointments</span>
            </button>
            <div class="accordion-body">
              ${renderApptCards(upcoming)}
            </div>
          </div>

          <div class="accordion-item" data-appt-section="past">
            <button class="accordion-header" type="button">
              <span class="accordion-title">Past</span>
              <span class="accordion-meta">${past.length} appointments</span>
            </button>
            <div class="accordion-body">
              ${renderApptCards(past)}
            </div>
          </div>

          <div class="accordion-item" data-appt-section="rest">
            <button class="accordion-header" type="button">
              <span class="accordion-title">Rest of Day</span>
              <span class="accordion-meta">${restOfDay.length} appointments</span>
            </button>
            <div class="accordion-body">
              ${renderApptCards(restOfDay)}
            </div>
          </div>
        </div>
      `;

      if (apptsStatus) apptsStatus.textContent = "";
      apptsOut.innerHTML = html;
    } catch (e) {
      if (apptsStatus) apptsStatus.textContent = "";
      apptsOut.innerHTML = `<pre style="white-space:pre-wrap;">Failed:
${e?.message ?? String(e)}</pre>`;
    }
  }


  apptsOut?.addEventListener("click", async (e) => {
    const header = e.target?.closest?.(".accordion-header");
    if (header) {
      const item = header.closest(".accordion-item");
      if (item) item.classList.toggle("expanded");
      return;
    }

    const btn = e.target?.closest?.(".apptActionBtn");
    if (!btn) return;

    const slotId = btn.getAttribute("data-slotid");
    const action = btn.getAttribute("data-action");

    try {
      btn.disabled = true;
      const oldText = btn.textContent;
      btn.textContent = "Updating...";

      if (action === "cancelled") {
        await cancelAndReopen({ slotId });
      } else {
        await setAppointmentStatus({ slotId, status: action });
      }

      // Reload list so the status updates on screen
      loadAppointments();

      btn.textContent = oldText;
    } catch (err) {
      alert(err?.message ?? String(err));
    } finally {
      btn.disabled = false;
    }
  });


}



// Re-render on route change and auth change
window.addEventListener("hashchange", render);
watchAuth(() => {
  authReady = true;
  render();
});

render();
