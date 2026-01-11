import { db } from "./firebase-init.js";
import {
  doc,
  runTransaction,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.4/firebase-firestore.js";

/**
 * Admin-only: update appointment status.
 * Also keeps booked_slots consistent.
 */
export async function setAppointmentStatus({ slotId, status }) {
  if (!slotId) throw new Error("Missing slotId");
  if (!status) throw new Error("Missing status");

  const apptRef = doc(db, "appointments", slotId);
  const bookedRef = doc(db, "booked_slots", slotId);

  await runTransaction(db, async (tx) => {
    const apptSnap = await tx.get(apptRef);
    if (!apptSnap.exists()) throw new Error("Appointment not found.");

    // Always update appointment status
    tx.update(apptRef, {
      status,
      updatedAt: serverTimestamp(),
    });

    // Keep booked_slots in sync:
    // - completed/no_show/booked => ensure slot remains blocked
    // - cancelled => handled in Module 6 (we will delete booked_slots there)
    if (status === "completed" || status === "no_show" || status === "booked") {
      const appt = apptSnap.data();
      const start = appt.start;
      const end = appt.end;
      // Ensure booked_slots exists (idempotent)
      tx.set(bookedRef, {
        start,
        end,
        status: "booked",
        updatedAt: serverTimestamp(),
      }, { merge: true });
    }
  });
}

/**
 * Admin-only: cancel appointment and reopen the slot.
 * - Marks appointment as cancelled
 * - Deletes booked_slots so patients can see the slot again
 */
export async function cancelAndReopen({ slotId }) {
  if (!slotId) throw new Error("Missing slotId");

  const apptRef = doc(db, "appointments", slotId);
  const bookedRef = doc(db, "booked_slots", slotId);

  await runTransaction(db, async (tx) => {
    const apptSnap = await tx.get(apptRef);
    if (!apptSnap.exists()) throw new Error("Appointment not found.");

    tx.update(apptRef, {
      status: "cancelled",
      updatedAt: serverTimestamp(),
    });

    // Remove the public block so the slot becomes available again
    tx.delete(bookedRef);
  });
}
