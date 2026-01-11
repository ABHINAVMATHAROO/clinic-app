import { db } from "./firebase-init.js";
import {
  doc,
  setDoc,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.4/firebase-firestore.js";

/**
 * Bootstraps required docs for Module 2:
 * - config/public
 * - availability/doctor
 *
 * Safe reminder: this is fine because Firebase config is public; security comes from rules.
 */
export async function bootstrapModule2Schema() {
  // 1) config/public
  await setDoc(
    doc(db, "config", "public"),
    {
      clinicName: "My Clinic",
      timezone: "Asia/Kolkata",
      slotDurationMin: 15,
      bookingWindowDays: 14,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  // 2) availability/doctor
  await setDoc(
    doc(db, "availability", "doctor"),
    {
      weekly: {
        mon: [
          { start: "10:00", end: "13:00" },
          { start: "17:00", end: "20:00" },
        ],
        tue: [{ start: "10:00", end: "13:00" }],
        wed: [{ start: "10:00", end: "13:00" }],
        thu: [{ start: "10:00", end: "13:00" }],
        fri: [{ start: "10:00", end: "13:00" }],
        sat: [],
        sun: [],
      },
      exceptions: {},
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  return { ok: true };
}
