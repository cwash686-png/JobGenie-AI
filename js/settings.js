import { checkAuthGuard, initSidebar, initTheme, initNotifications, initIcons, showToast } from './ui.js';
import { isDemoMode } from './firebase-config.js';
import { getCurrentUser, onAuthStateChanged } from './auth.js';
import { dbService } from './db.js';

// Auth Guard Check
checkAuthGuard();

function initSettingsPage() {
  // Init UI Components
  initSidebar();
  initTheme();
  initNotifications();
  initIcons();

  const nameInput = document.getElementById('profile-name');
  const emailInput = document.getElementById('profile-email');
  const profileForm = document.getElementById('profile-form');
  const geminiForm = document.getElementById('gemini-form');
  const geminiInput = document.getElementById('gemini-key');

  // 1. Profile Details Update Form Submit
  if (profileForm && nameInput) {
    profileForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const newName = nameInput.value.trim();
      if (!newName) return;

      try {
        const newPhotoURL = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(newName)}`;
        
        // Update user session
        if (isDemoMode) {
          const session = localStorage.getItem('jobpilot_mock_session');
          if (session) {
            const parsedSession = JSON.parse(session);
            parsedSession.displayName = newName;
            parsedSession.photoURL = newPhotoURL;
            localStorage.setItem('jobpilot_mock_session', JSON.stringify(parsedSession));
          }
        } else {
          const { updateProfile } = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js');
          const { auth: firebaseAuth } = await import('./firebase-config.js');
          if (firebaseAuth.currentUser) {
            await updateProfile(firebaseAuth.currentUser, {
              displayName: newName,
              photoURL: newPhotoURL
            });
          }
        }

        // Re-render sidebar info
        initSidebar();
        const avatarEl = document.getElementById('settings-avatar-preview');
        if (avatarEl) avatarEl.innerHTML = `<img src="${newPhotoURL}" alt="${newName}">`;

        showToast('Profile Updated', 'Your display details have been updated.', 'success');
      } catch (err) {
        showToast('Error', err.message, 'error');
      }
    });
  }

  // 2. Gemini API Key Saving Form Submit
  if (geminiForm && geminiInput) {
    geminiForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const apiKey = geminiInput.value.trim();

      try {
        await dbService.updateSettings({ geminiApiKey: apiKey });
        showToast('API Key Saved', 'Gemini API Key has been saved successfully.', 'success');
      } catch (err) {
        showToast('Save Failed', err.message, 'error');
      }
    });
  }

  // 3. Firebase Cloud Configuration Form Submit
  const firebaseForm = document.getElementById('firebase-config-form');
  const fbApiKeyInput = document.getElementById('fb-api-key');
  const fbProjectIdInput = document.getElementById('fb-project-id');
  const fbAuthDomainInput = document.getElementById('fb-auth-domain');
  const fbStorageBucketInput = document.getElementById('fb-storage-bucket');
  const fbMessagingIdInput = document.getElementById('fb-messaging-id');
  const fbAppIdInput = document.getElementById('fb-app-id');
  const fbMeasurementIdInput = document.getElementById('fb-measurement-id');
  const btnResetFirebase = document.getElementById('btn-reset-firebase');

  // Prefill Firebase configuration inputs
  const storedFbConfig = localStorage.getItem('jobpilot_firebase_config');
  if (storedFbConfig) {
    try {
      const cfg = JSON.parse(storedFbConfig);
      if (fbApiKeyInput) fbApiKeyInput.value = cfg.apiKey || '';
      if (fbProjectIdInput) fbProjectIdInput.value = cfg.projectId || '';
      if (fbAuthDomainInput) fbAuthDomainInput.value = cfg.authDomain || '';
      if (fbStorageBucketInput) fbStorageBucketInput.value = cfg.storageBucket || '';
      if (fbMessagingIdInput) fbMessagingIdInput.value = cfg.messagingSenderId || '';
      if (fbAppIdInput) fbAppIdInput.value = cfg.appId || '';
      if (fbMeasurementIdInput) fbMeasurementIdInput.value = cfg.measurementId || '';
    } catch (e) {
      console.error("Failed to parse stored Firebase config:", e);
    }
  }

  if (firebaseForm) {
    firebaseForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const apiKey = fbApiKeyInput ? fbApiKeyInput.value.trim() : '';
      const projectId = fbProjectIdInput ? fbProjectIdInput.value.trim() : '';
      const authDomain = fbAuthDomainInput ? fbAuthDomainInput.value.trim() : '';
      const storageBucket = fbStorageBucketInput ? fbStorageBucketInput.value.trim() : '';
      const messagingSenderId = fbMessagingIdInput ? fbMessagingIdInput.value.trim() : '';
      const appId = fbAppIdInput ? fbAppIdInput.value.trim() : '';
      const measurementId = fbMeasurementIdInput ? fbMeasurementIdInput.value.trim() : '';

      if (!apiKey || !projectId || !authDomain || !storageBucket || !messagingSenderId || !appId) {
        showToast('Configuration Error', 'All standard Firebase configuration fields are required.', 'error');
        return;
      }

      const cfg = {
        apiKey,
        authDomain,
        projectId,
        storageBucket,
        messagingSenderId,
        appId,
        measurementId
      };

      try {
        localStorage.setItem('jobpilot_firebase_config', JSON.stringify(cfg));
        showToast('Config Saved', 'Reconnecting to your custom Firebase cloud backend...', 'success');
        setTimeout(() => {
          window.location.reload();
        }, 1500);
      } catch (err) {
        showToast('Save Failed', err.message, 'error');
      }
    });
  }

  if (btnResetFirebase) {
    btnResetFirebase.addEventListener('click', () => {
      if (confirm('Are you sure you want to reset to the default demo Firebase config? This will reload the page.')) {
        localStorage.removeItem('jobpilot_firebase_config');
        showToast('Firebase Config Reset', 'Reverting to default configuration...', 'info');
        setTimeout(() => {
          window.location.reload();
        }, 1200);
      }
    });
  }

  // 4. Professional Profile Links Toggles and Submit
  const chips = document.querySelectorAll('.platform-chip');
  const fields = document.querySelectorAll('.profile-link-field');
  const profileLinksForm = document.getElementById('profile-links-form');

  function getFullUrl(platform) {
    const prefix = document.getElementById(`prefix-${platform}`);
    const slug = document.getElementById(`url-${platform}`);
    if (!prefix || !slug) return '';
    const s = slug.value.trim();
    return s ? (prefix.value + s) : '';
  }

  function splitUrl(platform, fullUrl) {
    const prefix = document.getElementById(`prefix-${platform}`);
    const slug = document.getElementById(`url-${platform}`);
    if (!prefix || !slug || !fullUrl) return;
    let matched = false;
    for (const opt of prefix.options) {
      if (fullUrl.startsWith(opt.value)) {
        prefix.value = opt.value;
        slug.value = fullUrl.slice(opt.value.length);
        matched = true;
        break;
      }
    }
    if (!matched) slug.value = fullUrl;
  }

  chips.forEach(chip => {
    chip.addEventListener('click', () => {
      const platform = chip.dataset.platform;
      chip.classList.toggle('active');
      const field = document.getElementById(`field-${platform}`);
      if (field) {
        field.classList.toggle('visible', chip.classList.contains('active'));
        if (chip.classList.contains('active')) {
          setTimeout(() => field.querySelector('.url-slug-input')?.focus(), 50);
        }
      }
    });
  });

  if (profileLinksForm) {
    profileLinksForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const socialLinks = {};
      fields.forEach(field => {
        const platform = field.dataset.platform;
        const full = getFullUrl(platform);
        socialLinks[platform] = full || '';
      });

      try {
        await dbService.updateSettings({ socialLinks });
        showToast('Links Saved', 'Your profile links have been updated in Firebase.', 'success');
      } catch (err) {
        showToast('Save Failed', err.message, 'error');
      }
    });
  }

  // 6. Subscribe to auth changes to safely load user data and Gemini API keys
  onAuthStateChanged(async (user) => {
    if (!user) return;

    // Prefill profile details
    if (nameInput) nameInput.value = user.displayName || '';
    if (emailInput) emailInput.value = user.email || '';
    
    const avatarEl = document.getElementById('settings-avatar-preview');
    if (avatarEl) {
      avatarEl.innerHTML = `<img src="${user.photoURL}" alt="${user.displayName || 'User'}">`;
    }

    // Prefill Gemini API Key & Profile Links
    try {
      const dbSettings = await dbService.getSettings();
      if (dbSettings) {
        if (geminiInput) {
          geminiInput.value = dbSettings.geminiApiKey || '';
        }
        if (dbSettings.socialLinks) {
          chips.forEach(c => c.classList.remove('active'));
          fields.forEach(f => f.classList.remove('visible'));
          
          Object.entries(dbSettings.socialLinks).forEach(([platform, url]) => {
            if (!url) return;
            const chip = document.querySelector(`.platform-chip[data-platform="${platform}"]`);
            if (chip) chip.classList.add('active');
            const field = document.getElementById(`field-${platform}`);
            if (field) {
              field.classList.add('visible');
              splitUrl(platform, url);
            }
          });
        }
      }
    } catch (err) {
      console.warn("Failed to load settings in auth state change:", err);
    }
  });
}

// Bulletproof document loading check
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSettingsPage);
} else {
  initSettingsPage();
}
