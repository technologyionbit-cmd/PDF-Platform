// Firebase (Google sign-in) is optional and configured through VITE_FIREBASE_* variables.
// Firebase web config values are public identifiers, not secrets.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const googleSignInEnabled = Boolean(firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId);

let authPromise = null;

/** Lazily initialise Firebase Auth only when Google sign-in is actually used. */
export function getFirebaseAuth() {
  if (!googleSignInEnabled) {
    return Promise.reject(new Error("Google sign-in is not configured."));
  }
  if (!authPromise) {
    authPromise = Promise.all([import("firebase/app"), import("firebase/auth")]).then(([appMod, authMod]) => {
      const app = appMod.initializeApp(firebaseConfig);
      return { auth: authMod.getAuth(app), authMod };
    });
  }
  return authPromise;
}
