import { auth } from "./firebase-init.js";
import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.12.4/firebase-auth.js";

export function watchAuth(callback) {
  return onAuthStateChanged(auth, callback);
}

export function getUser() {
  return auth.currentUser;
}

// Email/Password (simple)
export async function signupEmail(email, password) {
  return createUserWithEmailAndPassword(auth, email, password);
}

export async function loginEmail(email, password) {
  return signInWithEmailAndPassword(auth, email, password);
}

// Optional Google
export async function loginGoogle() {
  const provider = new GoogleAuthProvider();
  return signInWithPopup(auth, provider);
}

export async function logout() {
  return signOut(auth);
}

// Client guard placeholder (NOT real security)
export function requireAuthOrMessage(renderProtected, renderBlocked) {
  const user = getUser();
  if (user) return renderProtected(user);
  return renderBlocked?.() ?? `<div class="card">Not authorized. Please log in.</div>`;
}
