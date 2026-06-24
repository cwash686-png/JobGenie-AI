import { checkAuthGuard, initSidebar, initTheme, initNotifications, initIcons, showToast } from './ui.js';
import { dbService } from './db.js';
import { onAuthStateChanged } from './auth.js';

// Auth Guard Check
checkAuthGuard();

function initPreferences() {
  // Init UI Components
  initSidebar();
  initTheme();
  initNotifications();
  initIcons();

  const prefTheme = document.getElementById('pref-theme');
  const prefReminders = document.getElementById('pref-notif-reminders');
  const prefDeadlines = document.getElementById('pref-notif-deadlines');
  const prefEmails = document.getElementById('pref-notif-emails');
  const prefForm = document.getElementById('preferences-form');

  // Preferences form submit
  if (prefForm) {
    prefForm.addEventListener('submit', async (e) => {
      e.preventDefault();

      const updatedPrefs = {
        theme: prefTheme.value,
        notifications: {
          reminders: prefReminders.checked,
          deadlines: prefDeadlines.checked,
          emails: prefEmails.checked
        }
      };

      try {
        await dbService.updateSettings(updatedPrefs);
        
        // Apply theme shift
        document.documentElement.setAttribute('data-theme', updatedPrefs.theme);
        localStorage.setItem('jobpilot_theme', updatedPrefs.theme);
        
        showToast('Preferences Saved', 'Your system preferences have been saved.', 'success');
      } catch (err) {
        showToast('Failed to Save', err.message, 'error');
      }
    });
  }

  // Subscribe to auth changes to safely load settings
  onAuthStateChanged(async (user) => {
    if (!user) return;

    try {
      const settings = await dbService.getSettings();
      if (settings) {
        if (prefTheme) prefTheme.value = settings.theme || 'dark';
        if (prefReminders) prefReminders.checked = settings.notifications?.reminders !== false;
        if (prefDeadlines) prefDeadlines.checked = settings.notifications?.deadlines !== false;
        if (prefEmails) prefEmails.checked = settings.notifications?.emails === true;
      }
    } catch (err) {
      console.error("Failed to load settings in preferences page:", err);
    }
  });
}

// Bulletproof document loading check
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initPreferences);
} else {
  initPreferences();
}
