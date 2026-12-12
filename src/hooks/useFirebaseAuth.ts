import { useEffect, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import { auth, signInWithGoogle, signOutFirebase } from '../firebase';
import { checkIsAdminUser } from '../utils/firestoreAttendance';

export interface FirebaseAuthState {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  adminChecked: boolean;
  authError: string;
  signingIn: boolean;
  loginWithGoogle: () => Promise<void>;
  logoutGoogle: () => Promise<void>;
}

export function useFirebaseAuth(checkAdminRole: boolean): FirebaseAuthState {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [adminChecked, setAdminChecked] = useState<boolean>(!checkAdminRole);
  const [authError, setAuthError] = useState<string>('');
  const [signingIn, setSigningIn] = useState<boolean>(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!checkAdminRole) {
        setIsAdmin(false);
        setAdminChecked(true);
        return;
      }

      if (!nextUser) {
        setIsAdmin(false);
        setAdminChecked(true);
        return;
      }

      setAdminChecked(false);
      try {
        const allowed = await checkIsAdminUser(nextUser);
        setIsAdmin(allowed);
      } catch {
        setIsAdmin(false);
      } finally {
        setAdminChecked(true);
      }
    });

    return unsubscribe;
  }, [checkAdminRole]);

  const loginWithGoogle = async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('Login Google dibatalkan sebelum selesai.');
      } else {
        setAuthError('Gagal masuk dengan akun Google. Pastikan koneksi internet aktif dan coba lagi.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const logoutGoogle = async () => {
    setAuthError('');
    await signOutFirebase();
  };

  return {
    user,
    authReady,
    isAdmin,
    adminChecked,
    authError,
    signingIn,
    loginWithGoogle,
    logoutGoogle,
  };
}
