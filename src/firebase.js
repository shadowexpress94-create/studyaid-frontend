import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: "AIzaSyAzAW196yAyOOUGsyqGfrUntXOr1w4bth4",
  authDomain: "studyaid-b7a8a.firebaseapp.com",
  projectId: "studyaid-b7a8a",
  storageBucket: "studyaid-b7a8a.firebasestorage.app",
  messagingSenderId: "241801011558",
  appId: "1:241801011558:web:98964cd2e319690b17e8a7"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const db = getFirestore(app);