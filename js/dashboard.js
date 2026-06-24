import { checkAuthGuard, initSidebar, initTheme, initNotifications, initIcons, showToast, openModal, closeModal, setupModals } from './ui.js';
import { dbService, COLLECTIONS } from './db.js';
import { sheetsService, MOCK_SPREADSHEET_ID } from './sheets.js';
import { isDemoMode } from './firebase-config.js';
import { getCurrentUser, onAuthStateChanged } from './auth.js';

// Authentication Guard Run
checkAuthGuard();

function initDashboard() {
  // Init UI Components
  initSidebar();
  initTheme();
  setupModals();
  initNotifications();
  initIcons();

  console.log("DIAGNOSTIC - First menu item HTML:", document.querySelector('.menu-item')?.innerHTML);
  console.log("DIAGNOSTIC - window.lucide:", !!window.lucide);
  console.log("DIAGNOSTIC - navigation icon HTML:", document.querySelector('.sidebar-logo')?.innerHTML);

  // Subscribe to auth changes to load data and welcome message
  onAuthStateChanged(async (user) => {
    if (!user) return;

    // Prefill welcome title
    const titleEl = document.getElementById('welcome-title');
    if (titleEl) {
      const name = user.displayName ? user.displayName.split(' ')[0] : 'Pilot';
      titleEl.textContent = `Welcome back, ${name}!`;
    }

    // Load Dashboard Data
    await refreshDashboard();

    // Load sheets connection details
    try {
      const sheetsSettings = await dbService.getSettings();
      if (sheetsSettings?.googleSheetsSynced && sheetsSettings?.spreadsheetId) {
        const linkRef = document.getElementById('sheets-link-ref');
        if (linkRef) {
          linkRef.href = `https://docs.google.com/spreadsheets/d/${sheetsSettings.spreadsheetId}/edit`;
          linkRef.style.display = 'block';
        }
      }
    } catch (err) {
      console.error("Failed to load dashboard settings:", err);
    }
  });

  // Bind Quick Log Application Modal button click to open modal
  const quickAddBtn = document.getElementById('dashboard-quick-add-btn');
  if (quickAddBtn) {
    quickAddBtn.addEventListener('click', () => {
      openModal('quick-add-modal');
    });
  }

  // Bind Quick Log Application Modal form submit
  const addAppForm = document.getElementById('quick-add-form');
  if (addAppForm) {
    addAppForm.addEventListener('submit', async (e) => {
      e.preventDefault();

      const newApp = {
        jobTitle: document.getElementById('add-job-title').value.trim(),
        companyName: document.getElementById('add-company').value.trim(),
        location: document.getElementById('add-location').value.trim(),
        salary: document.getElementById('add-salary').value.trim() || 'Competitive',
        status: document.getElementById('add-status').value,
        source: document.getElementById('add-source').value,
        jobUrl: document.getElementById('add-job-url').value.trim(),
        notes: document.getElementById('add-notes').value.trim(),
        followUpDate: null,
        appliedDate: new Date().toISOString(),
        resumeVersionUsed: 'Resume_General.pdf',
        coverLetterUsed: '',
        history: [
          { status: document.getElementById('add-status').value, updatedAt: new Date().toISOString() }
        ]
      };

      try {
        await dbService.createDocument(COLLECTIONS.APPLICATIONS, newApp);
        showToast('Logged Successfully', `Log entry created for ${newApp.jobTitle} at ${newApp.companyName}.`, 'success');

        // Trigger notifications alert
        await dbService.createDocument(COLLECTIONS.NOTIFICATIONS, {
          title: 'Manual Application Logged',
          message: `Manually added ${newApp.jobTitle} at ${newApp.companyName} to tracker.`,
          type: 'reminder',
          read: false,
          timestamp: new Date().toISOString()
        });

        // Auto sync to Google Sheets if connected
        const currentSettings = await dbService.getSettings();
        if (currentSettings?.googleSheetsSynced && currentSettings?.spreadsheetId) {
          try {
            const apps = await dbService.getDocuments(COLLECTIONS.APPLICATIONS);
            await sheetsService.syncApplications(apps, isDemoMode);
            showToast('Google Sheets Synced', 'New entry backed up to spreadsheet.', 'success');
          } catch (sheetsErr) {
            console.error("Auto sheets sync failed:", sheetsErr);
          }
        }

        addAppForm.reset();
        closeModal('quick-add-modal');
        
        // Refresh dashboard numbers
        await refreshDashboard();
        initNotifications();
      } catch (err) {
        showToast('Saving Failed', err.message, 'error');
      }
    });
  }

  // Bind Manual Sheets Synchronization click
  const syncBtn = document.getElementById('sheets-sync-btn');
  const linkRef = document.getElementById('sheets-link-ref');
  if (syncBtn) {
    syncBtn.addEventListener('click', async () => {
      const icon = syncBtn.querySelector('i');
      if (icon) icon.classList.add('fa-spin'); // spin animation
      syncBtn.disabled = true;
      syncBtn.querySelector('span').textContent = 'Synchronizing...';

      try {
        // Retrieve all applications
        const apps = await dbService.getDocuments(COLLECTIONS.APPLICATIONS);
        
        // Check link state, connect if not set
        const connected = await sheetsService.getConnectionStatus();
        const sheetsSettings = await dbService.getSettings();
        let spreadsheetId = sheetsSettings?.spreadsheetId;

        if (!connected) {
          showToast('Sheets Connection Required', 'Authorizing connection to Google Sheets...', 'info');
          const res = await sheetsService.connectGoogleSheets(isDemoMode);
          spreadsheetId = res.spreadsheetId;
        }

        // Run sync
        await sheetsService.syncApplications(apps, isDemoMode);
        showToast('Synchronized Successfully', `${apps.length} records backed up in Google Sheets.`, 'success');
        
        if (linkRef) {
          linkRef.href = `https://docs.google.com/spreadsheets/d/${spreadsheetId || MOCK_SPREADSHEET_ID}/edit`;
          linkRef.style.display = 'block';
        }
      } catch (err) {
        showToast('Google Sheets Sync Failed', err.message, 'error');
      } finally {
        if (icon) icon.classList.remove('fa-spin');
        syncBtn.disabled = false;
        syncBtn.querySelector('span').textContent = 'Sync Applications';
      }
    });
  }
}

