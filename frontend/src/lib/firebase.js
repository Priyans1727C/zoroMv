import { initializeApp } from "firebase/app";

// These values identify the project; they are not secrets. Access is controlled by the
// authorized domains and sign-in methods in the Firebase console.
export const firebaseApp = initializeApp({
  apiKey: "AIzaSyD1By59fsuFb35nfY0VYNW9S9tRzwp3noc",
  authDomain: "zoromv.firebaseapp.com",
  projectId: "zoromv",
  storageBucket: "zoromv.firebasestorage.app",
  messagingSenderId: "823266778935",
  appId: "1:823266778935:web:f9238aea1bca30336984b2",
  measurementId: "G-T8093QKZ60",
});
