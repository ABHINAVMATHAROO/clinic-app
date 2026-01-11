import { db } from "./firebase-init.js";
import { doc, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.4/firebase-firestore.js";

function makeSlotId(startISO) {
  return startISO.replace(/[^A-Za-z0-9_-]/g, "_");
}

export async function bookSlotTransactional({ startISO, endISO, patientName, patientPhone }) {
  if (!startISO || !endISO) throw new Error("Missing slot time.");
  if (!patientName?.trim()) throw new Error("Patient name is required.");
  if (!patientPhone?.trim()) throw new Error("Patient phone is required.");

  const slotId = makeSlotId(startISO);

  const bookedRef = doc(db, "booked_slots", slotId);
  const apptRef = doc(db, "appointments", slotId);

  const result = await runTransaction(db, async (tx) => {
    const bookedSnap = await tx.get(bookedRef);
    if (bookedSnap.exists()) {
      throw new Error("This slot was just booked by someone else. Please pick another time.");
    }

    // 1) public slot block (no PII)
    tx.set(bookedRef, {
      start: startISO,
      end: endISO,
      status: "booked",
      createdAt: serverTimestamp(),
    });

    // 2) private appointment detail (PII)
    tx.set(apptRef, {
      slotId,
      start: startISO,
      end: endISO,
      status: "booked",
      patientName: patientName.trim(),
      patientPhone: patientPhone.trim(),
      createdAt: serverTimestamp(),
    });

    return { slotId };
  });

  return result;
}
