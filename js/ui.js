import { getCurrentUser, logout, onAuthStateChanged } from './auth.js';
import { dbService, COLLECTIONS } from './db.js';
import { isDemoMode } from './firebase-config.js';

// Load icons via Lucide CDN helper (attaches SVGs to elements with data-lucide)
export function initIcons() {
  if (window.lucide) {
    window.lucide.createIcons();
  }
}

// 1. Toast Notification system
export function showToast(title, desc, type = 'info') {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  
  // Icon picker
  let iconName = 'info';
  if (type === 'success') iconName = 'check-circle';
  if (type === 'error') iconName = 'alert-triangle';
  if (type === 'warning') iconName = 'alert-circle';

  toast.innerHTML = `
    <div class="toast-icon">
      <i data-lucide="${iconName}"></i>
    </div>
    <div class="toast-content">
      <div class="toast-title">${title}</div>
      <div class="toast-desc">${desc}</div>
    </div>
    <button class="toast-close">
      <i data-lucide="x"></i>
    </button>
  `;

  container.appendChild(toast);
  initIcons();

  // Close event listener
  toast.querySelector('.toast-close').addEventListener('click', () => {
    removeToast(toast);
  });

  // Auto remove toast
  setTimeout(() => {
    removeToast(toast);
  }, 4500);
}

// Translate Firebase codes into actionable console setup tips
export function parseFirebaseError(error) {
  if (!error) return "An unexpected error occurred.";
  const msg = error.message || error.toString();
  
  if (msg.includes("auth/operation-not-allowed")) {
    return "Firebase Setup Required: Enable 'Email/Password' under Firebase Console > Authentication > Sign-in method.";
  }
  if (msg.includes("auth/invalid-api-key") || msg.includes("auth/invalid-credential")) {
    return "Credentials Mismatch: Check that your API key is correctly configured in firebase-config.js.";
  }
  if (msg.includes("auth/network-request-failed")) {
    return "Network Offline: Connection to Firebase failed. Verify your internet status.";
  }
  if (msg.includes("permission-denied")) {
    return "Database Rules Error: Deployed security rules are blocking access. Verify Firestore rule ownership.";
  }
  if (msg.includes("not-found") || msg.includes("database-not-found")) {
    return "Firestore Setup Required: Ensure you have clicked 'Create Database' in your Firebase console under Firestore Database.";
  }
  if (msg.includes("auth/email-already-in-use")) {
    return "Account Registered: This email is already linked to another account.";
  }
  if (msg.includes("auth/weak-password")) {
    return "Weak Password: Choose a password with at least 6 characters.";
  }
  if (msg.includes("auth/user-not-found") || msg.includes("auth/wrong-password")) {
    return "Access Denied: Incorrect email or password.";
  }
  
  return msg.replace("Firebase:", "").trim();
}

function removeToast(toast) {
  toast.classList.add('removing');
  toast.addEventListener('transitionend', () => {
    toast.remove();
  });
}

// 2. Auth Guards and Session Checker
export function checkAuthGuard(isAuthPage = false) {
  const currentPath = window.location.pathname;
  const isIndex = currentPath.endsWith('index.html') || currentPath === '/' || currentPath.endsWith('JobGenie%20AI/') || currentPath.endsWith('JobGenie AI/');

  // Show a full-screen loader while Firebase resolves auth state
  // (avoids a flash-redirect to login before Firebase fires)
  let authLoader = null;
  if (!isAuthPage && !isIndex) {
    authLoader = document.createElement('div');
    authLoader.id = 'firebase-auth-loader';
    authLoader.style.cssText = `
      position:fixed;inset:0;z-index:9999;
      background:var(--bg-app, #0d1117);
      display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;
      transition:opacity 0.3s ease;
    `;
    authLoader.innerHTML = `
      <svg width="40" height="40" viewBox="0 0 40 40" fill="none" style="animation:spin 0.9s linear infinite">
        <circle cx="20" cy="20" r="16" stroke="hsl(256,85%,60%)" stroke-width="4" stroke-dasharray="80" stroke-dashoffset="40" stroke-linecap="round"/>
      </svg>
      <span style="font-size:0.85rem;color:#8899a6;font-family:system-ui,sans-serif;">Connecting to Firebase...</span>
      <style>@keyframes spin{to{transform:rotate(360deg)}}</style>
    `;
    document.body.appendChild(authLoader);
  }

  function removeLoader() {
    if (authLoader) {
      const loader = authLoader;
      loader.style.opacity = '0';
      setTimeout(() => loader.remove(), 300);
      authLoader = null;
    }
  }

  let resolved = false;
  onAuthStateChanged((user) => {
    if (resolved) return;
    resolved = true;

    removeLoader();

    if (!user && !isAuthPage && !isIndex) {
      window.location.href = 'login.html';
      return;
    }

    if (user) {
      if (isAuthPage) {
        window.location.href = 'dashboard.html';
      } else {
        initSidebar();
        const event = new CustomEvent('userAuthResolved', { detail: user });
        document.dispatchEvent(event);
      }
    }
  });
}

