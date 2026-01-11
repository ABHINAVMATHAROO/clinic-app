import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.4/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.4/firebase-firestore.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.4/firebase-auth.js";

// TODO: paste your Firebase web config here
const firebaseConfig = {
  apiKey: "AIzaSyDPSk4G1yOeJzeK-v6lsOnxDp35IKm_ZQ0",
  authDomain: "clinic-booking-mvp.firebaseapp.com",
  projectId: "clinic-booking-mvp",
  storageBucket: "clinic-booking-mvp.firebasestorage.app",
  messagingSenderId: "503370583680",
  appId: "1:503370583680:web:7f903cc4dacb8f11aae065",
  measurementId: "G-MBLS9CY69C"
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
