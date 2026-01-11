import { watchAuth, loginGoogle, loginEmail, signupEmail, logout, requireAuthOrMessage } from "./auth.js";
import { runSmokeTest } from "./smoke-test.js";

const appEl = document.getElementById("app");

function patientPage() {
  return `
    <div class="card">
      <h2>Patient Booking</h2>
      <p><small>Step 1 skeleton. Booking UI will come later.</small></p>

      <div class="row" style="margin-top:12px;">
        <button id="smokeBtn">Run Firestore Smoke Test</button>
      </div>

      <pre id="out" style="margin-top:12px; white-space:pre-wrap;"></pre>
    </div>
  `;
}

function adminPage() {
  // Client-side guard placeholder
  return requireAuthOrMessage(
    (user) => `
      <div class="card">
        <h2>Doctor Dashboard</h2>
        <p>Logged in as: <b>${user.email ?? "(no email)"}</b></p>
        <div class="row" style="margin-top:12px;">
          <button id="logoutBtn">Logout</button>
        </div>
        <p style="margin-top:12px;"><small>Utilization widgets will come in later steps.</small></p>
      </div>
    `,
    () => `
      <div class="card">
        <h2>Doctor Dashboard (Protected)</h2>
        <p><small>You must log in to access this page.</small></p>

        <h3 style="margin-top:16px;">Login (Email/Password)</h3>
        <div class="row">
          <input id="email" placeholder="email" />
          <input id="password" placeholder="password" type="password" />
        </div>
        <div class="row" style="margin-top:12px;">
          <button id="loginEmailBtn">Login</button>
          <button id="signupEmailBtn">Sign up</button>
        </div>

        <hr style="margin:16px 0; border:none; border-top:1px solid #eee;" />

        <h3>Login (Google)</h3>
        <button id="loginGoogleBtn">Continue with Google</button>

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

function wirePatient() {
  const btn = document.getElementById("smokeBtn");
  const out = document.getElementById("out");
  btn?.addEventListener("click", async () => {
    out.textContent = "Running smoke test...";
    try {
      const res = await runSmokeTest();
      out.textContent = JSON.stringify(res, null, 2);
    } catch (e) {
      out.textContent = "Smoke test failed:\n" + (e?.message ?? String(e));
    }
  });
}

function wireAdmin() {
  const loginGoogleBtn = document.getElementById("loginGoogleBtn");
  const loginEmailBtn = document.getElementById("loginEmailBtn");
  const signupEmailBtn = document.getElementById("signupEmailBtn");
  const logoutBtn = document.getElementById("logoutBtn");
  const authOut = document.getElementById("authOut");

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
    } catch {}
  });
}

// Re-render on route change and auth change
window.addEventListener("hashchange", render);
watchAuth(() => render());

render();