// 3. Theme Toggle & Loader
export function initTheme() {
  const toggleBtn = document.querySelector('.theme-toggle-btn');
  if (!toggleBtn) return;

  toggleBtn.addEventListener('click', async () => {
    const currentTheme = document.documentElement.getAttribute('data-theme') || 'dark';
    const newTheme = currentTheme === 'light' ? 'dark' : 'light';
    
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('jobpilot_theme', newTheme);

    // Save configuration settings in user profile
    const user = getCurrentUser();
    if (user) {
      try {
        await dbService.updateSettings({ theme: newTheme });
      } catch (err) {
        console.warn("Could not save theme settings to database.");
      }
    }
    showToast('Theme Updated', `Switched to ${newTheme} mode.`, 'success');
  });
}

// 4. Sidebar Drawers & Mobile responsiveness
export function initSidebar() {
  const toggleBtn = document.querySelector('.menu-toggle');
  const sidebar = document.querySelector('.sidebar');
  
  if (!toggleBtn || !sidebar) return;

  // Add Overlay for mobile background taps
  let overlay = document.querySelector('.sidebar-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.className = 'sidebar-overlay';
    document.body.appendChild(overlay);
  }

  toggleBtn.addEventListener('click', () => {
    sidebar.classList.add('open');
    overlay.classList.add('show');
  });

  overlay.addEventListener('click', () => {
    sidebar.classList.remove('open');
    overlay.classList.remove('show');
  });

  // Set active link highlight
  const currentPath = window.location.pathname;
  const menuItems = document.querySelectorAll('.menu-item');
  menuItems.forEach(item => {
    const href = item.getAttribute('href');
    if (href && currentPath.includes(href)) {
      item.classList.add('active');
    } else {
      item.classList.remove('active');
    }
  });

  // Sidebar User Info card setup
  const user = getCurrentUser();
  if (user) {
    const avatarEl = document.querySelector('.sidebar-footer .user-avatar');
    const nameEl = document.querySelector('.sidebar-footer .user-name');
    const emailEl = document.querySelector('.sidebar-footer .user-email');

    if (avatarEl) {
      avatarEl.innerHTML = `<img src="${user.photoURL}" alt="${user.displayName}">`;
    }
    if (nameEl) nameEl.textContent = user.displayName || 'Job Pilot';
    if (emailEl) emailEl.textContent = user.email;

    // Logout binder
    const logoutBtn = document.querySelector('.logout-btn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', async () => {
        const confirmed = confirm("Are you sure you want to sign out?");
        if (confirmed) {
          await logout();
          showToast('Signed Out', 'You have successfully signed out.', 'info');
          setTimeout(() => {
            window.location.href = 'login.html';
          }, 800);
        }
      });
    }
  }

  // Inject Demo banner if running in Demo fallback mode
  if (isDemoMode && !document.querySelector('.demo-banner') && !currentPath.includes('index.html') && !currentPath.includes('login.html')) {
    const banner = document.createElement('div');
    banner.className = 'demo-banner';
    banner.innerHTML = `
      <div class="demo-banner-content">
        <i data-lucide="alert-circle"></i>
        <span>Offline Demo Mode active. Storing application details locally. Link Firebase in settings to sync.</span>
      </div>
      <button class="demo-banner-btn" onclick="window.location.href='settings.html'">Connect Firebase</button>
    `;
    document.body.prepend(banner);
    initIcons();
  }
}

