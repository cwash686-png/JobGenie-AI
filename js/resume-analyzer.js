import { checkAuthGuard, initSidebar, initTheme, initNotifications, initIcons, showToast } from './ui.js';
import { dbService } from './db.js';
import { analyzeResume } from './ai.js';
import { onAuthStateChanged } from './auth.js';

// Auth Guard Check
checkAuthGuard();

function initResumeAnalyzer() {
  // Init UI Components
  initSidebar();
  initTheme();
  initNotifications();
  initIcons();

  const uploadBox = document.getElementById('resume-drag-drop');
  const fileInput = document.getElementById('resume-file-input');
  const runAuditBtn = document.getElementById('btn-run-ats-audit');
  const pasteResumeText = document.getElementById('ats-resume-text');

  // Bind Resume Upload box click
  if (uploadBox && fileInput) {
    uploadBox.addEventListener('click', () => fileInput.click());
    
    fileInput.addEventListener('change', async () => {
      if (fileInput.files.length === 0) return;
      const file = fileInput.files[0];
      await processMockResumeUpload(file);
    });

    // Simple drag drop visual effects
    uploadBox.addEventListener('dragover', (e) => {
      e.preventDefault();
      uploadBox.style.borderColor = 'var(--primary)';
    });

    uploadBox.addEventListener('dragleave', () => {
      uploadBox.style.borderColor = 'var(--border-color)';
    });

    uploadBox.addEventListener('drop', async (e) => {
      e.preventDefault();
      uploadBox.style.borderColor = 'var(--border-color)';
      if (e.dataTransfer.files.length > 0) {
        const file = e.dataTransfer.files[0];
        await processMockResumeUpload(file);
      }
    });
  }

  // Bind ATS Audit trigger
  if (runAuditBtn) {
    runAuditBtn.addEventListener('click', async () => {
      const resumeText = pasteResumeText.value.trim();
      const jobDesc = document.getElementById('ats-job-desc').value.trim();

      if (!resumeText || !jobDesc) {
        showToast('Fields Required', 'Please provide both resume text and target job details.', 'warning');
        return;
      }

      const icon = runAuditBtn.querySelector('i');
      const span = runAuditBtn.querySelector('span');

      if (icon) icon.classList.add('fa-spin');
      runAuditBtn.disabled = true;
      span.textContent = 'Auditing Compatibility...';

      try {
        const results = await analyzeResume(resumeText, jobDesc);
        
        // Show panel
        const panel = document.getElementById('ats-audit-results');
        if (panel) panel.style.display = 'flex';

        // Draw progress scores
        animateCircularProgress('progress-ats', 'val-ats', results.atsScore);
        animateCircularProgress('progress-match', 'val-match', results.matchScore);

        // Populate skills found
        const extractedEl = document.getElementById('audit-skills-extracted');
        if (extractedEl) {
          extractedEl.innerHTML = results.extractedSkills.map(s => `
            <span class="badge badge-offer">${s}</span>
          `).join('');
        }

        // Populate missing skills
        const missingEl = document.getElementById('audit-skills-missing');
        if (missingEl) {
          missingEl.innerHTML = results.missingSkills.length > 0
            ? results.missingSkills.map(s => `<span class="badge badge-rejected">${s}</span>`).join('')
            : '<span style="font-size:0.8rem;color:var(--success);">None! Match is complete.</span>';
        }

        // Populate suggestions
        const suggestionsEl = document.getElementById('audit-suggestions-list');
        if (suggestionsEl) {
          suggestionsEl.innerHTML = results.suggestions.map(s => `<li>${s}</li>`).join('');
        }

        // Store resume summary into settings profile to prefill future cover letters
        await dbService.updateSettings({ resumeSummary: resumeText.substring(0, 1000) });

        showToast('Audit Complete', 'ATS compatibility matching calculated.', 'success');
        initIcons();
      } catch (err) {
        showToast('Audit Failed', err.message, 'error');
      } finally {
        if (icon) icon.classList.remove('fa-spin');
        runAuditBtn.disabled = false;
        span.textContent = 'Run ATS Audit';
      }
    });
  }

  // Subscribe to auth changes to safely fetch settings and load resume details
  onAuthStateChanged(async (user) => {
    if (!user) return;

    try {
      const settings = await dbService.getSettings();
      if (settings) {
        // Render resumes list
        renderResumesList(settings.resumes || []);

        // Prefill resume summary text
        if (pasteResumeText && settings.resumeSummary) {
          pasteResumeText.value = settings.resumeSummary;
        }
      }
    } catch (err) {
      console.error("Failed to load settings in resume analyzer page:", err);
      renderResumesList([]);
    }
  });
}

