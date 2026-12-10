// The parts of the Firebase SDK the app uses, bundled into ../firebase.js (exposed as window.FB)
// so the app needs no build step. Rebuild with: make firebase
// Need another Firebase function? Import it here, add it to window.FB, and rebuild.
import { initializeApp } from "firebase/app";
import {
  getAuth,
  signInAnonymously,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
  connectAuthEmulator,
} from "firebase/auth";
import {
  getDatabase,
  ref,
  onValue,
  get,
  set,
  update,
  remove,
  serverTimestamp,
  onDisconnect,
  connectDatabaseEmulator,
} from "firebase/database";

window.FB = {
  initializeApp,
  getAuth,
  signInAnonymously,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
  connectAuthEmulator,
  getDatabase,
  ref,
  onValue,
  get,
  set,
  update,
  remove,
  serverTimestamp,
  onDisconnect,
  connectDatabaseEmulator,
};
