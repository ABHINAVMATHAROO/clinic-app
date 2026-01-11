import { db } from "./firebase-init.js";
import { doc, getDoc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.4/firebase-firestore.js";

export async function loadAvailability() {
  const ref = doc(db, "availability", "doctor");
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error("Missing availability/doctor");
  return snap.data();
}

export async function saveAvailability(weekly, exceptions) {
  const ref = doc(db, "availability", "doctor");
  await setDoc(ref, {
    weekly,
    exceptions: exceptions ?? {},
    updatedAt: serverTimestamp(),
  }, { merge: true });
}
