    import { db } from "./firebase-init.js";
import {
  collection,
  doc,
  runTransaction,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.4/firebase-firestore.js";

// Firestore doc IDs can contain ":" and ".", but we’ll sanitize anyway.
function makeSlotId(startISO) {
  return startISO.replace(/[^A-Za-z0-9_-]/g, "_");
}

/**
 * Books a slot using a Firestore transaction to prevent double booking.
 * Creates:
 *  - slot_locks/{slotId}
 *  - appointments/{appointmentId}
 */
export async function bookSlotTransactional({ startISO, endISO, patientName, patientPhone }) {
  if (!startISO || !endISO) throw new Error("Missing slot time.");
  if (!patientName?.trim()) throw new Error("Patient name is required.");
  if (!patientPhone?.trim()) throw new Error("Patient phone is required.");

  const slotId = makeSlotId(startISO);

  const lockRef = doc(db, "slot_locks", slotId);
  const apptRef = doc(collection(db, "appointments")); // generate ID client-side

  const result = await runTransaction(db, async (tx) => {
    const lockSnap = await tx.get(lockRef);

    if (lockSnap.exists()) {
      throw new Error("This slot was just booked by someone else. Please pick another time.");
    }

    // 1) Create lock
    tx.set(lockRef, {
      slotId,
      start: startISO,
      end: endISO,
      status: "booked",
      appointmentId: apptRef.id,
      createdAt: serverTimestamp(),
    });

    // 2) Create appointment
    tx.set(apptRef, {
      slotId,
      start: startISO,
      end: endISO,
      status: "booked",
      patientName: patientName.trim(),
      patientPhone: patientPhone.trim(),
      createdAt: serverTimestamp(),
    });

    return { appointmentId: apptRef.id, slotId };
  });

  return result;
}