// Bulletproof document loading check
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initResumeAnalyzer);
} else {
  initResumeAnalyzer();
}

// Process Resume Mock Upload
async function processMockResumeUpload(file) {
  showToast('Parsing File', `Uploading and extracting fields from ${file.name}...`, 'info');
  
  // Simulated file upload extraction delay
  await new Promise(resolve => setTimeout(resolve, 1500));

  try {
    const currentSettings = await dbService.getSettings() || {};
    const resumesList = [...(currentSettings.resumes || [])];
    
    // Add mock metadata details
    const newResume = {
      name: file.name,
      uploadedAt: new Date().toISOString(),
      fileSize: `${Math.round(file.size / 1024)} KB`
    };

    resumesList.push(newResume);
    const updated = await dbService.updateSettings({ resumes: resumesList });
    
    showToast('Upload Complete', `${file.name} saved. Run ATS audit below to parse text details.`, 'success');
    renderResumesList(updated.resumes);
  } catch (err) {
    showToast('Upload Failed', err.message, 'error');
  }
}

// Render uploaded resumes
function renderResumesList(resumes) {
  const container = document.getElementById('resume-variant-rows');
  if (!container) return;

  if (resumes.length === 0) {
    container.innerHTML = `
      <div style="font-size:0.8rem;color:var(--text-muted);font-style:italic;">No resume variants uploaded. Use the card above to load files.</div>
    `;
    return;
  }

  container.innerHTML = resumes.map((r, index) => `
    <div class="resume-list-item">
      <div style="display:flex; align-items:center; gap:12px;">
        <i data-lucide="file-text" style="color:var(--primary);width:20px;height:20px;"></i>
        <div>
          <div style="font-size:0.85rem; font-weight:700;">${r.name}</div>
          <div style="font-size:0.7rem; color:var(--text-muted);">Uploaded: ${new Date(r.uploadedAt).toLocaleDateString()} | Size: ${r.fileSize || 'N/A'}</div>
        </div>
      </div>
      <button class="btn btn-icon btn-secondary btn-delete-resume" data-index="${index}" style="width:28px;height:28px;" title="Delete file">
        <i data-lucide="trash" style="width:14px;height:14px;color:var(--danger);"></i>
      </button>
    </div>
  `).join('');

  initIcons();

  // Bind delete resume actions
  container.querySelectorAll('.btn-delete-resume').forEach(btn => {
    btn.addEventListener('click', async () => {
      const index = parseInt(btn.getAttribute('data-index'));
      const confirmed = confirm("Are you sure you want to remove this resume version?");
      if (confirmed) {
        try {
          const currentSettings = await dbService.getSettings() || {};
          const list = [...(currentSettings.resumes || [])];
          list.splice(index, 1);
          
          const updated = await dbService.updateSettings({ resumes: list });
          showToast('Resume Deleted', 'File variant removed from profile settings.', 'info');
          renderResumesList(updated.resumes);
        } catch (err) {
          showToast('Deletion Failed', err.message, 'error');
        }
      }
    });
  });
}

// Helper: Circular progress drawing
function animateCircularProgress(elementId, valueId, targetValue) {
  const element = document.getElementById(elementId);
  const textVal = document.getElementById(valueId);
  if (!element || !textVal) return;

  let currentVal = 0;
  const step = () => {
    if (currentVal <= targetValue) {
      let colorVar = 'var(--danger)';
      if (currentVal >= 80) {
        colorVar = 'var(--success)';
      } else if (currentVal >= 50) {
        colorVar = 'var(--warning)';
      }

      element.style.background = `conic-gradient(${colorVar} ${currentVal * 3.6}deg, var(--bg-surface-soft) 0deg)`;
      textVal.textContent = `${currentVal}%`;
      textVal.style.color = colorVar;

      currentVal++;
      requestAnimationFrame(step);
    }
  };
  requestAnimationFrame(step);
}
