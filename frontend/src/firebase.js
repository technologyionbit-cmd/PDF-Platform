import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyAxtnn4GkVVeqm6j_oXZJNK3eQxR-hXQkg",
  authDomain: "onlinepdfplatform-6e162.firebaseapp.com",
  projectId: "onlinepdfplatform-6e162",
  storageBucket: "onlinepdfplatform-6e162.firebasestorage.app",
  messagingSenderId: "1086195215578",
  appId: "1:1086195215578:web:2af5309bfeee5d674cc9e3"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);