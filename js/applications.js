import { checkAuthGuard, initSidebar, initTheme, initNotifications, initIcons, showToast, openModal, closeModal, setupModals } from './ui.js';
import { dbService, COLLECTIONS } from './db.js';
import { isDemoMode } from './firebase-config.js';
import { onAuthStateChanged } from './auth.js';

// Auth Guard Check
checkAuthGuard();

// State Variables
let applications = [];
let filteredApps = [];
let currentView = 'kanban'; // 'kanban' | 'table'

// Pagination state
let currentPage = 1;
const pageSize = 5;

function initApplications() {
  // Init UI Components
  initSidebar();
  initTheme();
  setupModals();
  initNotifications();
  initIcons();

  // Subscribe to auth changes to safely load applications data
  onAuthStateChanged(async (user) => {
    if (!user) return;
    await loadApplicationsData();
  });

  // Bind View Switches
  const btnKanban = document.getElementById('btn-view-kanban');
  const btnTable = document.getElementById('btn-view-table');
  const viewKanban = document.getElementById('view-kanban-container');
  const viewTable = document.getElementById('view-table-container');

  if (btnKanban && btnTable) {
    btnKanban.addEventListener('click', () => {
      currentView = 'kanban';
      btnKanban.classList.add('active');
      btnTable.classList.remove('active');
      if (viewKanban) viewKanban.style.display = 'grid';
      if (viewTable) viewTable.style.display = 'none';
      renderView();
    });

    btnTable.addEventListener('click', () => {
      currentView = 'table';
      btnTable.classList.add('active');
      btnKanban.classList.remove('active');
      if (viewKanban) viewKanban.style.display = 'none';
      if (viewTable) viewTable.style.display = 'block';
      renderView();
    });
  }

  // Bind Filters change events
  const searchInput = document.getElementById('search-apps');
  const sourceFilter = document.getElementById('filter-source');

  if (searchInput) searchInput.addEventListener('input', runFilters);
  if (sourceFilter) sourceFilter.addEventListener('change', runFilters);

  // Bind Quick Add redirect / action
  const logBtn = document.getElementById('btn-add-app');
  if (logBtn) {
    logBtn.addEventListener('click', () => {
      // Direct user to Dashboard quick add or open a simple modal.
      // To keep it simple, we redirect to Dashboard where they can click Log Job, 
      // or we can reuse the dashboard add form model. Let's reuse the modal!
      // First, check if edit modal can be opened for new application. 
      // For clean UX, let's open the Edit modal in "Add Mode"!
      openAddModal();
    });
  }

  // Bind Edit Form Submit
  const editForm = document.getElementById('edit-app-form');
  if (editForm) {
    editForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      await saveApplicationChanges();
    });
  }

  // Bind Delete button inside Modal
  const deleteBtn = document.getElementById('btn-delete-app');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', async () => {
      const appId = document.getElementById('edit-app-id').value;
      if (!appId) return;

      const confirmed = confirm("Are you sure you want to permanently delete this application log? This action cannot be undone.");
      if (confirmed) {
        try {
          await dbService.deleteDocument(COLLECTIONS.APPLICATIONS, appId);
          showToast('Application Deleted', 'The job log has been permanently removed.', 'info');
          closeModal('edit-app-modal');
          await loadApplicationsData();
        } catch (err) {
          showToast('Deletion Failed', err.message, 'error');
        }
      }
    });
  }

  // Bind CSV Export Action
  const csvBtn = document.getElementById('btn-export-csv');
  if (csvBtn) {
    csvBtn.addEventListener('click', exportToCSV);
  }

  // Bind PDF / Print Export Action
  const printBtn = document.getElementById('btn-print-pdf');
  if (printBtn) {
    printBtn.addEventListener('click', runPrintSummary);
  }

  // Bind Pagination Buttons
  const btnPrev = document.getElementById('pagination-prev');
  const btnNext = document.getElementById('pagination-next');
  if (btnPrev && btnNext) {
    btnPrev.addEventListener('click', () => {
      if (currentPage > 1) {
        currentPage--;
        renderTable();
      }
    });

    btnNext.addEventListener('click', () => {
      const maxPages = Math.ceil(filteredApps.length / pageSize);
      if (currentPage < maxPages) {
        currentPage++;
        renderTable();
      }
    });
  }

  // Setup Kanban Drag and Drop drop-zones
  setupDragAndDropZones();
}

