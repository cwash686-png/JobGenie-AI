import { auth, isDemoMode } from './firebase-config.js';

// ─── User Session Model ──────────────────────────────────────────────────────
class UserSession {
  constructor(uid, email, displayName, photoURL = null) {
    this.uid = uid;
    this.email = email;
    this.displayName = displayName || email?.split('@')[0] || 'User';
    this.photoURL = photoURL || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(this.displayName)}`;
  }
}

// ─── Storage Keys ─────────────────────────────────────────────────────────────
const MOCK_USERS_KEY   = 'jobpilot_mock_users';
const MOCK_SESSION_KEY = 'jobpilot_mock_session';

// ─── Auth Listener Queue ──────────────────────────────────────────────────────
const authListeners = [];

// ─── getCurrentUser ───────────────────────────────────────────────────────────
// Reads the session from localStorage (synced there by the Firebase auth listener).
// In production mode: validates the stored uid against auth.currentUser to prevent
// stale demo sessions from causing Firestore "permission denied" errors.
function getCurrentUser() {
  // In production mode, check the live Firebase auth state first
  if (!isDemoMode && auth) {
    const fbUser = auth.currentUser;
    if (fbUser) {
      // Firebase has a real user — ensure localStorage is synced
      const sessionUser = new UserSession(fbUser.uid, fbUser.email, fbUser.displayName, fbUser.photoURL);
      localStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(sessionUser));
      return sessionUser;
    } else {
      // Firebase says no user — clear any stale localStorage session
      localStorage.removeItem(MOCK_SESSION_KEY);
      return null;
    }
  }

  // Demo mode (or before Firebase resolves): read from localStorage
  const session = localStorage.getItem(MOCK_SESSION_KEY);
  if (session) {
    try {
      const data = JSON.parse(session);
      return new UserSession(data.uid, data.email, data.displayName, data.photoURL);
    } catch (_) {}
  }
  return null;
}

// ─── Register (email / password) ──────────────────────────────────────────────
async function registerWithEmail(email, password, displayName) {
  if (isDemoMode) {
    // Offline demo: store in localStorage
    const users = JSON.parse(localStorage.getItem(MOCK_USERS_KEY) || '[]');
    if (users.some(u => u.email.toLowerCase() === email.toLowerCase())) {
      throw new Error('User already exists with this email.');
    }
    const uid = 'mock-uid-' + Math.random().toString(36).substring(2, 11);
    users.push({ uid, email, password, displayName });
    localStorage.setItem(MOCK_USERS_KEY, JSON.stringify(users));
    const sessionUser = new UserSession(uid, email, displayName);
    localStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(sessionUser));
    notifyListeners(sessionUser);
    return sessionUser;
  }

  // Production: use Firebase Auth
  const { createUserWithEmailAndPassword, updateProfile } =
    await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js');
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(cred.user, {
    displayName,
    photoURL: `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(displayName)}`
  });
  const sessionUser = new UserSession(cred.user.uid, cred.user.email, displayName, cred.user.photoURL);
  localStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(sessionUser));
  notifyListeners(sessionUser);
  return sessionUser;
}

// ─── Login (email / password) ─────────────────────────────────────────────────
async function loginWithEmail(email, password) {
  // ── Demo shortcut ──────────────────────────────────────────────────────────
  if (email.toLowerCase() === 'demo@jobpilot.ai' && password === 'password123') {
    if (!isDemoMode) {
      // Firebase is connected: sign in anonymously so auth state is real
      try {
        const { signInAnonymously } = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js');
        const cred = await signInAnonymously(auth);
        const sessionUser = new UserSession(
          cred.user.uid,
          'demo@jobpilot.ai',
          'Demo Pilot',
          null
        );
        localStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(sessionUser));
        notifyListeners(sessionUser);
        return sessionUser;
      } catch (anonErr) {
        // Anonymous auth not enabled — fall back to local session
        console.warn('Anonymous auth unavailable, using local demo session:', anonErr.message);
      }
    }
    // Offline demo fallback
    const sessionUser = new UserSession('demo-uid-default', 'demo@jobpilot.ai', 'Demo Pilot');
    localStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(sessionUser));
    notifyListeners(sessionUser);
    return sessionUser;
  }

  // ── Offline demo mode ──────────────────────────────────────────────────────
  if (isDemoMode) {
    const users = JSON.parse(localStorage.getItem(MOCK_USERS_KEY) || '[]');
    const user = users.find(
      u => u.email.toLowerCase() === email.toLowerCase() && u.password === password
    );
    if (!user) throw new Error('Invalid email or password.');
    const sessionUser = new UserSession(user.uid, user.email, user.displayName);
    localStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(sessionUser));
    notifyListeners(sessionUser);
    return sessionUser;
  }

  // ── Firebase production auth ───────────────────────────────────────────────
  const { signInWithEmailAndPassword } =
    await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js');
  const cred = await signInWithEmailAndPassword(auth, email, password);
  const u = cred.user;
  const sessionUser = new UserSession(u.uid, u.email, u.displayName, u.photoURL);
  localStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(sessionUser));
  notifyListeners(sessionUser);
  return sessionUser;
}

// ─── Login (Google SSO) ────────────────────────────────────────────────────────
async function loginWithGoogle() {
  if (isDemoMode) {
    const sessionUser = new UserSession('mock-google-uid-12345', 'google-pilot@jobpilot.ai', 'Google Pilot');
    localStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(sessionUser));
    notifyListeners(sessionUser);
    return sessionUser;
  }

  const { signInWithPopup, GoogleAuthProvider } =
    await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js');
  const provider = new GoogleAuthProvider();
  const cred = await signInWithPopup(auth, provider);
  const u = cred.user;
  const sessionUser = new UserSession(u.uid, u.email, u.displayName, u.photoURL);
  localStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(sessionUser));
  notifyListeners(sessionUser);
  return sessionUser;
}

// ─── Logout ────────────────────────────────────────────────────────────────────
async function logout() {
  localStorage.removeItem(MOCK_SESSION_KEY);
  if (!isDemoMode) {
    try {
      const { signOut } = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js');
      await signOut(auth);
    } catch (err) {
      console.warn('Firebase signOut failed:', err.message);
    }
  }
  notifyListeners(null);
  return true;
}

// ─── onAuthStateChanged ────────────────────────────────────────────────────────
// Single source of truth. In production, wraps the real Firebase listener.
// Firebase always fires once on page load with the resolved state (user | null).
function onAuthStateChanged(callback) {
  authListeners.push(callback);

  if (isDemoMode) {
    // Immediately resolve from localStorage
    callback(getCurrentUser());
    return () => removeListener(callback);
  }

  // Production: wait for Firebase to resolve auth state
  import('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js').then(
    ({ onAuthStateChanged: fbListen }) => {
      fbListen(auth, (fbUser) => {
        if (fbUser) {
          // Sync Firebase user into localStorage so getCurrentUser() stays sync
          const sessionUser = new UserSession(
            fbUser.uid,
            fbUser.email,
            fbUser.displayName,
            fbUser.photoURL
          );
          localStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(sessionUser));
          callback(sessionUser);
        } else {
          // Firebase confirms: nobody signed in → clear session
          localStorage.removeItem(MOCK_SESSION_KEY);
          callback(null);
        }
      });
    }
  );

  return () => removeListener(callback);
}

function removeListener(cb) {
  const i = authListeners.indexOf(cb);
  if (i > -1) authListeners.splice(i, 1);
}

function notifyListeners(user) {
  authListeners.forEach(listener => {
    try { listener(user); } catch (e) { console.error('Auth listener error:', e); }
  });
}

// ─── Seed offline demo user ────────────────────────────────────────────────────
if (isDemoMode) {
  const users = JSON.parse(localStorage.getItem(MOCK_USERS_KEY) || '[]');
  if (!users.some(u => u.email === 'demo@jobpilot.ai')) {
    users.push({ uid: 'demo-uid-default', email: 'demo@jobpilot.ai', password: 'password123', displayName: 'Demo Pilot' });
    localStorage.setItem(MOCK_USERS_KEY, JSON.stringify(users));
  }
}

export { getCurrentUser, registerWithEmail, loginWithEmail, loginWithGoogle, logout, onAuthStateChanged };
