// Intercept deprecated event listener to silence console warnings
(function() {
  const original = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function(type, ...args) {
    if (type === 'DOMNodeInsertedIntoDocument') return;
    return original.apply(this, [type, ...args]);
  };
})();

// Firebase SDK initialization & Demo Fallback Controller

// Clear stale demo_override key
localStorage.removeItem('jobpilot_demo_override');

// Attempt to load Firebase configurations from localStorage
const storedConfig = localStorage.getItem('jobpilot_firebase_config');
let firebaseConfig = null;

if (storedConfig) {
  try {
    firebaseConfig = JSON.parse(storedConfig);
  } catch (e) {
    console.error("Failed to parse stored Firebase config:", e);
  }
}

// Fallback to the default configuration provided by the user
if (!firebaseConfig) {
  firebaseConfig = {
    apiKey: "AIzaSyAaBxmnEY5MlvofOaLncQWyRGlxiXq6_Io",
    authDomain: "jobgenine-ai.firebaseapp.com",
    projectId: "jobgenine-ai",
    storageBucket: "jobgenine-ai.firebasestorage.app",
    messagingSenderId: "354857153659",
    appId: "1:354857153659:web:94889fb86fef3c0475dede",
    measurementId: "G-QH49WM2WEW"
  };
}

let app = null;
let auth = null;
let db = null;
let storage = null;
let analytics = null;
let isDemoMode = true;

// If we have a configuration, try to initialize real Firebase
if (firebaseConfig && firebaseConfig.apiKey && firebaseConfig.projectId) {
  try {
    // Import Firebase modules dynamically or via CDN script tags
    // For pure ES6 module standard, we use dynamic imports from standard CDN
    const { initializeApp } = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js');
    const { getAuth } = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js');
    const { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
    const { getStorage } = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-storage.js');
    const { getAnalytics } = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-analytics.js');

    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager()
      })
    });
    storage = getStorage(app);
    try {
      analytics = getAnalytics(app);
    } catch (analyticsError) {
      console.warn("Firebase Analytics failed to initialize:", analyticsError);
    }
    isDemoMode = false;

    // Clear any stale demo session so it doesn't cause Firestore permission errors
    // (a real Firebase user will be set again by onAuthStateChanged)
    const storedSession = localStorage.getItem('jobpilot_mock_session');
    if (storedSession) {
      try {
        const s = JSON.parse(storedSession);
        // Clear only if it was a demo/mock uid (not a real Firebase uid)
        if (s.uid && (s.uid.startsWith('demo-uid') || s.uid.startsWith('mock-'))) {
          localStorage.removeItem('jobpilot_mock_session');
          console.log('🧹 Cleared stale demo session. Please sign in with a real account.');
        }
      } catch (_) {
        localStorage.removeItem('jobpilot_mock_session');
      }
    }

    console.log('✅ Firebase connected — Production Mode active (project: jobgenine-ai)');
  } catch (error) {
    console.error("Firebase initialization failed, falling back to Demo Mode:", error);
    isDemoMode = true;
  }
} else {
  console.log("No Firebase configuration found. JobPilot AI is running in offline Demo Mode.");
}

export { app, auth, db, storage, analytics, isDemoMode };
