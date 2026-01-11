import { db } from "./firebase-init.js";
import {
  doc,
  getDoc,
  collection,
  query,
  where,
  getDocs,
} from "https://www.gstatic.com/firebasejs/10.12.4/firebase-firestore.js";

export async function getPublicConfig() {
  const ref = doc(db, "config", "public");
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error("Missing Firestore doc: config/public");
  return snap.data();
}

export async function getDoctorAvailability() {
  const ref = doc(db, "availability", "doctor");
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error("Missing Firestore doc: availability/doctor");
  return snap.data();
}

export async function getAppointmentsInRange(startISO, endISO) {
  // For now, we read by start time window.
  // Later we’ll improve security rules + indexes.
  const col = collection(db, "appointments");
  const q = query(
    col,
    where("start", ">=", startISO),
    where("start", "<", endISO)
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function getSlotLocksInRange(startISO, endISO) {
  const col = collection(db, "slot_locks");
  const q = query(
    col,
    where("start", ">=", startISO),
    where("start", "<", endISO)
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