// Bulletproof document loading check
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApplications);
} else {
  initApplications();
}

// Load applications from DB
async function loadApplicationsData() {
  try {
    applications = await dbService.getDocuments(COLLECTIONS.APPLICATIONS);
    runFilters();
  } catch (err) {
    console.error("Failed to load applications:", err);
    showToast('Load Failed', 'Could not query applications tracker.', 'error');
  }
}

// Run searches and source filters
function runFilters() {
  const searchQuery = document.getElementById('search-apps')?.value.toLowerCase() || '';
  const sourceVal = document.getElementById('filter-source')?.value || 'all';

  filteredApps = applications.filter(app => {
    const jobTitle = app.jobTitle || '';
    const companyName = app.companyName || '';
    const location = app.location || '';
    
    const matchesSearch = jobTitle.toLowerCase().includes(searchQuery) ||
                          companyName.toLowerCase().includes(searchQuery) ||
                          location.toLowerCase().includes(searchQuery);
    
    const matchesSource = sourceVal === 'all' || app.source === sourceVal;

    return matchesSearch && matchesSource;
  });

  currentPage = 1; // Reset to page 1
  renderView();
}

// Route rendering based on view
function renderView() {
  if (currentView === 'kanban') {
    renderKanban();
  } else {
    renderTable();
  }
}

