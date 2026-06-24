import { checkAuthGuard, initSidebar, initTheme, initNotifications, initIcons, showToast } from './ui.js';
import { dbService, COLLECTIONS } from './db.js';
import { onAuthStateChanged } from './auth.js';
import { isDemoMode } from './firebase-config.js';
import { sheetsService } from './sheets.js';

// Auth Guard Check
checkAuthGuard();

// Agent Simulation Global State
let agentRunning = false;
let currentJobIndex = 0;
let jobsList = [];
let scannedToday = 0;
let appliedToday = 0;
let autoDailyLimit = 200;

function initAutoApply() {
  // Init UI Components
  initSidebar();
  initTheme();
  initNotifications();
  initIcons();

  const platformsList = ['linkedin', 'naukri', 'indeed', 'github', 'portfolio', 'twitter'];

  function getFullUrl(platform) {
    const prefix = document.getElementById(`aa-prefix-${platform}`);
    const slug = document.getElementById(`aa-url-${platform}`);
    if (!prefix || !slug) return '';
    const s = slug.value.trim();
    return s ? (prefix.value + s) : '';
  }

  function splitUrl(platform, fullUrl) {
    const prefix = document.getElementById(`aa-prefix-${platform}`);
    const slug = document.getElementById(`aa-url-${platform}`);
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

  // Chip toggles UI listeners
  document.querySelectorAll('#aa-platform-chips .platform-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const p = chip.dataset.platform;
      chip.classList.toggle('active');
      const field = document.getElementById(`aa-field-${p}`);
      if (field) {
        field.classList.toggle('visible', chip.classList.contains('active'));
        if (chip.classList.contains('active')) {
          setTimeout(() => field.querySelector('.url-slug-input')?.focus(), 50);
        }
      }
    });
  });

  const sheetUrlEl = document.getElementById('auto-sheet-url');
  const sheetForm = document.getElementById('auto-apply-sheet-form');
  const createSheetBtn = document.getElementById('btn-create-sheet');

  const dailyLimitInput = document.getElementById('auto-daily-limit');
  const limitValSpan = document.getElementById('auto-limit-val');
  const schedulerToggle = document.getElementById('auto-scheduler-toggle');
  const schedulerTimeInput = document.getElementById('auto-scheduler-time');

  const startBtn = document.getElementById('btn-agent-start');
  const pauseBtn = document.getElementById('btn-agent-pause');
  const clearLogsBtn = document.getElementById('btn-agent-clear');
  const schedulerRunNowBtn = document.getElementById('btn-scheduler-run-now');

  const linkedinEmailEl = document.getElementById('linkedin-email');
  const linkedinPassEl = document.getElementById('linkedin-password');
  const naukriEmailEl = document.getElementById('naukri-email');
  const naukriPassEl = document.getElementById('naukri-password');
  const indeedEmailEl = document.getElementById('indeed-email');
  const indeedPassEl = document.getElementById('indeed-password');
  const credentialsForm = document.getElementById('auto-apply-credentials-form');

  const fulltimeCheckbox = document.getElementById('job-type-fulltime');
  const parttimeCheckbox = document.getElementById('job-type-parttime');
  const internshipCheckbox = document.getElementById('job-type-internship');
  const schedulerTimezoneSelect = document.getElementById('auto-scheduler-timezone');

  const linkedinActiveCheckbox = document.getElementById('board-enabled-linkedin');
  const naukriActiveCheckbox = document.getElementById('board-enabled-naukri');
  const indeedActiveCheckbox = document.getElementById('board-enabled-indeed');

  const linkedinContainer = document.getElementById('linkedin-inputs-container');
  const naukriContainer = document.getElementById('naukri-inputs-container');
  const indeedContainer = document.getElementById('indeed-inputs-container');

  // 1. Job Board Configurations & Social Profile Links Saving
  if (credentialsForm) {
    credentialsForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const linkedinEmail = linkedinEmailEl ? linkedinEmailEl.value.trim() : '';
      const linkedinPassword = linkedinPassEl ? linkedinPassEl.value : '';
      const naukriEmail = naukriEmailEl ? naukriEmailEl.value.trim() : '';
      const naukriPassword = naukriPassEl ? naukriPassEl.value : '';
      const indeedEmail = indeedEmailEl ? indeedEmailEl.value.trim() : '';
      const indeedPassword = indeedPassEl ? indeedPassEl.value : '';

      const linkedinActive = linkedinActiveCheckbox ? linkedinActiveCheckbox.checked : true;
      const naukriActive = naukriActiveCheckbox ? naukriActiveCheckbox.checked : true;
      const indeedActive = indeedActiveCheckbox ? indeedActiveCheckbox.checked : true;

      const socialLinks = {};
      platformsList.forEach(p => {
        socialLinks[p] = getFullUrl(p);
      });

      try {
        await dbService.updateSettings({
          socialLinks,
          jobBoardCredentials: {
            linkedin: { email: linkedinEmail, password: linkedinPassword, active: linkedinActive },
            naukri: { email: naukriEmail, password: naukriPassword, active: naukriActive },
            indeed: { email: indeedEmail, password: indeedPassword, active: indeedActive }
          }
        });
        showToast('Settings Saved', 'Job board configurations and profile links updated.', 'success');
      } catch (err) {
        showToast('Save Failed', err.message, 'error');
      }
    });
  }

  // 1.6 Job Board Active toggle change listeners to show/hide credentials
  if (linkedinActiveCheckbox && linkedinContainer) {
    linkedinActiveCheckbox.addEventListener('change', () => {
      toggleBoardInputs(linkedinActiveCheckbox, linkedinContainer);
    });
  }

  if (naukriActiveCheckbox && naukriContainer) {
    naukriActiveCheckbox.addEventListener('change', () => {
      toggleBoardInputs(naukriActiveCheckbox, naukriContainer);
    });
  }

  if (indeedActiveCheckbox && indeedContainer) {
    indeedActiveCheckbox.addEventListener('change', () => {
      toggleBoardInputs(indeedActiveCheckbox, indeedContainer);
    });
  }

  // 2. Google Sheets Configuration - Manual Attach
  if (sheetForm) {
    sheetForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const url = sheetUrlEl ? sheetUrlEl.value.trim() : '';
      let sheetId = '';
      
      if (url) {
        const match = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
        sheetId = match ? match[1] : url; // extract ID or fallback to raw input
      }

      if (!sheetId) {
        showToast('Invalid URL', 'Please enter a valid Google Spreadsheet URL or ID.', 'warning');
        return;
      }

      try {
        await dbService.updateSettings({
          googleSheetsSynced: true,
          spreadsheetId: sheetId
        });
        showToast('Sheet Attached', 'Google Spreadsheet link attached successfully.', 'success');
        updateSheetsUI(true, sheetId);
      } catch (err) {
        showToast('Attach Failed', err.message, 'error');
      }
    });
  }

  // 3. Google Sheets - Generate & Sync New Sheet
  if (createSheetBtn) {
    createSheetBtn.addEventListener('click', async () => {
      createSheetBtn.disabled = true;
      const originalText = createSheetBtn.innerHTML;
      createSheetBtn.textContent = 'Generating spreadsheet...';

      try {
        const res = await sheetsService.connectGoogleSheets(isDemoMode);
        if (res.success && res.spreadsheetId) {
          showToast('Google Sheet Created', 'Initializing spreadsheet headers...', 'info');

          // Sync current applications list to spreadsheet
          const apps = await dbService.getDocuments(COLLECTIONS.APPLICATIONS);
          await sheetsService.syncApplications(apps, isDemoMode);

          showToast('Sheets Connected', 'New spreadsheet generated and synced successfully.', 'success');
          
          if (sheetUrlEl) {
            sheetUrlEl.value = `https://docs.google.com/spreadsheets/d/${res.spreadsheetId}/edit`;
          }
          updateSheetsUI(true, res.spreadsheetId);
        }
      } catch (err) {
        showToast('Generation Failed', err.message, 'error');
      } finally {
        createSheetBtn.disabled = false;
        createSheetBtn.innerHTML = originalText;
        initIcons();
      }
    });
  }

  // 4. Daily Limit Slider listeners
  if (dailyLimitInput) {
    dailyLimitInput.addEventListener('input', () => {
      const val = dailyLimitInput.value;
      if (limitValSpan) limitValSpan.textContent = `${val} / day`;
      const statsLimitEl = document.getElementById('stats-limit-count');
      if (statsLimitEl) statsLimitEl.textContent = val;
    });

    dailyLimitInput.addEventListener('change', async () => {
      const val = parseInt(dailyLimitInput.value, 10);
      autoDailyLimit = val;
      try {
        await dbService.updateSettings({ autoDailyLimit: val });
        showToast('Limit Updated', `Daily crawler limit set to ${val} jobs.`, 'success');
      } catch (err) {
        showToast('Update Failed', err.message, 'error');
      }
    });
  }

  // 5. Scheduler Toggle listener
  if (schedulerToggle) {
    schedulerToggle.addEventListener('change', async () => {
      const enabled = schedulerToggle.checked;
      try {
        await dbService.updateSettings({ autoApplyEnabled: enabled });
        showToast(
          'Scheduler Updated',
          enabled ? 'Daily auto-apply scheduled runs enabled.' : 'Daily scheduler deactivated.',
          'success'
        );
        if (enabled) {
          appendTerminalLog('Scheduler switch toggled ON. Queuing background crawl...', 'success');
          startAgent();
        } else {
          appendTerminalLog('Scheduler switch toggled OFF. Suspended background operations.', 'warning');
          stopAgent();
        }
      } catch (err) {
        showToast('Update Failed', err.message, 'error');
      }
    });
  }

  if (schedulerTimeInput) {
    schedulerTimeInput.addEventListener('change', async () => {
      const timeVal = schedulerTimeInput.value;
      const tzVal = schedulerTimezoneSelect ? schedulerTimezoneSelect.value : 'UTC';
      try {
        await dbService.updateSettings({ autoApplyTime: timeVal });
        showToast('Schedule Updated', `Daily crawler scheduled for ${timeVal} ${tzVal}.`, 'success');
        updateSchedulerDescription(timeVal, tzVal);
      } catch (err) {
        showToast('Update Failed', err.message, 'error');
      }
    });
  }

  if (schedulerTimezoneSelect) {
    schedulerTimezoneSelect.addEventListener('change', async () => {
      const tzVal = schedulerTimezoneSelect.value;
      const timeVal = schedulerTimeInput ? schedulerTimeInput.value : '00:00';
      try {
        await dbService.updateSettings({ autoApplyTimezone: tzVal });
        showToast('Timezone Updated', `Daily crawler schedule timezone set to ${tzVal}.`, 'success');
        updateSchedulerDescription(timeVal, tzVal);
      } catch (err) {
        showToast('Update Failed', err.message, 'error');
      }
    });
  }

  // 5.5 Target Job Types Checkbox listeners
  const saveJobTypes = async () => {
    const fulltime = fulltimeCheckbox ? fulltimeCheckbox.checked : true;
    const parttime = parttimeCheckbox ? parttimeCheckbox.checked : true;
    const internship = internshipCheckbox ? internshipCheckbox.checked : true;
    try {
      await dbService.updateSettings({
        targetJobTypes: { fulltime, parttime, internship }
      });
      showToast('Preferences Updated', 'Target job types updated.', 'success');
    } catch (err) {
      showToast('Update Failed', err.message, 'error');
    }
  };

  if (fulltimeCheckbox) fulltimeCheckbox.addEventListener('change', saveJobTypes);
  if (parttimeCheckbox) parttimeCheckbox.addEventListener('change', saveJobTypes);
  if (internshipCheckbox) internshipCheckbox.addEventListener('change', saveJobTypes);

  // 6. Live Agent Console Control Buttons
  if (startBtn) {
    startBtn.addEventListener('click', () => {
      startAgent();
    });
  }

  if (schedulerRunNowBtn) {
    schedulerRunNowBtn.addEventListener('click', () => {
      startAgent();
    });
  }

  if (pauseBtn) {
    pauseBtn.addEventListener('click', () => {
      stopAgent();
      appendTerminalLog('Agent execution paused by user.', 'warning');
    });
  }

  if (clearLogsBtn) {
    clearLogsBtn.addEventListener('click', () => {
      const terminalScreen = document.getElementById('terminal-screen');
      if (terminalScreen) {
        terminalScreen.innerHTML = `
          <div style="color: #6a9f5c; font-style: italic;">// JobPilot AI Agent Terminal Version 1.0.0</div>
          <div style="color: #6a9f5c; font-style: italic;">// Connection secure. Ready to scan open positions.</div>
          <div class="terminal-line" style="margin-top: 8px;">&gt; click "Start Agent Run" to initialize.</div>
        `;
      }
    });
  }

  // 7. Subscribe to Auth changes to prefill configurations
  onAuthStateChanged(async (user) => {
    if (!user) return;

    try {
      const settings = await dbService.getSettings();
      if (settings) {
        // Profiles
        if (settings.socialLinks) {
          const chipsContainer = document.getElementById('aa-platform-chips');
          if (chipsContainer) {
            chipsContainer.querySelectorAll('.platform-chip').forEach(c => c.classList.remove('active'));
          }
          platformsList.forEach(p => {
            const field = document.getElementById(`aa-field-${p}`);
            if (field) field.classList.remove('visible');
          });

          Object.entries(settings.socialLinks).forEach(([platform, url]) => {
            if (!url) return;
            const chip = document.querySelector(`#aa-platform-chips .platform-chip[data-platform="${platform}"]`);
            if (chip) chip.classList.add('active');
            const field = document.getElementById(`aa-field-${platform}`);
            if (field) {
              field.classList.add('visible');
              splitUrl(platform, url);
            }
          });
        }

        // Job Board Credentials
        if (settings.jobBoardCredentials) {
          if (linkedinEmailEl) linkedinEmailEl.value = settings.jobBoardCredentials.linkedin?.email || '';
          if (linkedinPassEl) linkedinPassEl.value = settings.jobBoardCredentials.linkedin?.password || '';
          if (naukriEmailEl) naukriEmailEl.value = settings.jobBoardCredentials.naukri?.email || '';
          if (naukriPassEl) naukriPassEl.value = settings.jobBoardCredentials.naukri?.password || '';
          if (indeedEmailEl) indeedEmailEl.value = settings.jobBoardCredentials.indeed?.email || '';
          if (indeedPassEl) indeedPassEl.value = settings.jobBoardCredentials.indeed?.password || '';

          if (linkedinActiveCheckbox) linkedinActiveCheckbox.checked = settings.jobBoardCredentials.linkedin?.active !== false;
          if (naukriActiveCheckbox) naukriActiveCheckbox.checked = settings.jobBoardCredentials.naukri?.active !== false;
          if (indeedActiveCheckbox) indeedActiveCheckbox.checked = settings.jobBoardCredentials.indeed?.active !== false;
        } else {
          if (linkedinActiveCheckbox) linkedinActiveCheckbox.checked = true;
          if (naukriActiveCheckbox) naukriActiveCheckbox.checked = true;
          if (indeedActiveCheckbox) indeedActiveCheckbox.checked = true;
        }

        // Toggle container visibility based on active checks
        toggleBoardInputs(linkedinActiveCheckbox, linkedinContainer);
        toggleBoardInputs(naukriActiveCheckbox, naukriContainer);
        toggleBoardInputs(indeedActiveCheckbox, indeedContainer);

        // Target Job Types checkboxes
        if (settings.targetJobTypes) {
          if (fulltimeCheckbox) fulltimeCheckbox.checked = settings.targetJobTypes.fulltime !== false;
          if (parttimeCheckbox) parttimeCheckbox.checked = settings.targetJobTypes.parttime !== false;
          if (internshipCheckbox) internshipCheckbox.checked = settings.targetJobTypes.internship !== false;
        } else {
          if (fulltimeCheckbox) fulltimeCheckbox.checked = true;
          if (parttimeCheckbox) parttimeCheckbox.checked = true;
          if (internshipCheckbox) internshipCheckbox.checked = true;
        }

        // Google Sheet
        if (sheetUrlEl && settings.spreadsheetId) {
          sheetUrlEl.value = `https://docs.google.com/spreadsheets/d/${settings.spreadsheetId}/edit`;
        }
        updateSheetsUI(settings.googleSheetsSynced && settings.spreadsheetId, settings.spreadsheetId);

        // Daily configuration slider
        if (dailyLimitInput) {
          dailyLimitInput.value = settings.autoDailyLimit || 200;
          autoDailyLimit = settings.autoDailyLimit || 200;
        }
        if (limitValSpan) limitValSpan.textContent = `${autoDailyLimit} / day`;

        // Scheduler Checkbox and Time
        if (schedulerToggle) {
          schedulerToggle.checked = !!settings.autoApplyEnabled;
          const runTime = settings.autoApplyTime || '00:00';
          const runTimezone = settings.autoApplyTimezone || 'UTC';
          if (schedulerTimeInput) schedulerTimeInput.value = runTime;
          if (schedulerTimezoneSelect) schedulerTimezoneSelect.value = runTimezone;
          updateSchedulerDescription(runTime, runTimezone);
          
          if (settings.autoApplyEnabled && !agentRunning) {
            setTimeout(() => {
              if (settings.autoApplyEnabled && !agentRunning) {
                appendTerminalLog(`Active schedule detected for ${runTime} ${runTimezone}. Initializing crawl run...`, 'info');
                startAgent();
              }
            }, 1200);
          }
        }

        // Statistics
        scannedToday = settings.autoApplyStats?.scannedToday || 0;
        appliedToday = settings.autoApplyStats?.appliedToday || 0;
        updateStatsUI();
      }
    } catch (err) {
      console.error("Failed to load settings in auto apply:", err);
    }
  });
}

