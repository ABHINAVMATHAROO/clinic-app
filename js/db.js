import { db } from "./firebase-init.js";
import {
  collection,
  addDoc,
  getDocs,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.4/firebase-firestore.js";

export async function writeSmokeTest() {
  const ref = await addDoc(collection(db, "smoke_test"), {
    createdAt: serverTimestamp(),
    msg: "hello from client",
  });
  return ref.id;
}

export async function readSmokeTest() {
  const snap = await getDocs(collection(db, "smoke_test"));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}
