import { watchAuth, loginGoogle, loginEmail, signupEmail, logout, requireAuthOrMessage } from "./auth.js";
import { runSmokeTest } from "./smoke-test.js";
import { getPublicConfig, getDoctorAvailability } from "./repo.js";
import { generateSlotsForRange } from "./slots.js";
import { loadAvailability, saveAvailability } from "./admin-availability.js";
import { bookSlotTransactional } from "./booking.js";
import { getBookedSlotsInRange, getAppointmentsInRange} from "./repo.js";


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

        <h3 style="margin-top:16px;">Weekly Availability (JSON)</h3>
        <p><small>Edit and Save. Format: mon..sun → [{start,end}] in HH:MM.</small></p>

        <textarea id="availJson" rows="14" style="width:100%; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;"></textarea>

        <div class="row" style="margin-top:12px;">
          <button id="loadAvailBtn">Load</button>
          <button id="saveAvailBtn">Save</button>
          <button id="logoutBtn">Logout</button>
        </div>

        <h3 style="margin-top:18px;">Booked Appointments (Next 7 days)</h3>
        <div class="row" style="margin-top:12px;">
          <button id="loadApptsBtn">Load appointments</button>
        </div>
        <div id="apptsOut" style="margin-top:12px;"></div>

        <pre id="adminOut" style="margin-top:12px; white-space:pre-wrap;"></pre>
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

        const res = await bookSlotTransactional({
          startISO: selectedSlot.startISO,
          endISO: selectedSlot.endISO,
          patientName,
          patientPhone,
        });

        // refresh slots
        selectedSlot = null;
        await loadSlots();
        renderBookingPanel(`Booked ✅\nAppointment ID: ${res.appointmentId}`);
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

    const appts = await getAppointmentsInRange(startISO, endISO);

    if (!appts.length) {
      apptsOut.innerHTML = "<small>No appointments.</small>";
      return;
    }

    // Sort by start time
    appts.sort((a,b) => new Date(a.start) - new Date(b.start));

    apptsOut.innerHTML = `
      <div>
        ${appts.map(a => {
          const when = new Date(a.start).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
          return `
            <div class="card" style="margin-top:10px;">
              <div><b>${when}</b></div>
              <div>${a.patientName ?? "(no name)"} • ${a.patientPhone ?? ""}</div>
              <div><small>Status: ${a.status ?? "booked"}</small></div>
            </div>
          `;
        }).join("")}
      </div>
    `;
  } catch (e) {
    apptsOut.innerHTML = `<pre style="white-space:pre-wrap;">Failed:\n${e?.message ?? String(e)}</pre>`;
  }
  });


}



// Re-render on route change and auth change
window.addEventListener("hashchange", render);
watchAuth(() => render());

render();
