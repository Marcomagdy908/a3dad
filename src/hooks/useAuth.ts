import { useEffect, useState } from "react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
} from "firebase/auth";
import type { User } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "../lib/firebase";
import { cacheAdminRoleLocally, getCachedAdminRole } from "../lib/offlineQueue";
import type { GradeId } from "../types";

export type AdminRole = GradeId | "all";

async function fetchAdminRole(uid: string): Promise<AdminRole | null> {
  try {
    const snap = await getDoc(doc(db, "admins", uid));
    if (snap.exists()) {
      const gradeId = snap.data()?.gradeId;
      if (gradeId === "grade1" || gradeId === "grade2" || gradeId === "all") {
        await cacheAdminRoleLocally(uid, gradeId);
        return gradeId;
      }
    }
    return null;
  } catch {
    return getCachedAdminRole(uid);
  }
}

export function useAuth() {
  const [user, setUser] = useState<User | null>(() => auth.currentUser);
  const [adminRole, setAdminRole] = useState<AdminRole | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      if (!active) return;
      setUser(nextUser);
      if (!nextUser) {
        setAdminRole(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      void fetchAdminRole(nextUser.uid).then((role) => {
        if (!active) return;
        setAdminRole(role);
        setLoading(false);
      });
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const signIn = (email: string, password: string) =>
    signInWithEmailAndPassword(auth, email.trim(), password);

  const signOut = () => firebaseSignOut(auth);

  return { user, adminRole, loading, signIn, signOut };
}
