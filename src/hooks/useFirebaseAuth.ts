import { useCallback, useEffect, useRef, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  auth,
  signInEmployeeAnonymously,
  signInWithGoogle,
  signOutFirebase,
} from '../firebase';
import { checkIsAdminUser } from '../utils/firestoreAttendance';
import { isNativeAndroidApp } from '../utils/nativeWifi';

export interface FirebaseAuthState {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  adminChecked: boolean;
  authError: string;
  needsAnonymousSetup: boolean;
  signingIn: boolean;
  loginWithGoogle: () => Promise<void>;
  loginAnonymously: () => Promise<void>;
  logoutGoogle: () => Promise<void>;
}

function formatGoogleAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Login Google dibatalkan sebelum selesai.';
    case 'auth/popup-blocked':
      return 'Popup login Google diblokir oleh browser. Izinkan popup atau gunakan opsi masuk cepat.';
    case 'auth/unauthorized-domain':
      return `Domain (${window.location.hostname}) belum diizinkan di Firebase Authentication.`;
    case 'auth/network-request-failed':
      return 'Koneksi internet gagal menghubungi server login Google.';
    default:
      return code
        ? `Gagal masuk dengan akun Google (${code}).`
        : 'Gagal masuk dengan akun Google. Pastikan koneksi internet aktif dan coba lagi.';
  }
}

export function useFirebaseAuth(checkAdminRole: boolean): FirebaseAuthState {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [adminChecked, setAdminChecked] = useState<boolean>(!checkAdminRole);
  const [authError, setAuthError] = useState<string>('');
  const [needsAnonymousSetup, setNeedsAnonymousSetup] = useState<boolean>(false);
  const [signingIn, setSigningIn] = useState<boolean>(false);
  const autoAnonAttemptedRef = useRef<boolean>(false);

  const loginAnonymously = useCallback(async () => {
    setAuthError('');
    setNeedsAnonymousSetup(false);
    setSigningIn(true);
    try {
      await signInEmployeeAnonymously();
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (
        code === 'auth/admin-restricted-operation' ||
        code === 'auth/operation-not-allowed'
      ) {
        setNeedsAnonymousSetup(true);
        setAuthError(
          'Login perangkat otomatis (Anonymous) belum diaktifkan di Firebase Console.'
        );
      } else {
        setAuthError(
          code
            ? `Gagal menghubungkan sesi perangkat (${code}).`
            : 'Gagal menghubungkan sesi perangkat. Periksa koneksi internet dan coba lagi.'
        );
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  useEffect(() => {
    const isNativeEmployee = !checkAdminRole && isNativeAndroidApp();

    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser && isNativeEmployee && !autoAnonAttemptedRef.current) {
        autoAnonAttemptedRef.current = true;
        void loginAnonymously();
      }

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
  }, [checkAdminRole, loginAnonymously]);

  const loginWithGoogle = async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(formatGoogleAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const logoutGoogle = async () => {
    setAuthError('');
    autoAnonAttemptedRef.current = false;
    await signOutFirebase();
  };

  return {
    user,
    authReady,
    isAdmin,
    adminChecked,
    authError,
    needsAnonymousSetup,
    signingIn,
    loginWithGoogle,
    loginAnonymously,
    logoutGoogle,
  };
}
