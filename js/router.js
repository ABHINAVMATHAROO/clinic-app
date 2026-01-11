import { watchAuth, loginGoogle, loginEmail, signupEmail, logout, requireAuthOrMessage } from "./auth.js";
import { runSmokeTest } from "./smoke-test.js";
import { getPublicConfig, getDoctorAvailability } from "./repo.js";
import { generateSlotsForRange, toISODateLocal } from "./slots.js";
import { loadAvailability, saveAvailability } from "./admin-availability.js";
import { bookSlotTransactional } from "./booking.js";
import { getBookedSlotsInRange, getAppointmentsInRange} from "./repo.js";
import { setAppointmentStatus, cancelAndReopen } from "./appointments-admin.js";

const appEl = document.getElementById("app");

function patientPage() {
  return `
    <div class="card">
      <h2>Patient Booking</h2>
      <p><small>Module 2: view available slots (booking later in Module 3)</small></p>

      <div class="row" style="margin-top:12px;">
        <label>
          Days
          <input id="days" type="number" value="7" min="1" max="30" />
        </label>
        <button id="loadSlotsBtn">Load Available Slots</button>
      </div>

      <div id="slotsOut" style="margin-top:16px;"></div>
      <pre id="debugOut" style="margin-top:12px; white-space:pre-wrap;"></pre>
    </div>
  `;
}


function adminPage() {
  return requireAuthOrMessage(
    (user) => `
      <div class="card">
        <h2>Doctor Dashboard</h2>
        <p>Logged in as: <b>${user.email ?? "(no email)"}</b></p>

        <div class="tabs" style="margin-top:16px;">
          <div class="row">
            <button class="tabBtn" data-tab="today">Upcoming Appointments</button>
            <button class="tabBtn" data-tab="dashboard">Dashboard</button>
            <button class="tabBtn" data-tab="admin">Admin</button>
          </div>

          <div id="tab-today" class="tab-panel" style="margin-top:12px;">
            <div class="row">
              <button id="loadApptsBtn">Load appointments</button>
            </div>
            <div id="apptsOut" style="margin-top:12px;"></div>
          </div>

          <div id="tab-dashboard" class="tab-panel" style="margin-top:12px;">
            <div class="row">
              <label>
                Range
                <select id="dashRange">
                  <option value="week">This week</option>
                  <option value="month">This month</option>
                  <option value="year">This year</option>
                </select>
              </label>
              <button id="loadDashBtn">Load stats</button>
            </div>
            <div id="dashOut" style="margin-top:12px;"></div>
            <div id="dashChart" style="margin-top:12px;"></div>
          </div>

          <div id="tab-admin" class="tab-panel" style="margin-top:12px;">
            <h3>Weekly Availability (JSON)</h3>
            <p><small>Edit and Save. Format: mon..sun ?+' [{start,end}] in HH:MM.</small></p>

            <textarea id="availJson" rows="14" style="width:100%; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;"></textarea>

            <div class="row" style="margin-top:12px;">
              <button id="loadAvailBtn">Load</button>
              <button id="saveAvailBtn">Save</button>
              <button id="logoutBtn">Logout</button>
            </div>

            <pre id="adminOut" style="margin-top:12px; white-space:pre-wrap;"></pre>
          </div>
        </div>
      </div>
    `,
    () => `
      <div class="card">
        <h2>Doctor Login</h2>

        <div class="row" style="margin-top:12px;">
          <button id="loginGoogleBtn">Continue with Google</button>
        </div>

        <hr style="margin:16px 0;" />

        <div class="row">
          <input id="email" placeholder="Email" />
          <input id="password" type="password" placeholder="Password" />
        </div>

        <div class="row" style="margin-top:12px;">
          <button id="loginEmailBtn">Login</button>
          <button id="signupEmailBtn">Sign up</button>
        </div>

        <pre id="authOut" style="margin-top:12px; white-space:pre-wrap;"></pre>
      </div>
    `
  );
}



function render() {
  const hash = location.hash || "#/";
  if (hash === "#/admin") {
    appEl.innerHTML = adminPage();
    wireAdmin();
  } else {
    appEl.innerHTML = patientPage();
    wirePatient();
  }
}

