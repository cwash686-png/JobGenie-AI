import { checkAuthGuard, initSidebar, initTheme, initNotifications, initIcons, showToast } from './ui.js';
import { dbService, COLLECTIONS } from './db.js';
import { onAuthStateChanged } from './auth.js';

// Auth Guard Check
checkAuthGuard();

// Chart instances (to allow destroying before re-renders)
let chartTimeline = null;
let chartSources = null;
let chartFunnel = null;

function initAnalyticsPage() {
  // Init UI Components
  initSidebar();
  initTheme();
  initNotifications();
  initIcons();

  // Subscribe to auth changes to safely load and render charts
  onAuthStateChanged(async (user) => {
    if (!user) return;
    await renderAnalytics();
  });

  // Re-render charts on theme change for optimal color contrast
  const themeToggle = document.querySelector('.theme-toggle-btn');
  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      // Re-trigger graphs after theme token shift animation completes
      setTimeout(renderAnalytics, 300);
    });
  }
}

// Bulletproof document loading check
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAnalyticsPage);
} else {
  initAnalyticsPage();
}


async function renderAnalytics() {
  try {
    const apps = await dbService.getDocuments(COLLECTIONS.APPLICATIONS);

    // Compute metrics
    const totalApps = apps.length;
    const countApplied = apps.filter(a => a.status === 'applied').length;
    const countPending = apps.filter(a => a.status === 'pending').length;
    const countInterview = apps.filter(a => a.status === 'interview').length;
    const countOffers = apps.filter(a => a.status === 'offer').length;
    const countRejected = apps.filter(a => a.status === 'rejected').length;

    // Fill metrics panels
    document.getElementById('stat-total-apps').textContent = totalApps;
    
    // Helper function for dynamic color coding
    const getRateColor = (rate) => {
      if (rate >= 80) return 'var(--success)';
      if (rate >= 50) return 'var(--warning)';
      return 'var(--danger)';
    };

    let conversionRate = 0;
    if (totalApps > 0) {
      conversionRate = Math.round((countOffers / totalApps) * 100);
    }
    const conversionEl = document.getElementById('stat-conversion-rate');
    if (conversionEl) {
      conversionEl.textContent = `${conversionRate}%`;
      conversionEl.style.color = getRateColor(conversionRate);
    }

    let interviewSuccess = 0;
    if (totalApps > 0) {
      interviewSuccess = Math.round((countInterview / totalApps) * 100);
    }
    const interviewEl = document.getElementById('stat-interview-success');
    if (interviewEl) {
      interviewEl.textContent = `${interviewSuccess}%`;
      interviewEl.style.color = getRateColor(interviewSuccess);
    }

    // Compute top source
    const sourcesMap = {};
    apps.forEach(a => {
      sourcesMap[a.source] = (sourcesMap[a.source] || 0) + 1;
    });

    let topSource = '-';
    let maxCount = 0;
    Object.entries(sourcesMap).forEach(([source, count]) => {
      if (count > maxCount) {
        maxCount = count;
        topSource = source;
      }
    });
    document.getElementById('stat-top-source').textContent = topSource;

    // RENDER GRAPHS
    renderTimelineChart(apps);
    renderSourcesChart(sourcesMap);
    renderFunnelChart(totalApps, countApplied, countPending, countInterview, countOffers);
  } catch (err) {
    console.error("Analytics rendering failed:", err);
    showToast('Analytics Error', 'Failed to compile metrics visualization.', 'error');
  }
}

// 1. Line Chart: Daily Application Volume
function renderTimelineChart(apps) {
  const ctx = document.getElementById('chart-timeline');
  if (!ctx) return;

  if (chartTimeline) chartTimeline.destroy();

  // Get date range (last 10 days)
  const labels = [];
  const countsMap = {};
  
  for (let i = 9; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const dateStr = d.toISOString().substring(0, 10);
    const labelStr = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    labels.push(labelStr);
    countsMap[dateStr] = 0;
  }

  // Populate data
  apps.forEach(app => {
    const appDate = app.appliedDate.substring(0, 10);
    if (countsMap[appDate] !== undefined) {
      countsMap[appDate]++;
    }
  });

  const datasetValues = Object.values(countsMap);

  // Get color styles from CSS Variables
  const primaryColor = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim() || '#7c3aed';

  chartTimeline = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Applications Logged',
        data: datasetValues,
        borderColor: primaryColor,
        backgroundColor: 'rgba(124, 58, 237, 0.15)',
        borderWidth: 3,
        tension: 0.3,
        fill: true,
        pointBackgroundColor: primaryColor,
        pointHoverRadius: 7
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false }
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: { stepSize: 1 }
        }
      }
    }
  });
}

// 2. Doughnut Chart: Distribution by Job Source
function renderSourcesChart(sourcesMap) {
  const ctx = document.getElementById('chart-sources');
  if (!ctx) return;

  if (chartSources) chartSources.destroy();

  const labels = Object.keys(sourcesMap);
  const data = Object.values(sourcesMap);

  if (labels.length === 0) {
    labels.push('No Data');
    data.push(1);
  }

  chartSources = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor: [
          '#4f46e5', // Indigo
          '#10b981', // Emerald
          '#f59e0b', // Amber
          '#ef4444', // Red
          '#06b6d4', // Cyan
          '#8b5cf6'  // Violet
        ],
        borderWidth: 2,
        borderColor: getComputedStyle(document.documentElement).getPropertyValue('--bg-surface').trim()
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            boxWidth: 12,
            font: { size: 11 }
          }
        }
      },
      cutout: '65%'
    }
  });
}

// 3. Bar Chart: Progression Pipeline Funnel
function renderFunnelChart(total, applied, pending, interview, offer) {
  const ctx = document.getElementById('chart-funnel');
  if (!ctx) return;

  if (chartFunnel) chartFunnel.destroy();

  // Funnel stages values
  const labels = ['Total Logged', 'Reviewed / Applied', 'Interviews Scheduled', 'Offers Received'];
  const values = [
    total,
    total - pending,
    interview,
    offer
  ];

  const barColor = getComputedStyle(document.documentElement).getPropertyValue('--primary-light').trim() || 'rgba(124, 58, 237, 0.2)';
  const hoverBarColor = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim() || '#7c3aed';

  chartFunnel = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        data: values,
        backgroundColor: [
          'rgba(79, 70, 229, 0.7)',
          'rgba(6, 182, 212, 0.7)',
          'rgba(139, 92, 246, 0.7)',
          'rgba(16, 185, 129, 0.7)'
        ],
        borderRadius: 6,
        barThickness: 32
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      indexAxis: 'y', // Horizontal bars
      plugins: {
        legend: { display: false }
      },
      scales: {
        x: {
          beginAtZero: true,
          ticks: { stepSize: 1 }
        }
      }
    }
  });
}
