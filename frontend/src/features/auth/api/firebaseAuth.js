/** Everything that talks to Firebase Auth. Only authService uses it, and loads it on demand. */
import {
  GoogleAuthProvider,
  applyActionCode,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updatePassword,
  verifyPasswordResetCode,
} from "firebase/auth";

import { firebaseApp } from "../../../lib/firebase";

const auth = getAuth(firebaseApp);
auth.useDeviceLanguage(); // popup and emails in the visitor's language

const google = new GoogleAuthProvider();
google.setCustomParameters({ prompt: "select_account" });

export const onSignedOut = (listener) => onAuthStateChanged(auth, (user) => user || listener());

/** The user this browser remembers, or null. `reload` asks Firebase for their latest state. */
export async function currentUser({ reload = false } = {}) {
  await auth.authStateReady();
  if (reload) await auth.currentUser?.reload();
  return auth.currentUser;
}

/** Open Google's account chooser. Call it straight from a click, or browsers block the popup. */
export async function pickGoogleAccount() {
  const { user } = await signInWithPopup(auth, google);
  return user;
}

export async function createUser(email, password) {
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  return user;
}

export async function signIn(email, password) {
  const { user } = await signInWithEmailAndPassword(auth, email, password);
  return user;
}

/** Send an email whose link comes back to `path`, also from domains not yet authorized in the console. */
async function sendWithReturn(send, path) {
  try {
    await send({ url: `${window.location.origin}${path}` });
  } catch (error) {
    if (error.code !== "auth/unauthorized-continue-uri") throw error;
    await send();
  }
}

export const sendVerification = (user) =>
  sendWithReturn((settings) => sendEmailVerification(user, settings), "/verify-email");

export async function sendPasswordReset(email) {
  try {
    await sendWithReturn((settings) => sendPasswordResetEmail(auth, email, settings), "/login");
  } catch (error) {
    if (error.code !== "auth/user-not-found") throw error; // don't reveal who has an account
  }
}

/** Set a new password with the emailed code. Returns the signed-in user. */
export async function resetPassword(code, newPassword) {
  const email = await verifyPasswordResetCode(auth, code);
  await confirmPasswordReset(auth, code, newPassword);
  return signIn(email, newPassword);
}

export const usesPassword = (user) =>
  Boolean(user?.providerData.some((provider) => provider.providerId === "password"));
export const confirmEmail = (code) => applyActionCode(auth, code);
export const setPassword = (user, password) => updatePassword(user, password);
export const signOut = () => firebaseSignOut(auth);
