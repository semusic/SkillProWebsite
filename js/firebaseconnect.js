// js/firebaseconnect.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.3.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.3.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/12.3.0/firebase-storage.js";



// Your Firebase config
const firebaseConfig = {
    apiKey: "AIzaSyBTtrJoOpDOYSj5BpvXjVsJ6zcthueHiEY",
    authDomain: "skillpro-institute-7d16f.firebaseapp.com",
    projectId: "skillpro-institute-7d16f",
    storageBucket: "skillpro-institute-7d16f.appspot.com",
    messagingSenderId: "23215446629",
    appId: "1:23215446629:web:7d894e31a7df4b1f5c848c"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

console.log("Firebase Auth & Firestore Initialized");