async function wirePatient() {
  const btn = document.getElementById("loadSlotsBtn");
  const slotsOut = document.getElementById("slotsOut");
  const debugOut = document.getElementById("debugOut");

  let lastLoaded = null; // store for refresh
  let selectedSlot = null;

  async function loadSlots() {
    slotsOut.innerHTML = "";
    debugOut.textContent = "Loading config + availability...";

    const days = Number(document.getElementById("days")?.value ?? 7);

    const config = await getPublicConfig();
    const avail = await getDoctorAvailability();
    const slotDurationMin = config.slotDurationMin ?? 15;

    const startLocal = new Date();
    startLocal.setHours(0, 0, 0, 0);

    const rangeStartISO = new Date(startLocal).toISOString();
    const rangeEndLocal = new Date(startLocal);
    rangeEndLocal.setDate(rangeEndLocal.getDate() + days);
    const rangeEndISO = rangeEndLocal.toISOString();

    debugOut.textContent = "Loading booked slots...";
    const booked = await getBookedSlotsInRange(rangeStartISO, rangeEndISO);

    debugOut.textContent = "Generating slots...";
    const slots = generateSlotsForRange({
      startDateLocal: startLocal,
      days,
      weekly: avail.weekly,
      exceptions: avail.exceptions,
      slotDurationMin,
    });

    // Available = all generated slots MINUS booked slots
    let available = slots;
    const bookedStartSet = new Set((booked ?? []).map(b => b.start));
    available = available.filter(s => !bookedStartSet.has(s.startISO));

    // Hide past slots for today
    const now = new Date();
    const todayIsoDate = toISODateLocal(now);
    available = available.filter(s => {
      if (s.isoDate !== todayIsoDate) return true;
      return new Date(s.startISO) > now;
    });

    // Render
    const byDate = new Map();
    for (const s of available) {
      if (!byDate.has(s.isoDate)) byDate.set(s.isoDate, []);
      byDate.get(s.isoDate).push(s);
    }

    let html = "";
    for (const [date, list] of byDate.entries()) {
      html += `<h3 style="margin-top:14px;">${date}</h3><div class="row">`;
      for (const s of list) {
        const start = new Date(s.startISO);
        const label = start.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        html += `<button class="slotBtn" data-start="${s.startISO}" data-end="${s.endISO}">${label}</button>`;
      }
      html += `</div>`;
    }

    html += `
      <div id="bookingPanel" style="margin-top:18px;"></div>
    `;

    slotsOut.innerHTML = html || "<p><small>No slots available.</small></p>";

    debugOut.textContent = JSON.stringify({
      slotDurationMin,
      totalSlotsGenerated: slots.length,
      totalBookedSlots: booked.length,
      totalAvailable: available.length,
    }, null, 2);

    lastLoaded = { rangeStartISO, rangeEndISO };
    selectedSlot = null;
    renderBookingPanel();
  }

  function renderBookingPanel(message = "") {
    const panel = document.getElementById("bookingPanel");
    if (!panel) return;

    if (!selectedSlot) {
      panel.innerHTML = message ? `<pre style="white-space:pre-wrap;">${message}</pre>` : "";
      return;
    }

    const start = new Date(selectedSlot.startISO);
    const when = `${start.toLocaleDateString()} ${start.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;

    panel.innerHTML = `
      <div class="card" style="margin-top:12px;">
        <h3>Confirm booking</h3>
        <p><small>Selected: <b>${when}</b></small></p>

        <div class="row" style="margin-top:12px;">
          <input id="pName" placeholder="Patient name" />
          <input id="pPhone" placeholder="Phone number" />
        </div>

        <div class="row" style="margin-top:12px;">
          <button id="confirmBookingBtn">Book appointment</button>
          <button id="cancelBookingBtn">Cancel</button>
        </div>

        <pre id="bookOut" style="margin-top:12px; white-space:pre-wrap;"></pre>
      </div>
    `;

    document.getElementById("cancelBookingBtn")?.addEventListener("click", () => {
      selectedSlot = null;
      renderBookingPanel();
    });

    document.getElementById("confirmBookingBtn")?.addEventListener("click", async () => {
      const out = document.getElementById("bookOut");
      out.textContent = "Booking...";

      try {
        const patientName = document.getElementById("pName")?.value ?? "";
        const patientPhone = document.getElementById("pPhone")?.value ?? "";
        const phoneDigits = patientPhone.replace(/\D/g, "");

        if (phoneDigits.length !== 10) {
          out.textContent = "Please enter a 10 digit phone number.";
          return;
        }

        const res = await bookSlotTransactional({
          startISO: selectedSlot.startISO,
          endISO: selectedSlot.endISO,
          patientName,
          patientPhone: phoneDigits,
        });

        // refresh slots
        selectedSlot = null;
        await loadSlots();
        renderBookingPanel(`Booked ✅\nAppointment ID: ${res.slotId}`);
      } catch (e) {
        out.textContent = "Booking failed:\n" + (e?.message ?? String(e));
      }
    });
  }

  // Click handler for slot buttons (event delegation)
  slotsOut?.addEventListener("click", (e) => {
    const btnEl = e.target?.closest?.(".slotBtn");
    if (!btnEl) return;

    selectedSlot = {
      startISO: btnEl.getAttribute("data-start"),
      endISO: btnEl.getAttribute("data-end"),
    };
    renderBookingPanel();
  });

  btn?.addEventListener("click", async () => {
    try {
      await loadSlots();
    } catch (e) {
      debugOut.textContent = "Failed:\n" + (e?.message ?? String(e));
    }
  });
}



function wireAdmin() {
  const loginGoogleBtn = document.getElementById("loginGoogleBtn");
  const loginEmailBtn = document.getElementById("loginEmailBtn");
  const signupEmailBtn = document.getElementById("signupEmailBtn");
  const logoutBtn = document.getElementById("logoutBtn");
  const authOut = document.getElementById("authOut");
  const loadAvailBtn = document.getElementById("loadAvailBtn");
  const saveAvailBtn = document.getElementById("saveAvailBtn");
  const availJson = document.getElementById("availJson");
  const adminOut = document.getElementById("adminOut");
  const loadApptsBtn = document.getElementById("loadApptsBtn");
  const apptsOut = document.getElementById("apptsOut");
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
    });
  });

  setActiveTab("today");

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
        <div class="card">
          <div><b>Booked:</b> ${total}</div>
          <div><b>Completed:</b> ${completed} (${completedPct}%)</div>
          <div><b>Cancelled:</b> ${cancelled} (${cancelledPct}%)</div>
        </div>
      `;

      if (rangeKey === "week" && dashChart) {
        dashChart.innerHTML = renderWeekChart(appts, start, end);
      }
    } catch (e) {
      dashOut.innerHTML = `<pre style="white-space:pre-wrap;">Failed:\n${e?.message ?? String(e)}</pre>`;
    }
  }

  loadDashBtn?.addEventListener("click", loadDashboard);
  dashRange?.addEventListener("change", loadDashboard);

  loginGoogleBtn?.addEventListener("click", async () => {
    authOut.textContent = "Signing in with Google...";
    try {
      await loginGoogle();
      authOut.textContent = "Signed in.";
    } catch (e) {
      authOut.textContent = "Login failed:\n" + (e?.message ?? String(e));
    }
  });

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
      location.hash = "#/admin";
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

  loadApptsBtn?.addEventListener("click", async () => {
  apptsOut.innerHTML = "Loading...";
  try {
    const start = new Date();
    start.setHours(0,0,0,0);
    const startISO = start.toISOString();

    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    const endISO = end.toISOString();

    let appts = await getAppointmentsInRange(startISO, endISO);

    appts = appts.filter(a => (a.status ?? "booked") !== "cancelled");

    if (!appts.length) {
      apptsOut.innerHTML = "<small>No appointments.</small>";
      return;
    }

    // Sort by start time
    appts.sort((a,b) => new Date(a.start) - new Date(b.start));
    const groups = new Map();
    for (const a of appts) {
      const dateKey = new Date(a.start).toLocaleDateString([], { dateStyle: "full" });
      if (!groups.has(dateKey)) groups.set(dateKey, []);
      groups.get(dateKey).push(a);
    }

    let html = "";
    for (const [dateKey, list] of groups.entries()) {
      html += `<h3 style="margin-top:14px;">${dateKey}</h3>`;
      html += list.map(a => {
        const when = new Date(a.start).toLocaleTimeString([], { timeStyle: "short" });
        const status = a.status ?? "booked";
        const isCompleted = status === "completed";
        const cardClass = isCompleted ? "card appt-completed" : "card";
        const disabledAttr = isCompleted ? "disabled" : "";
        return `
          <div class="${cardClass}" style="margin-top:10px;">
            <div><b>${when}</b></div>
            <div>${a.patientName ?? "(no name)"} - ${a.patientPhone ?? ""}</div>
            <div><small>Status: <b>${status}</b></small></div>

            <div class="row" style="margin-top:10px;">

              <button class="apptActionBtn"
                      data-apptid="${a.id}"
                      data-slotid="${a.slotId ?? a.id}"
                      data-action="completed" ${disabledAttr}>Complete</button>

              <button class="apptActionBtn"
                      data-apptid="${a.id}"
                      data-slotid="${a.slotId ?? a.id}"
                      data-action="cancelled" ${disabledAttr}>Cancel / No-show</button>

            </div>
          </div>
        `;
      }).join("");
    }

    apptsOut.innerHTML = html;

  } catch (e) {
    apptsOut.innerHTML = `<pre style="white-space:pre-wrap;">Failed:\n${e?.message ?? String(e)}</pre>`;
  }
  });

  apptsOut?.addEventListener("click", async (e) => {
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
      document.getElementById("loadApptsBtn")?.click();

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
watchAuth(() => render());

render();