// RENDER 1: KANBAN BOARD
function renderKanban() {
  const columns = document.querySelectorAll('.kanban-column');
  
  // Clear lists
  columns.forEach(col => {
    const list = col.querySelector('.kanban-card-list');
    if (list) list.innerHTML = '';
    
    const countBadge = col.querySelector('.kanban-card-count');
    if (countBadge) countBadge.textContent = '0';
  });

  if (filteredApps.length === 0) {
    // Show empty notice
    return;
  }

  filteredApps.forEach(app => {
    const column = document.querySelector(`.kanban-column[data-status="${app.status}"]`);
    if (!column) return;

    const list = column.querySelector('.kanban-card-list');
    const countBadge = column.querySelector('.kanban-card-count');

    if (!list) return;

    // Create Kanban Card Element
    const card = document.createElement('div');
    card.className = 'kanban-card';
    card.setAttribute('draggable', 'true');
    card.setAttribute('data-id', app.id);
    
    // Fill Card content
    const dateFormatted = new Date(app.appliedDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:flex-start;">
        <h4 class="kanban-card-title">${app.jobTitle}</h4>
        <button class="btn-card-edit" style="background:none; border:none; color:var(--text-muted); cursor:pointer; padding:2px;" title="Edit details">
          <i data-lucide="edit-3" style="width:14px; height:14px;"></i>
        </button>
      </div>
      <div class="kanban-card-company">${app.companyName}</div>
      <div class="kanban-card-footer">
        <div class="kanban-card-date">
          <i data-lucide="calendar" style="width:12px;height:12px;"></i>
          <span>${dateFormatted}</span>
        </div>
        <span class="kanban-card-source">${app.source}</span>
      </div>
    `;

    list.appendChild(card);

    // Update Counter Badge
    if (countBadge) {
      countBadge.textContent = parseInt(countBadge.textContent || '0') + 1;
    }

    // Bind edit button
    card.querySelector('.btn-card-edit').addEventListener('click', (e) => {
      e.stopPropagation();
      openEditModal(app.id);
    });

    // Double-click to edit card too
    card.addEventListener('dblclick', () => {
      openEditModal(app.id);
    });

    // Drag events
    card.addEventListener('dragstart', (e) => {
      card.classList.add('dragging');
      e.dataTransfer.setData('text/plain', app.id);
    });

    card.addEventListener('dragend', () => {
      card.classList.remove('dragging');
    });
  });

  initIcons();
}

// SETUP DRAG & DROP columns
function setupDragAndDropZones() {
  const lists = document.querySelectorAll('.kanban-card-list');
  
  lists.forEach(list => {
    const col = list.closest('.kanban-column');
    const status = col.getAttribute('data-status');

    list.addEventListener('dragover', (e) => {
      e.preventDefault();
      list.classList.add('dragover');
    });

    list.addEventListener('dragleave', () => {
      list.classList.remove('dragover');
    });

    list.addEventListener('drop', async (e) => {
      e.preventDefault();
      list.classList.remove('dragover');
      
      const appId = e.dataTransfer.getData('text/plain');
      const app = applications.find(a => a.id === appId);
      
      if (app && app.status !== status) {
        // Collect old status
        const oldStatus = app.status;
        
        // Push status change to application history timeline
        const updatedHistory = [...(app.history || [])];
        updatedHistory.push({
          status: status,
          updatedAt: new Date().toISOString()
        });

        try {
          // Update database
          await dbService.updateDocument(COLLECTIONS.APPLICATIONS, appId, {
            status: status,
            history: updatedHistory
          });

          // Show Toast notification
          showToast('Status Updated', `Moved ${app.jobTitle} to ${status.toUpperCase()}.`, 'success');
          
          // Log a notification record
          await dbService.createDocument(COLLECTIONS.NOTIFICATIONS, {
            title: 'Tracker Status Updated',
            message: `Moved ${app.jobTitle} at ${app.companyName} from ${oldStatus} to ${status}.`,
            type: 'alert',
            read: false,
            timestamp: new Date().toISOString()
          });

          // Google Sheets Auto Sync
          const currentSettings = await dbService.getSettings();
          if (currentSettings?.googleSheetsSynced && currentSettings?.spreadsheetId) {
            try {
              const allApps = await dbService.getDocuments(COLLECTIONS.APPLICATIONS);
              const { sheetsService } = await import('./sheets.js');
              await sheetsService.syncApplications(allApps, isDemoMode);
              showToast('Google Sheets Synced', 'Status sync complete.', 'success');
            } catch (sheetsErr) {
              console.error("Sheets auto-sync error:", sheetsErr);
            }
          }

          // Reload UI and data
          await loadApplicationsData();
        } catch (err) {
          showToast('Update Failed', err.message, 'error');
        }
      }
    });
  });
}

// RENDER 2: TABLE LIST VIEW
function renderTable() {
  const tableBody = document.querySelector('#apps-list-table tbody');
  const paginationStats = document.getElementById('pagination-stats');
  if (!tableBody) return;

  if (filteredApps.length === 0) {
    tableBody.innerHTML = `
      <tr>
        <td colspan="8">
          <div class="empty-state">
            <i data-lucide="folder-open"></i>
            <h3>No applications found</h3>
            <p>Adjust filters or register new entries to show records.</p>
          </div>
        </td>
      </tr>
    `;
    if (paginationStats) paginationStats.textContent = 'Showing 0 applications';
    initIcons();
    return;
  }

  // Calculate slice values
  const totalItems = filteredApps.length;
  const maxPages = Math.ceil(totalItems / pageSize);
  if (currentPage > maxPages) currentPage = maxPages || 1;

  const startIdx = (currentPage - 1) * pageSize;
  const endIdx = Math.min(startIdx + pageSize, totalItems);
  const paginatedList = filteredApps.slice(startIdx, endIdx);

  // Update Stats
  if (paginationStats) {
    paginationStats.textContent = `Showing ${startIdx + 1} to ${endIdx} of ${totalItems} applications`;
  }

  // Populate Table Body
  tableBody.innerHTML = paginatedList.map(app => {
    const dateFormatted = new Date(app.appliedDate).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    return `
      <tr>
        <td style="font-weight: 700;">${app.jobTitle}</td>
        <td>${app.companyName}</td>
        <td>${app.location || '<span style="opacity:0.5;">-</span>'}</td>
        <td>${app.salary || '<span style="opacity:0.5;">-</span>'}</td>
        <td>${dateFormatted}</td>
        <td><span class="kanban-card-source">${app.source}</span></td>
        <td><span class="badge badge-${app.status}">${app.status}</span></td>
        <td>
          <button class="btn btn-secondary btn-table-edit" data-id="${app.id}" style="padding: 4px 8px; font-size: 0.75rem;">
            <i data-lucide="edit-3" style="width:12px;height:12px;"></i> Edit
          </button>
        </td>
      </tr>
    `;
  }).join('');

  initIcons();

  // Bind click buttons inside table rows
  tableBody.querySelectorAll('.btn-table-edit').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id');
      openEditModal(id);
    });
  });

  // Enable/Disable pagination buttons
  const prevBtn = document.getElementById('pagination-prev');
  const nextBtn = document.getElementById('pagination-next');
  if (prevBtn) prevBtn.disabled = currentPage === 1;
  if (nextBtn) nextBtn.disabled = currentPage === maxPages;
}

// OPEN EDIT MODAL AND POPULATE FORM
async function openEditModal(appId) {
  const app = applications.find(a => a.id === appId);
  if (!app) return;

  // Set header
  document.querySelector('#edit-app-modal .modal-title').textContent = 'Edit Application Log';
  
  // Set values
  document.getElementById('edit-app-id').value = app.id;
  document.getElementById('edit-job-title').value = app.jobTitle;
  document.getElementById('edit-company').value = app.companyName;
  document.getElementById('edit-location').value = app.location || '';
  document.getElementById('edit-salary').value = app.salary || '';
  document.getElementById('edit-status').value = app.status;
  document.getElementById('edit-source').value = app.source;
  document.getElementById('edit-job-url').value = app.jobUrl || '';
  document.getElementById('edit-notes').value = app.notes || '';
  document.getElementById('edit-followup-date').value = app.followUpDate ? app.followUpDate.substring(0, 10) : '';

  // Setup Document Tags
  document.getElementById('edit-resume-tag').textContent = app.resumeVersionUsed || 'Default';
  document.getElementById('edit-letter-tag').textContent = app.coverLetterUsed ? 'Yes (Tailored)' : 'None';

  // Render History logs
  const historyList = document.getElementById('edit-history-list');
  if (historyList) {
    if (app.history && app.history.length > 0) {
      historyList.innerHTML = app.history.map(h => `
        <div style="display:flex; justify-content:space-between; border-bottom: 1px dashed var(--border-color); padding: 4px 0;">
          <span style="font-weight:600; text-transform:uppercase; color:var(--primary);">${h.status}</span>
          <span style="color:var(--text-muted);">${new Date(h.updatedAt).toLocaleString()}</span>
        </div>
      `).join('');
    } else {
      historyList.innerHTML = `<span style="color:var(--text-muted);">No history transitions recorded.</span>`;
    }
  }

  // Show delete button
  const delBtn = document.getElementById('btn-delete-app');
  if (delBtn) delBtn.style.display = 'block';

  openModal('edit-app-modal');
}

// OPEN ADD APPLICATION MODAL
function openAddModal() {
  // Clear modal values
  document.querySelector('#edit-app-modal .modal-title').textContent = 'Log Job Application';
  document.getElementById('edit-app-id').value = '';
  document.getElementById('edit-job-title').value = '';
  document.getElementById('edit-company').value = '';
  document.getElementById('edit-location').value = '';
  document.getElementById('edit-salary').value = '';
  document.getElementById('edit-status').value = 'applied';
  document.getElementById('edit-source').value = 'LinkedIn';
  document.getElementById('edit-job-url').value = '';
  document.getElementById('edit-notes').value = '';
  document.getElementById('edit-followup-date').value = '';

  document.getElementById('edit-resume-tag').textContent = 'Resume_General.pdf';
  document.getElementById('edit-letter-tag').textContent = 'None';

  const historyList = document.getElementById('edit-history-list');
  if (historyList) historyList.innerHTML = `<span style="color:var(--text-muted);">History initiates upon saving.</span>`;

  // Hide delete button for new ones
  const delBtn = document.getElementById('btn-delete-app');
  if (delBtn) delBtn.style.display = 'none';

  openModal('edit-app-modal');
}

// SAVE MODAL CHANGES (UPDATES OR ADDS)
async function saveApplicationChanges() {
  const appId = document.getElementById('edit-app-id').value;
  
  const formData = {
    jobTitle: document.getElementById('edit-job-title').value.trim(),
    companyName: document.getElementById('edit-company').value.trim(),
    location: document.getElementById('edit-location').value.trim(),
    salary: document.getElementById('edit-salary').value.trim(),
    status: document.getElementById('edit-status').value,
    source: document.getElementById('edit-source').value,
    jobUrl: document.getElementById('edit-job-url').value.trim(),
    notes: document.getElementById('edit-notes').value.trim(),
    followUpDate: document.getElementById('edit-followup-date').value ? new Date(document.getElementById('edit-followup-date').value).toISOString() : null
  };

  try {
    if (appId) {
      // Find current app state
      const app = applications.find(a => a.id === appId);
      const isStatusChanged = app.status !== formData.status;
      
      const finalHistory = [...(app.history || [])];
      if (isStatusChanged) {
        finalHistory.push({
          status: formData.status,
          updatedAt: new Date().toISOString()
        });
      }

      await dbService.updateDocument(COLLECTIONS.APPLICATIONS, appId, {
        ...formData,
        history: finalHistory
      });
      showToast('Changes Saved', 'Application details updated successfully.', 'success');
    } else {
      // Create new application record
      const newApp = {
        ...formData,
        appliedDate: new Date().toISOString(),
        history: [{ status: formData.status, updatedAt: new Date().toISOString() }],
        resumeVersionUsed: 'Resume_General.pdf',
        coverLetterUsed: ''
      };
      await dbService.createDocument(COLLECTIONS.APPLICATIONS, newApp);
      showToast('Logged Successfully', 'New job entry recorded.', 'success');
    }

    // Google Sheets Auto Sync
    const currentSettings = await dbService.getSettings();
    if (currentSettings?.googleSheetsSynced && currentSettings?.spreadsheetId) {
      try {
        const apps = await dbService.getDocuments(COLLECTIONS.APPLICATIONS);
        const { sheetsService } = await import('./sheets.js');
        await sheetsService.syncApplications(apps, isDemoMode);
        showToast('Google Sheets Synced', 'Spreadsheet synced automatically.', 'success');
      } catch (sheetsErr) {
        console.error("Sheets auto-sync error:", sheetsErr);
      }
    }

    closeModal('edit-app-modal');
    await loadApplicationsData();
  } catch (err) {
    showToast('Save Failed', err.message, 'error');
  }
}

// EXPORT TO CSV
function exportToCSV() {
  if (applications.length === 0) {
    showToast('Export Empty', 'No application records available to export.', 'warning');
    return;
  }

  const headers = ['ID', 'Job Title', 'Company', 'Location', 'Salary', 'Source', 'Status', 'Date Applied', 'Follow-up Date', 'Notes'];
  const rows = applications.map(app => [
    app.id,
    `"${app.jobTitle.replace(/"/g, '""')}"`,
    `"${app.companyName.replace(/"/g, '""')}"`,
    `"${(app.location || '').replace(/"/g, '""')}"`,
    `"${(app.salary || '').replace(/"/g, '""')}"`,
    app.source,
    app.status,
    app.appliedDate.substring(0, 10),
    app.followUpDate ? app.followUpDate.substring(0, 10) : '',
    `"${(app.notes || '').replace(/"/g, '""').replace(/\n/g, ' ')}"`
  ]);

  const csvContent = "data:text/csv;charset=utf-8," 
    + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');

  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", `JobPilot_Applications_Export_${new Date().toISOString().substring(0,10)}.csv`);
  document.body.appendChild(link); // Required for FF

  link.click();
  document.body.removeChild(link);
  showToast('CSV Exported', 'Downloaded applications logs.', 'success');
}