// Bulletproof document loading check
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAutoApply);
} else {
  initAutoApply();
}

// Update scheduler description dynamically
function updateSchedulerDescription(timeVal, tzVal = 'UTC') {
  const desc = document.getElementById('scheduler-desc');
  if (desc) {
    desc.textContent = `Automatically runs matching jobs check at ${timeVal || '00:00'} ${tzVal} daily.`;
  }
}

// Toggle job board credentials fields display based on active checkbox
function toggleBoardInputs(checkbox, container) {
  if (!checkbox || !container) return;
  if (checkbox.checked) {
    container.style.display = 'block';
  } else {
    container.style.display = 'none';
  }
}

// Update Google Sheets connected indicator state
function updateSheetsUI(connected, spreadsheetId) {
  const badge = document.getElementById('sheets-connection-badge');
  const viewLink = document.getElementById('auto-sheet-view-link');
  if (connected && spreadsheetId) {
    if (badge) badge.style.display = 'flex';
    if (viewLink) {
      viewLink.href = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
    }
  } else {
    if (badge) badge.style.display = 'none';
  }
}

// Update counters display
function updateStatsUI() {
  const scannedEl = document.getElementById('stats-scanned-count');
  const appliedEl = document.getElementById('stats-applied-count');
  const limitEl = document.getElementById('stats-limit-count');

  if (scannedEl) scannedEl.textContent = scannedToday;
  if (appliedEl) appliedEl.textContent = appliedToday;
  if (limitEl) limitEl.textContent = autoDailyLimit;
}