// Bulletproof document loading check
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initDashboard);
} else {
  initDashboard();
}

// Refresh Dashboard Metrics, Graphs, and Tables
async function refreshDashboard() {
  try {
    const apps = await dbService.getDocuments(COLLECTIONS.APPLICATIONS);

    // Calculate metrics count
    const countApplied = apps.filter(a => a.status === 'applied').length;
    const countPending = apps.filter(a => a.status === 'pending').length;
    const countInterview = apps.filter(a => a.status === 'interview').length;
    const countOffers = apps.filter(a => a.status === 'offer').length;

    // Display values
    document.getElementById('count-applied').textContent = countApplied;
    document.getElementById('count-pending').textContent = countPending;
    document.getElementById('count-interview').textContent = countInterview;
    document.getElementById('count-offers').textContent = countOffers;

    // Application funnel progress calculation
    const totalApps = apps.length;
    let interviewRate = 0;
    let offerRate = 0;

    if (totalApps > 0) {
      interviewRate = Math.round((countInterview / totalApps) * 100);
      offerRate = Math.round((countOffers / totalApps) * 100);
    }

    // Helper function for dynamic color coding
    const getRateColor = (rate) => {
      if (rate >= 80) return 'var(--success)';
      if (rate >= 50) return 'var(--warning)';
      return 'var(--danger)';
    };

    const interviewColor = getRateColor(interviewRate);
    const offerColor = getRateColor(offerRate);

    // Set Funnel elements
    const interviewValEl = document.getElementById('interview-rate-val');
    const interviewBarEl = document.getElementById('interview-rate-bar');
    if (interviewValEl) {
      interviewValEl.textContent = `${interviewRate}%`;
      interviewValEl.style.color = interviewColor;
    }
    if (interviewBarEl) {
      interviewBarEl.style.width = `${interviewRate}%`;
      interviewBarEl.style.background = interviewColor;
    }

    const offerValEl = document.getElementById('offer-rate-val');
    const offerBarEl = document.getElementById('offer-rate-bar');
    if (offerValEl) {
      offerValEl.textContent = `${offerRate}%`;
      offerValEl.style.color = offerColor;
    }
    if (offerBarEl) {
      offerBarEl.style.width = `${offerRate}%`;
      offerBarEl.style.background = offerColor;
    }

    // Render Recent Table (5 rows maximum)
    const tableBody = document.querySelector('#recent-applications-table tbody');
    if (!tableBody) return;

    if (apps.length === 0) {
      tableBody.innerHTML = `
        <tr>
          <td colspan="5">
            <div class="empty-state" style="border: none; padding: 24px;">
              <i data-lucide="folder-open" style="width: 32px; height: 32px;"></i>
              <h3>No Applications Yet</h3>
              <p>Log your first job application using the "Log Job" button.</p>
            </div>
          </td>
        </tr>
      `;
      initIcons();
      return;
    }

    // Sort apps by appliedDate descending and select top 5
    const sortedRecent = [...apps]
      .sort((a, b) => new Date(b.appliedDate) - new Date(a.appliedDate))
      .slice(0, 5);

    tableBody.innerHTML = sortedRecent.map(app => `
      <tr>
        <td style="font-weight: 700;">${app.jobTitle}</td>
        <td>${app.companyName}</td>
        <td><span class="kanban-card-source">${app.source}</span></td>
        <td>${new Date(app.appliedDate).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}</td>
        <td><span class="badge badge-${app.status}">${app.status === 'pending' ? 'pending' : app.status}</span></td>
      </tr>
    `).join('');
    
    initIcons();
  } catch (err) {
    console.error("Dashboard refresh error:", err);
    showToast('Dashboard Error', 'Failed to retrieve application metrics.', 'error');
  }
}
