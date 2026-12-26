import api, { endSession, hasSessionHint, startSession } from "../../../api/client";

/*
 * Firebase holds the passwords, does Google sign-in and sends the emails. The backend accepts
 * its ID tokens once the email address is confirmed, and creates the account on first use.
 */
let firebasePromise = null;

/** The Firebase code, loaded on first use so guests don't download it on every page. */
function loadFirebase() {
  firebasePromise ??= import("./firebaseAuth").then(
    (firebase) => {
      firebase.onSignedOut(() => endSession()); // also when another tab signs out
      return firebase;
    },
    (error) => {
      firebasePromise = null; // offline: try again next time
      throw error;
    },
  );
  return firebasePromise;
}

/** Start using the site as this Firebase user. Their email must be confirmed. */
async function openSession(firebaseUser, { freshToken = false } = {}) {
  const token = await firebaseUser.getIdToken(freshToken);
  const { data: user } = await api.post("/auth/session", null, {
    headers: { Authorization: `Bearer ${token}` },
  });
  startSession(user, (refresh) => firebaseUser.getIdToken(refresh));
  return user;
}

/** Create the account and email a confirmation link. They're signed in once they open it. */
export async function register({ email, password }) {
  const firebase = await loadFirebase();
  const firebaseUser = await firebase.createUser(email, password);
  try {
    await firebase.sendVerification(firebaseUser);
    return { emailSent: true };
  } catch {
    return { emailSent: false }; // the next page can send it again
  }
}

/** Resolves to { user }, or { needsConfirmation: true } while the email address isn't confirmed. */
export async function login({ email, password }) {
  const firebase = await loadFirebase();
  const firebaseUser = await firebase.signIn(email, password);
  if (!firebaseUser.emailVerified) return { needsConfirmation: true };
  return { needsConfirmation: false, user: await openSession(firebaseUser) };
}

/** Get Google sign-in ready ahead of the click: browsers block popups that open late. */
export async function prepareGoogle() {
  const firebase = await loadFirebase();
  return firebase.pickGoogleAccount;
}

export const loginWithGoogle = (firebaseUser) => openSession(firebaseUser);

export async function logout() {
  endSession();
  const firebase = await loadFirebase();
  await firebase.signOut();
}

/** On page load: restore the session Firebase keeps in this browser, or settle as a guest. */
export async function restoreSession() {
  if (!hasSessionHint()) return endSession();
  try {
    const firebase = await loadFirebase();
    const firebaseUser = await firebase.currentUser();
    if (!firebaseUser?.emailVerified) return endSession();
    await openSession(firebaseUser);
  } catch (error) {
    // Refused: signed out. Offline or server down: browse as a guest for now, but keep
    // the hint so the next page load tries again.
    const isRefused = [401, 403].includes(error.response?.status);
    endSession({ keepHint: !isRefused });
  }
}

/**
 * Where this browser stands with email confirmation: "guest", "waiting" for the link to be
 * opened, or "confirmed". Signs them in as soon as it is confirmed.
 */
export async function checkConfirmation() {
  const firebase = await loadFirebase();
  const firebaseUser = await firebase.currentUser({ reload: true });
  if (!firebaseUser) return { status: "guest" };
  if (!firebaseUser.emailVerified) return { status: "waiting", email: firebaseUser.email };
  const user = await openSession(firebaseUser, { freshToken: true }); // older tokens still say "unconfirmed"
  return { status: "confirmed", user };
}

/** Confirm an email address with the code from the emailed link. */
export async function confirmEmail(code) {
  const firebase = await loadFirebase();
  await firebase.confirmEmail(code);
  return true;
}

/** Email the waiting visitor a new confirmation link. */
export async function resendConfirmation() {
  const firebase = await loadFirebase();
  await firebase.sendVerification(await firebase.currentUser());
}

/** Email a link to set a new password. The answer is the same whether or not the account exists. */
export async function requestPasswordReset(email) {
  const firebase = await loadFirebase();
  await firebase.sendPasswordReset(email);
}

/** Set a new password with the code from the emailed link, and end every session. */
export async function resetPassword({ code, newPassword }) {
  const firebase = await loadFirebase();
  const firebaseUser = await firebase.resetPassword(code, newPassword);
  try {
    await openSession(firebaseUser, { freshToken: true });
    await logoutEverywhere();
    return { signedOutEverywhere: true };
  } catch {
    await logout().catch(() => {});
    return { signedOutEverywhere: false }; // the new password is set either way
  }
}

/** Whether there is a password to change. People who only use Google have none. */
export async function hasPassword() {
  const firebase = await loadFirebase();
  return firebase.usesPassword(await firebase.currentUser());
}

/** Change the password. Every other device is signed out; this one signs in again. */
export async function changePassword({ email, currentPassword, newPassword }) {
  const firebase = await loadFirebase();
  const firebaseUser = await firebase.signIn(email, currentPassword);
  await firebase.setPassword(firebaseUser, newPassword);
  await api.post("/auth/logout-all");
  await openSession(await firebase.signIn(email, newPassword));
}

/** Sign out of every device, this one included. */
export async function logoutEverywhere() {
  try {
    await api.post("/auth/logout-all");
  } finally {
    await logout();
  }
}