// 5. Notifications Dropdown Handler
export async function initNotifications() {
  const notifBtn = document.querySelector('.notif-btn');
  const dropdown = document.querySelector('.notif-dropdown');
  const listEl = document.querySelector('.notif-list');
  const badge = document.querySelector('.notif-badge');
  const clearBtn = document.querySelector('.clear-notifs-btn');

  if (!notifBtn || !dropdown) return;

  // Click handler to open dropdown
  notifBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    dropdown.classList.toggle('show');
    loadDropdownList();
  });

  // Click outside closes dropdown
  document.addEventListener('click', () => {
    dropdown.classList.remove('show');
  });

  dropdown.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  if (clearBtn) {
    clearBtn.addEventListener('click', async () => {
      try {
        const list = await dbService.getDocuments(COLLECTIONS.NOTIFICATIONS);
        for (const item of list) {
          await dbService.deleteDocument(COLLECTIONS.NOTIFICATIONS, item.id);
        }
        showToast('Notifications Cleared', 'All notifications deleted.', 'success');
        loadDropdownList();
      } catch (err) {
        showToast('Error', 'Failed to clear notifications.', 'error');
      }
    });
  }

  // Load and count notifications
  async function loadDropdownList() {
    try {
      const list = await dbService.getDocuments(COLLECTIONS.NOTIFICATIONS);
      const unreadCount = list.filter(n => !n.read).length;

      // Update badge
      if (badge) {
        if (unreadCount > 0) {
          badge.textContent = unreadCount;
          badge.style.display = 'flex';
        } else {
          badge.style.display = 'none';
        }
      }

      if (!listEl) return;

      if (list.length === 0) {
        listEl.innerHTML = `<div class="notif-empty">All caught up! No notifications.</div>`;
        return;
      }

      listEl.innerHTML = list.map(item => `
        <div class="notif-item ${item.read ? '' : 'unread'}" data-id="${item.id}">
          <div class="notif-item-icon ${item.type}">
            <i data-lucide="${item.type === 'reminder' ? 'calendar' : item.type === 'deadline' ? 'clock' : 'bell'}"></i>
          </div>
          <div class="notif-item-content">
            <div class="notif-item-title">${item.title}</div>
            <div class="notif-item-desc">${item.message}</div>
            <div class="notif-item-time">${formatDateRelative(item.timestamp)}</div>
          </div>
        </div>
      `).join('');
      initIcons();

      // Bind click on items to mark as read
      listEl.querySelectorAll('.notif-item').forEach(el => {
        el.addEventListener('click', async () => {
          const id = el.getAttribute('data-id');
          try {
            await dbService.updateDocument(COLLECTIONS.NOTIFICATIONS, id, { read: true });
            loadDropdownList();
          } catch (err) {
            console.error("Failed to update notification read state:", err);
          }
        });
      });
    } catch (err) {
      console.error("Failed to load notifications:", err);
    }
  }

  // Initial count check
  loadDropdownList();
}

// Helper to format date relatively
function formatDateRelative(dateString) {
  const date = new Date(dateString);
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.round(diffMs / 60000);
  const diffHours = Math.round(diffMins / 60);
  const diffDays = Math.round(diffHours / 24);

  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  return `${diffDays}d ago`;
}

// 6. Generic Modal Toggle functions
export function openModal(modalId) {
  const overlay = document.getElementById(modalId);
  if (overlay) overlay.classList.add('show');
}

export function closeModal(modalId) {
  const overlay = document.getElementById(modalId);
  if (overlay) overlay.classList.remove('show');
}

export function setupModals() {
  const closeButtons = document.querySelectorAll('.modal-close, .modal-cancel');
  closeButtons.forEach(btn => {
    btn.addEventListener('click', (e) => {
      const modal = e.target.closest('.modal-overlay');
      if (modal) modal.classList.remove('show');
    });
  });

  const overlays = document.querySelectorAll('.modal-overlay');
  overlays.forEach(overlay => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        overlay.classList.remove('show');
      }
    });
  });
}