// PRINT / PDF SUMMARY EXPORT
function runPrintSummary() {
  const target = document.getElementById('print-rows-target');
  const dateEl = document.getElementById('print-date');
  if (!target) return;

  dateEl.textContent = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });

  if (applications.length === 0) {
    target.innerHTML = `<p style="text-align: center; color: #64748b; padding: 40px; font-style: italic;">No job application records to print.</p>`;
  } else {
    // Calculate stats
    const total = applications.length;
    const applied = applications.filter(a => a.status === 'applied').length;
    const pending = applications.filter(a => a.status === 'pending').length;
    const interview = applications.filter(a => a.status === 'interview').length;
    const offer = applications.filter(a => a.status === 'offer').length;
    const rejected = applications.filter(a => a.status === 'rejected').length;

    // Status styling maps
    const statusColors = {
      applied: { bg: '#eff6ff', border: '#bfdbfe', text: '#1d4ed8' },
      pending: { bg: '#fffbeb', border: '#fde68a', text: '#b45309' },
      interview: { bg: '#faf5ff', border: '#e9d5ff', text: '#6d28d9' },
      offer: { bg: '#f0fdf4', border: '#bbf7d0', text: '#15803d' },
      rejected: { bg: '#fef2f2', border: '#fecaca', text: '#b91c1c' }
    };

    const statsHeaderHtml = `
      <div style="display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; margin-bottom: 25px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; font-family: inherit;">
        <div style="text-align: center; border-right: 1px solid #e2e8f0; padding: 4px 0;">
          <div style="font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; letter-spacing: 0.05em;">Total</div>
          <div style="font-size: 20px; font-weight: 800; color: #0f172a; margin-top: 2px;">${total}</div>
        </div>
        <div style="text-align: center; border-right: 1px solid #e2e8f0; padding: 4px 0;">
          <div style="font-size: 10px; text-transform: uppercase; color: #2563eb; font-weight: 700; letter-spacing: 0.05em;">Applied</div>
          <div style="font-size: 20px; font-weight: 800; color: #2563eb; margin-top: 2px;">${applied}</div>
        </div>
        <div style="text-align: center; border-right: 1px solid #e2e8f0; padding: 4px 0;">
          <div style="font-size: 10px; text-transform: uppercase; color: #d97706; font-weight: 700; letter-spacing: 0.05em;">Pending</div>
          <div style="font-size: 20px; font-weight: 800; color: #d97706; margin-top: 2px;">${pending}</div>
        </div>
        <div style="text-align: center; border-right: 1px solid #e2e8f0; padding: 4px 0;">
          <div style="font-size: 10px; text-transform: uppercase; color: #7c3aed; font-weight: 700; letter-spacing: 0.05em;">Interview</div>
          <div style="font-size: 20px; font-weight: 800; color: #7c3aed; margin-top: 2px;">${interview}</div>
        </div>
        <div style="text-align: center; border-right: 1px solid #e2e8f0; padding: 4px 0;">
          <div style="font-size: 10px; text-transform: uppercase; color: #16a34a; font-weight: 700; letter-spacing: 0.05em;">Offers</div>
          <div style="font-size: 20px; font-weight: 800; color: #16a34a; margin-top: 2px;">${offer}</div>
        </div>
        <div style="text-align: center; padding: 4px 0;">
          <div style="font-size: 10px; text-transform: uppercase; color: #dc2626; font-weight: 700; letter-spacing: 0.05em;">Rejected</div>
          <div style="font-size: 20px; font-weight: 800; color: #dc2626; margin-top: 2px;">${rejected}</div>
        </div>
      </div>
    `;

    const rowsHtml = applications.map(app => {
      const colors = statusColors[app.status] || { bg: '#f1f5f9', border: '#cbd5e1', text: '#334155' };
      const dateFormatted = new Date(app.appliedDate).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
      return `
        <div style="border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; margin-bottom: 12px; page-break-inside: avoid; background-color: #ffffff; font-family: inherit;">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 6px;">
            <div>
              <h3 style="margin: 0; font-size: 14px; color: #0f172a; font-weight: 700;">${app.jobTitle}</h3>
              <div style="font-size: 12px; color: #7c3aed; font-weight: 600; margin-top: 1px;">${app.companyName}</div>
            </div>
            <span style="font-size: 9px; font-weight: 700; text-transform: uppercase; padding: 3px 6px; border-radius: 4px; background-color: ${colors.bg}; border: 1px solid ${colors.border}; color: ${colors.text}; letter-spacing: 0.05em;">
              ${app.status}
            </span>
          </div>
          <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; font-size: 11px; color: #475569; border-top: 1px solid #f1f5f9; padding-top: 6px; margin-top: 6px;">
            <div><strong>Applied:</strong> ${dateFormatted}</div>
            <div><strong>Source:</strong> ${app.source}</div>
            <div><strong>Location:</strong> ${app.location || 'Remote'}</div>
          </div>
          <div style="font-size: 11px; color: #475569; margin-top: 4px;">
            <strong>Salary Range:</strong> ${app.salary || 'Competitive'}
          </div>
          ${app.notes ? `
            <div style="margin-top: 8px; padding: 8px; background-color: #f8fafc; border-left: 3px solid #cbd5e1; font-size: 11px; color: #334155; font-style: italic; border-radius: 0 4px 4px 0;">
              <strong>Notes:</strong> ${app.notes}
            </div>
          ` : ''}
        </div>
      `;
    }).join('');

    target.innerHTML = statsHeaderHtml + rowsHtml;
  }

  // Print Command
  window.print();
}
