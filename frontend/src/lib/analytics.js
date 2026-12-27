import { getAnalytics, isSupported } from "firebase/analytics";

import { firebaseApp } from "./firebase";

export async function startAnalytics() {
  if (await isSupported()) getAnalytics(firebaseApp);
}