// Start Simulated Agent Loop
function startAgent() {
  if (agentRunning) return;
  agentRunning = true;

  const startBtn = document.getElementById('btn-agent-start');
  const pauseBtn = document.getElementById('btn-agent-pause');
  const schedulerRunNowBtn = document.getElementById('btn-scheduler-run-now');

  if (startBtn) {
    startBtn.disabled = true;
    const btnSpan = startBtn.querySelector('span');
    if (btnSpan) btnSpan.textContent = 'Agent Running...';
  }
  if (schedulerRunNowBtn) {
    schedulerRunNowBtn.disabled = true;
    const btnSpan = schedulerRunNowBtn.querySelector('span');
    if (btnSpan) btnSpan.textContent = 'Running...';
  }
  if (pauseBtn) pauseBtn.disabled = false;

  appendTerminalLog('Initializing JobPilot AI Agent run cycle...', 'info');
  
  // Launch simulation step
  setTimeout(runSimulationStep, 1000);
}

// Run single job evaluation
async function runSimulationStep() {
  if (!agentRunning) return;

  // 1. Fetch available jobs from database
  if (jobsList.length === 0) {
    try {
      jobsList = await dbService.getDocuments(COLLECTIONS.JOBS);
    } catch (err) {
      appendTerminalLog(`Firebase query failed: ${err.message}`, 'warning');
      appendTerminalLog('Falling back to local storage mock jobs database to run simulation...', 'info');
      const localJobs = localStorage.getItem('jobpilot_db_jobs');
      if (localJobs) {
        jobsList = JSON.parse(localJobs);
      } else {
        appendTerminalLog('[Error] No local jobs registry found to fallback to. Agent suspended.', 'error');
        stopAgent();
        return;
      }
    }
  }

  if (jobsList.length === 0) {
    appendTerminalLog('No jobs found in registry to scan. Agent idling.', 'warning');
    stopAgent();
    return;
  }

  // Check Daily limit guard
  if (appliedToday >= autoDailyLimit) {
    appendTerminalLog(`Daily application limit reached (${autoDailyLimit}). Run complete.`, 'warning');
    stopAgent();
    return;
  }

  // Wrap index range
  if (currentJobIndex >= jobsList.length) {
    appendTerminalLog('All available database positions analyzed. Restarting check index...', 'info');
    currentJobIndex = 0;
  }

  const job = jobsList[currentJobIndex];
  currentJobIndex++;

  appendTerminalLog(`Scanned position: "${job.title}" at ${job.company} (${job.location})`, 'info');

  // Simulate evaluation processing
  setTimeout(async () => {
    if (!agentRunning) return;

    // Load settings for filter checks
    const settings = await dbService.getSettings() || {};
    const targetTypes = settings.targetJobTypes || { fulltime: true, parttime: true, internship: true };

    const titleLower = job.title.toLowerCase();
    const descLower = (job.description || '').toLowerCase();
    const isInternship = titleLower.includes('intern') || descLower.includes('internship') || titleLower.includes('internship');
    const isParttime = titleLower.includes('part') || descLower.includes('part-time') || titleLower.includes('parttime');
    const isFulltime = !isInternship && !isParttime;

    let shouldSkip = false;
    let skipReason = '';

    if (isInternship && targetTypes.internship === false) {
      shouldSkip = true;
      skipReason = 'Internships are filtered out by target job options.';
    } else if (isParttime && targetTypes.parttime === false) {
      shouldSkip = true;
      skipReason = 'Part-time positions are filtered out by target job options.';
    } else if (isFulltime && targetTypes.fulltime === false) {
      shouldSkip = true;
      skipReason = 'Full-time positions are filtered out by target job options.';
    }

    if (shouldSkip) {
      appendTerminalLog(`Filtered position "${job.title}": ${skipReason}`, 'warning');
      scannedToday++;
      updateStatsUI();
      try {
        await dbService.updateSettings({
          autoApplyStats: { scannedToday, appliedToday }
        });
      } catch (err) {
        console.error(err);
      }
      scheduleNextStep();
      return;
    }

    // Simulate match qualification logic
    const skillsMatch = Math.floor(Math.random() * 40) + 60; // range 60% - 100%
    appendTerminalLog(`Calculating profile credentials match score: ${skillsMatch}%`, 'info');

    setTimeout(async () => {
      if (!agentRunning) return;

      scannedToday++;
      updateStatsUI();

      if (skillsMatch >= 80) {
        appendTerminalLog(`Match score above threshold! Initializing Quick Apply autofill...`, 'success');

        setTimeout(async () => {
          if (!agentRunning) return;

          // Check Job Board Access credentials
          const settings = await dbService.getSettings() || {};
          const source = job.source || 'Other';
          let hasAccess = true;

          if (source.toLowerCase() === 'naukri') {
            const isActive = settings.jobBoardCredentials?.naukri?.active !== false;
            if (!isActive) {
              appendTerminalLog('Naukri integration is set to Inactive. Skipping apply.', 'warning');
              hasAccess = false;
            } else {
              appendTerminalLog('Verifying Naukri credentials...', 'info');
              const userEmail = settings.jobBoardCredentials?.naukri?.email;
              const userPass = settings.jobBoardCredentials?.naukri?.password;
              if (!userEmail || !userPass) {
                appendTerminalLog('[Error] Naukri credentials missing in Job Board Access settings! Skipping apply.', 'error');
                hasAccess = false;
              } else {
                appendTerminalLog(`Logged into Naukri secure session as ${userEmail}.`, 'success');
              }
            }
          } else if (source.toLowerCase() === 'indeed') {
            const isActive = settings.jobBoardCredentials?.indeed?.active !== false;
            if (!isActive) {
              appendTerminalLog('Indeed integration is set to Inactive. Skipping apply.', 'warning');
              hasAccess = false;
            } else {
              appendTerminalLog('Verifying Indeed credentials...', 'info');
              const userEmail = settings.jobBoardCredentials?.indeed?.email;
              const userPass = settings.jobBoardCredentials?.indeed?.password;
              if (!userEmail || !userPass) {
                appendTerminalLog('[Error] Indeed credentials missing in Job Board Access settings! Skipping apply.', 'error');
                hasAccess = false;
              } else {
                appendTerminalLog(`Logged into Indeed secure session as ${userEmail}.`, 'success');
              }
            }
          } else if (source.toLowerCase() === 'linkedin') {
            const isActive = settings.jobBoardCredentials?.linkedin?.active !== false;
            if (!isActive) {
              appendTerminalLog('LinkedIn integration is set to Inactive. Skipping apply.', 'warning');
              hasAccess = false;
            } else {
              appendTerminalLog('Verifying LinkedIn credentials...', 'info');
              const userEmail = settings.jobBoardCredentials?.linkedin?.email;
              const userPass = settings.jobBoardCredentials?.linkedin?.password;
              if (!userEmail || !userPass) {
                appendTerminalLog('[Error] LinkedIn credentials missing in Job Board Access settings! Skipping apply.', 'error');
                hasAccess = false;
              } else {
                appendTerminalLog(`Logged into LinkedIn secure session as ${userEmail}.`, 'success');
                const link = settings.socialLinks?.linkedin;
                if (link) {
                  appendTerminalLog(`Attached LinkedIn profile: ${link}.`, 'success');
                }
              }
            }
          }

          if (!hasAccess) {
            // Save metrics scanned anyway
            try {
              await dbService.updateSettings({
                autoApplyStats: { scannedToday, appliedToday }
              });
            } catch (err) {
              console.error(err);
            }
            scheduleNextStep();
            return;
          }

          // Prepare application record
          const newApp = {
            jobTitle: job.title,
            companyName: job.company,
            location: job.location,
            salary: job.salary || 'Competitive',
            status: 'applied',
            source: job.source || 'BotCrawler',
            jobUrl: '',
            notes: `Auto-applied by JobPilot AI Agent. Skills Match score: ${skillsMatch}%.`,
            appliedDate: new Date().toISOString(),
            history: [{ status: 'applied', updatedAt: new Date().toISOString() }],
            followUpDate: null,
            resumeVersionUsed: 'Resume_General.pdf',
            coverLetterUsed: 'CoverLetter_AutoDraft.txt'
          };

          try {
            // Write database application document
            await dbService.createDocument(COLLECTIONS.APPLICATIONS, newApp);

            // Add notification alert
            await dbService.createDocument(COLLECTIONS.NOTIFICATIONS, {
              title: 'Auto-Apply Successful',
              message: `AI Agent successfully auto-applied to ${job.title} at ${job.company}.`,
              type: 'alert',
              read: false,
              timestamp: new Date().toISOString()
            });

            // Sync to Google Sheets if connected
            const settings = await dbService.getSettings();
            if (settings?.googleSheetsSynced && settings?.spreadsheetId) {
              const apps = await dbService.getDocuments(COLLECTIONS.APPLICATIONS);
              await sheetsService.syncApplications(apps, isDemoMode);
              appendTerminalLog(`Google Sheets Log: Added synced row for "${job.title}" at ${job.company}.`, 'success');
            }

            appliedToday++;
            updateStatsUI();

            // Persist metrics settings
            await dbService.updateSettings({
              autoApplyStats: { scannedToday, appliedToday }
            });

            appendTerminalLog(`Successfully submitted job application to ${job.company}!`, 'success');
          } catch (err) {
            appendTerminalLog(`Application failed: ${err.message}`, 'error');
          }

          // Cool-down before checking the next job
          scheduleNextStep();
        }, 1200);

      } else {
        appendTerminalLog(`Credentials fit score (${skillsMatch}%) is below target threshold (80%). Skipping.`, 'warning');
        
        try {
          await dbService.updateSettings({
            autoApplyStats: { scannedToday, appliedToday }
          });
        } catch (err) {
          console.error(err);
        }

        // Cool-down before checking the next job
        scheduleNextStep();
      }
    }, 1200);
  }, 1000);
}

// Cool down active delay to mimic human behavior and avoid rate limits
function scheduleNextStep() {
  if (!agentRunning) return;
  appendTerminalLog('Cool-down active. Sleeping for 3 seconds...', 'info');
  setTimeout(() => {
    if (agentRunning) {
      runSimulationStep();
    }
  }, 3000);
}

// Pause/Stop Agent execution loop
function stopAgent() {
  agentRunning = false;

  const startBtn = document.getElementById('btn-agent-start');
  const pauseBtn = document.getElementById('btn-agent-pause');
  const schedulerRunNowBtn = document.getElementById('btn-scheduler-run-now');

  if (startBtn) {
    startBtn.disabled = false;
    const btnSpan = startBtn.querySelector('span');
    if (btnSpan) btnSpan.textContent = 'Start Agent Run';
  }
  if (schedulerRunNowBtn) {
    schedulerRunNowBtn.disabled = false;
    const btnSpan = schedulerRunNowBtn.querySelector('span');
    if (btnSpan) btnSpan.textContent = 'Run Now';
  }
  if (pauseBtn) pauseBtn.disabled = true;
}

// Write line with timestamp to the glow console screen
function appendTerminalLog(message, type = 'info') {
  const terminalScreen = document.getElementById('terminal-screen');
  if (!terminalScreen) return;

  const timestamp = new Date().toLocaleTimeString();
  const line = document.createElement('div');
  line.className = `terminal-line ${type}`;
  line.innerHTML = `<span style="color: #6a9f5c;">[${timestamp}]</span> &gt; ${message}`;

  terminalScreen.appendChild(line);
  terminalScreen.scrollTop = terminalScreen.scrollHeight;
}
