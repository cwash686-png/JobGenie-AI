import { db, isDemoMode } from './firebase-config.js';
import { getCurrentUser } from './auth.js';

// Runtime flag: set to true when Firestore returns permission errors.
// Once set, ALL reads/writes use localStorage so the app stays fully functional
// without needing Firestore rules to be deployed yet.
let firestoreBlocked = false;

function useLocal() {
  return isDemoMode || firestoreBlocked;
}

function handleFirestoreError(err, operation = 'operation') {
  const msg = err?.message?.toLowerCase() || '';
  if (!firestoreBlocked && (msg.includes('permission') || msg.includes('insufficient') || msg.includes('denied'))) {
    firestoreBlocked = true;
    console.warn(
      `%c⚠️ JobGenie: Firestore rules not yet deployed — switching to localStorage mode.\n` +
      `To enable cloud sync, publish your rules at:\n` +
      `https://console.firebase.google.com/project/jobgenine-ai/firestore/rules`,
      'color:#f59e0b;font-weight:600;'
    );
  }
}

const DB_PREFIX = 'jobpilot_db_';
const COLLECTIONS = {
  APPLICATIONS: 'applications',
  JOBS: 'jobs',
  SAVED_JOBS: 'savedJobs',
  NOTIFICATIONS: 'notifications',
  USER_SETTINGS: 'user_settings'
};

// Seed Mock Data helper
function initializeMockData() {
  const checkKey = `${DB_PREFIX}initialized`;
  if (localStorage.getItem(checkKey)) return;

  const demoUserId = 'demo-uid-default';

  // Seed Jobs (for Job Discovery Panel)
  const mockJobs = [
    {
      id: 'job-1',
      title: 'Frontend Engineer (React)',
      company: 'InnovateTech',
      location: 'Bangalore, India',
      type: 'Remote',
      salary: '₹12,00,000 - ₹18,00,000',
      experience: '2-4 Years',
      description: 'We are looking for a Senior Frontend Developer with deep knowledge of React, Redux, and modern CSS frameworks like Tailwind. You will build user-facing products with millions of daily active users.',
      skillsRequired: ['React', 'JavaScript', 'CSS3', 'HTML5', 'Redux', 'TypeScript'],
      source: 'LinkedIn',
      postedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString()
    },
    {
      id: 'job-2',
      title: 'UI/UX Designer',
      company: 'CreativeSaaS',
      location: 'San Francisco, CA',
      type: 'Hybrid',
      salary: '$110,000 - $140,000',
      experience: '3+ Years',
      description: 'Join our design system team. You will craft high fidelity mockups, wireframes, user research pipelines, and collaborate directly with engineers to build accessible, beautiful user interfaces.',
      skillsRequired: ['Figma', 'User Research', 'Wireframing', 'Prototyping', 'Design Systems'],
      source: 'Indeed',
      postedAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString()
    },
    {
      id: 'job-3',
      title: 'Full Stack Developer',
      company: 'SprintFinance',
      location: 'Mumbai, India',
      type: 'On-site',
      salary: '₹15,00,000 - ₹22,00,000',
      experience: '4-6 Years',
      description: 'Build secure APIs and web tools for our financial dashboard. Stack: Node.js, Express, Postgres, React. Experience in financial security or payment integrations is a big plus.',
      skillsRequired: ['Node.js', 'React', 'PostgreSQL', 'Express', 'APIs', 'Docker'],
      source: 'Naukri',
      postedAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString()
    },
    {
      id: 'job-4',
      title: 'Data Analyst',
      company: 'InsightCorp',
      location: 'Remote',
      type: 'Remote',
      salary: '$80,000 - $100,000',
      experience: '1-3 Years',
      description: 'Help us translate raw product analytics into business growth. Work with SQL, Tableau, and Python daily. Strong communication skills are needed to explain insights to stakeholders.',
      skillsRequired: ['SQL', 'Tableau', 'Python', 'Excel', 'Data Visualization'],
      source: 'LinkedIn',
      postedAt: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString()
    },
    {
      id: 'job-5',
      title: 'QA Engineer',
      company: 'BugFree Solutions',
      location: 'New Delhi, India',
      type: 'Hybrid',
      salary: '₹6,00,000 - ₹9,00,000',
      experience: '2+ Years',
      description: 'Lead manual and automated testing runs across our mobile and web builds. Write comprehensive selenium scripts, check responsive alignment, and log bug reports.',
      skillsRequired: ['Selenium', 'Manual Testing', 'QA Automation', 'Postman', 'Jira'],
      source: 'Naukri',
      postedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString()
    },
    {
      id: 'job-6',
      title: 'Product Manager',
      company: 'AppScale Inc',
      location: 'New York, NY',
      type: 'On-site',
      salary: '$130,000 - $160,000',
      experience: '5+ Years',
      description: 'Own the roadmap for our developer experience platform. Coordinate with developer advocates, product designers, and lead developers to deploy APIs.',
      skillsRequired: ['Agile', 'Product Roadmap', 'User Stories', 'Analytics', 'Scrum'],
      source: 'Indeed',
      postedAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
    },
    {
      id: 'job-7',
      title: 'Junior Front-End Developer',
      company: 'WebStart',
      location: 'Remote',
      type: 'Remote',
      salary: '₹4,00,000 - ₹6,00,000',
      experience: '0-2 Years',
      description: 'Great entry-level opportunity for self-taught developers or recent graduates. Tech stack: HTML, CSS, JavaScript, Tailwind, Vite. You will assist in landing page builds and feature bugs.',
      skillsRequired: ['HTML5', 'CSS3', 'JavaScript', 'Git', 'Tailwind'],
      source: 'LinkedIn',
      postedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString()
    }
  ];
  localStorage.setItem(`${DB_PREFIX}${COLLECTIONS.JOBS}`, JSON.stringify(mockJobs));

  // Seed Applications (distributed over the last 12 days for nice charts)
  const baseTime = Date.now();
  const mockApplications = [
    {
      id: 'app-1',
      userId: demoUserId,
      jobTitle: 'Frontend Developer',
      companyName: 'InnovateTech',
      location: 'Bangalore, India',
      salary: '₹12,00,000',
      jobUrl: 'https://linkedin.com/jobs/example1',
      source: 'LinkedIn',
      status: 'interview',
      appliedDate: new Date(baseTime - 8 * 24 * 60 * 60 * 1000).toISOString(),
      followUpDate: new Date(baseTime + 2 * 24 * 60 * 60 * 1000).toISOString(),
      notes: 'Initial HR screening completed. Technical round scheduled for tomorrow morning.',
      resumeVersionUsed: 'Resume_Frontend_2026.pdf',
      coverLetterUsed: 'Cover_Letter_InnovateTech.pdf',
      history: [
        { status: 'applied', updatedAt: new Date(baseTime - 8 * 24 * 60 * 60 * 1000).toISOString() },
        { status: 'pending', updatedAt: new Date(baseTime - 7 * 24 * 60 * 60 * 1000).toISOString() },
        { status: 'interview', updatedAt: new Date(baseTime - 4 * 24 * 60 * 60 * 1000).toISOString() }
      ],
      updatedAt: new Date(baseTime - 4 * 24 * 60 * 60 * 1000).toISOString()
    },
    {
      id: 'app-2',
      userId: demoUserId,
      jobTitle: 'UI/UX Designer',
      companyName: 'CreativeSaaS',
      location: 'San Francisco, CA',
      salary: '$120,000',
      jobUrl: 'https://indeed.com/jobs/example2',
      source: 'Indeed',
      status: 'pending',
      appliedDate: new Date(baseTime - 5 * 24 * 60 * 60 * 1000).toISOString(),
      followUpDate: null,
      notes: 'Submitted resume and portfolio link. Waiting for HR call.',
      resumeVersionUsed: 'Designer_Portfolio_2026.pdf',
      coverLetterUsed: '',
      history: [
        { status: 'applied', updatedAt: new Date(baseTime - 5 * 24 * 60 * 60 * 1000).toISOString() },
        { status: 'pending', updatedAt: new Date(baseTime - 4 * 24 * 60 * 60 * 1000).toISOString() }
      ],
      updatedAt: new Date(baseTime - 4 * 24 * 60 * 60 * 1000).toISOString()
    },
    {
      id: 'app-3',
      userId: demoUserId,
      jobTitle: 'Software Developer Intern',
      companyName: 'TechGiant',
      location: 'Remote',
      salary: '$40 / hour',
      jobUrl: 'https://linkedin.com/jobs/example3',
      source: 'LinkedIn',
      status: 'applied',
      appliedDate: new Date(baseTime - 2 * 24 * 60 * 60 * 1000).toISOString(),
      followUpDate: null,
      notes: 'Quick apply sent. Reached out to recruiter on LinkedIn.',
      resumeVersionUsed: 'Resume_General.pdf',
      coverLetterUsed: 'Cover_TechGiant.pdf',
      history: [
        { status: 'applied', updatedAt: new Date(baseTime - 2 * 24 * 60 * 60 * 1000).toISOString() }
      ],
      updatedAt: new Date(baseTime - 2 * 24 * 60 * 60 * 1000).toISOString()
    },
    {
      id: 'app-4',
      userId: demoUserId,
      jobTitle: 'Full Stack Engineer',
      companyName: 'StripeInc',
      location: 'Remote',
      salary: '$150,000',
      jobUrl: 'https://stripe.com/careers/example4',
      source: 'Referral',
      status: 'rejected',
      appliedDate: new Date(baseTime - 12 * 24 * 60 * 60 * 1000).toISOString(),
      followUpDate: null,
      notes: 'Thank you for your interest, but we are looking for more backend experience.',
      resumeVersionUsed: 'Fullstack_Resume_v2.pdf',
      coverLetterUsed: 'Stripe_Cover_Letter.pdf',
      history: [
        { status: 'applied', updatedAt: new Date(baseTime - 12 * 24 * 60 * 60 * 1000).toISOString() },
        { status: 'interview', updatedAt: new Date(baseTime - 9 * 24 * 60 * 60 * 1000).toISOString() },
        { status: 'rejected', updatedAt: new Date(baseTime - 6 * 24 * 60 * 60 * 1000).toISOString() }
      ],
      updatedAt: new Date(baseTime - 6 * 24 * 60 * 60 * 1000).toISOString()
    },
    {
      id: 'app-5',
      userId: demoUserId,
      jobTitle: 'Junior Developer',
      companyName: 'StartUpX',
      location: 'Hyderabad, India',
      salary: '₹8,00,000',
      jobUrl: 'https://naukri.com/jobs/example5',
      source: 'Naukri',
      status: 'offer',
      appliedDate: new Date(baseTime - 11 * 24 * 60 * 60 * 1000).toISOString(),
      followUpDate: null,
      notes: 'Received official offer letter! Rs. 8 LPA. Reviewing terms.',
      resumeVersionUsed: 'Resume_Frontend_2026.pdf',
      coverLetterUsed: '',
      history: [
        { status: 'applied', updatedAt: new Date(baseTime - 11 * 24 * 60 * 60 * 1000).toISOString() },
        { status: 'pending', updatedAt: new Date(baseTime - 10 * 24 * 60 * 60 * 1000).toISOString() },
        { status: 'interview', updatedAt: new Date(baseTime - 6 * 24 * 60 * 60 * 1000).toISOString() },
        { status: 'offer', updatedAt: new Date(baseTime - 2 * 24 * 60 * 60 * 1000).toISOString() }
      ],
      updatedAt: new Date(baseTime - 2 * 24 * 60 * 60 * 1000).toISOString()
    },
    {
      id: 'app-6',
      userId: demoUserId,
      jobTitle: 'React Developer',
      companyName: 'Fintech Hub',
      location: 'London, UK',
      salary: '£65,000',
      jobUrl: 'https://glassdoor.com/jobs/example6',
      source: 'Glassdoor',
      status: 'interview',
      appliedDate: new Date(baseTime - 6 * 24 * 60 * 60 * 1000).toISOString(),
      followUpDate: new Date(baseTime + 4 * 24 * 60 * 60 * 1000).toISOString(),
      notes: 'Completed live coding round. System design round next week.',
      resumeVersionUsed: 'Resume_Frontend_2026.pdf',
      coverLetterUsed: 'Cover_FintechHub.pdf',
      history: [
        { status: 'applied', updatedAt: new Date(baseTime - 6 * 24 * 60 * 60 * 1000).toISOString() },
        { status: 'interview', updatedAt: new Date(baseTime - 3 * 24 * 60 * 60 * 1000).toISOString() }
      ],
      updatedAt: new Date(baseTime - 3 * 24 * 60 * 60 * 1000).toISOString()
    }
  ];
  localStorage.setItem(`${DB_PREFIX}${COLLECTIONS.APPLICATIONS}`, JSON.stringify(mockApplications));

  // Seed Notifications
  const mockNotifications = [
    {
      id: 'notif-1',
      userId: demoUserId,
      title: 'Interview Reminder',
      message: 'InnovateTech Frontend round tomorrow at 10:00 AM.',
      type: 'reminder',
      read: false,
      timestamp: new Date(baseTime - 1 * 60 * 60 * 1000).toISOString()
    },
    {
      id: 'notif-2',
      userId: demoUserId,
      title: 'Follow-up Needed',
      message: 'Review application status for CreativeSaaS UI/UX Designer role.',
      type: 'alert',
      read: false,
      timestamp: new Date(baseTime - 5 * 60 * 60 * 1000).toISOString()
    },
    {
      id: 'notif-3',
      userId: demoUserId,
      title: 'Offer Received 🎉',
      message: 'StartUpX sent you an offer! Check your email.',
      type: 'reminder',
      read: true,
      timestamp: new Date(baseTime - 2 * 24 * 60 * 60 * 1000).toISOString()
    }
  ];
  localStorage.setItem(`${DB_PREFIX}${COLLECTIONS.NOTIFICATIONS}`, JSON.stringify(mockNotifications));

  // Seed Saved Jobs
  const mockSavedJobs = [
    {
      id: 'saved-1',
      userId: demoUserId,
      jobId: 'job-4',
      savedAt: new Date(baseTime - 1 * 24 * 60 * 60 * 1000).toISOString(),
      jobData: mockJobs[3] // Data Analyst
    }
  ];
  localStorage.setItem(`${DB_PREFIX}${COLLECTIONS.SAVED_JOBS}`, JSON.stringify(mockSavedJobs));

  localStorage.setItem(checkKey, 'true');
  console.log("Mock Local Database initialized and seeded.");
}

// Automatically invoke mock seeding in demo mode
if (isDemoMode) {
  initializeMockData();
}

// DB SERVICE METHODS
export const dbService = {
  // Read elements helper
  async getDocuments(collectionName, filters = [], orderByField = null, orderDir = 'desc', limitVal = null) {
    const user = getCurrentUser();
    if (!user) return [];

    if (useLocal()) {
      let data = JSON.parse(localStorage.getItem(`${DB_PREFIX}${collectionName}`) || '[]');
      
      // Filter by userId if column exists
      if (collectionName !== COLLECTIONS.JOBS) {
        data = data.filter(doc => doc.userId === user.uid);
      }

      // Apply custom filters: format [field, operator, value]
      filters.forEach(([field, op, val]) => {
        data = data.filter(doc => {
          if (op === '==') return doc[field] === val;
          if (op === '!=') return doc[field] !== val;
          if (op === 'array-contains') return Array.isArray(doc[field]) && doc[field].includes(val);
          return true;
        });
      });

      // Apply sorting
      if (orderByField) {
        data.sort((a, b) => {
          let aVal = a[orderByField] || '';
          let bVal = b[orderByField] || '';
          
          if (typeof aVal === 'string') {
            return orderDir === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
          }
          return orderDir === 'asc' ? aVal - bVal : bVal - aVal;
        });
      }

      // Apply limit
      if (limitVal) {
        data = data.slice(0, limitVal);
      }

      return data;
    } else {
      // Real Firebase Firestore query
      try {
        const { collection, query, where, orderBy, limit, getDocs } = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
        let q = collection(db, collectionName);
        
        const firestoreFilters = [];
        if (collectionName !== COLLECTIONS.JOBS) {
          firestoreFilters.push(where('userId', '==', user.uid));
        }
        
        filters.forEach(([field, op, val]) => {
          firestoreFilters.push(where(field, op, val));
        });

        if (orderByField) {
          firestoreFilters.push(orderBy(orderByField, orderDir));
        }

        if (limitVal) {
          firestoreFilters.push(limit(limitVal));
        }

        const fbQuery = query(q, ...firestoreFilters);
        const querySnapshot = await getDocs(fbQuery);
        const docs = [];
        querySnapshot.forEach(doc => {
          docs.push({ id: doc.id, ...doc.data() });
        });

        // Auto-seed empty production database for Applications to show immediate functionality
        if (collectionName === COLLECTIONS.APPLICATIONS && docs.length === 0 && filters.length === 0) {
          console.log("Empty Firestore applications collection. Seeding initial items...");
          await this.seedProductionDatabase();
          // Fetch again after seeding
          const retrySnapshot = await getDocs(fbQuery);
          const retryDocs = [];
          retrySnapshot.forEach(doc => {
            retryDocs.push({ id: doc.id, ...doc.data() });
          });
          return retryDocs;
        }

        return docs;
      } catch (err) {
        handleFirestoreError(err, `read ${collectionName}`);
        console.warn(`Firestore read failed for ${collectionName}. Falling back to offline local storage:`, err);
        // Fallback to local storage query
        let data = JSON.parse(localStorage.getItem(`${DB_PREFIX}${collectionName}`) || '[]');
        if (collectionName !== COLLECTIONS.JOBS) {
          data = data.filter(doc => doc.userId === user.uid);
        }
        return data;
      }
    }
  },

  // Save/Create a document
  async createDocument(collectionName, data) {
    const user = getCurrentUser();
    if (!user) throw new Error("Auth required to write.");

    const finalData = {
      ...data,
      userId: user.uid,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    if (useLocal()) {
      const collectionKey = `${DB_PREFIX}${collectionName}`;
      const list = JSON.parse(localStorage.getItem(collectionKey) || '[]');
      const id = 'mock-' + collectionName + '-' + Math.random().toString(36).substring(2, 11);
      
      const newDoc = { id, ...finalData };
      list.push(newDoc);
      localStorage.setItem(collectionKey, JSON.stringify(list));
      return newDoc;
    } else {
      try {
        const { collection, addDoc } = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
        const docRef = await addDoc(collection(db, collectionName), finalData);
        return { id: docRef.id, ...finalData };
      } catch (err) {
        handleFirestoreError(err, `create ${collectionName}`);
        console.warn("Firestore write failed. Saving to local storage fallback instead:", err);
        const collectionKey = `${DB_PREFIX}${collectionName}`;
        const list = JSON.parse(localStorage.getItem(collectionKey) || '[]');
        const id = 'mock-' + collectionName + '-' + Math.random().toString(36).substring(2, 11);
        const newDoc = { id, ...finalData };
        list.push(newDoc);
        localStorage.setItem(collectionKey, JSON.stringify(list));
        return newDoc;
      }
    }
  },

  // Update specific document fields
  async updateDocument(collectionName, docId, updatedFields) {
    const user = getCurrentUser();
    if (!user) throw new Error("Auth required to write.");

    const fields = {
      ...updatedFields,
      updatedAt: new Date().toISOString()
    };

    if (useLocal()) {
      const collectionKey = `${DB_PREFIX}${collectionName}`;
      const list = JSON.parse(localStorage.getItem(collectionKey) || '[]');
      const index = list.findIndex(doc => doc.id === docId);
      
      if (index === -1) throw new Error("Document not found: " + docId);
      if (list[index].userId !== user.uid) throw new Error("Access denied.");

      list[index] = { ...list[index], ...fields };
      localStorage.setItem(collectionKey, JSON.stringify(list));
      return list[index];
    } else {
      try {
        const { doc, updateDoc } = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
        const docRef = doc(db, collectionName, docId);
        await updateDoc(docRef, fields);
        return { id: docId, ...fields };
      } catch (err) {
        handleFirestoreError(err, `update ${collectionName}`);
        console.warn("Firestore update failed. Updating local storage fallback instead:", err);
        const collectionKey = `${DB_PREFIX}${collectionName}`;
        const list = JSON.parse(localStorage.getItem(collectionKey) || '[]');
        const index = list.findIndex(doc => doc.id === docId);
        if (index !== -1) {
          list[index] = { ...list[index], ...fields };
          localStorage.setItem(collectionKey, JSON.stringify(list));
          return list[index];
        }
        throw err;
      }
    }
  },

  // Delete a document
  async deleteDocument(collectionName, docId) {
    const user = getCurrentUser();
    if (!user) throw new Error("Auth required to delete.");

    if (useLocal()) {
      const collectionKey = `${DB_PREFIX}${collectionName}`;
      const list = JSON.parse(localStorage.getItem(collectionKey) || '[]');
      const docToDelete = list.find(doc => doc.id === docId);
      
      if (!docToDelete) return false;
      if (docToDelete.userId !== user.uid) throw new Error("Access denied.");

      const filtered = list.filter(doc => doc.id !== docId);
      localStorage.setItem(collectionKey, JSON.stringify(filtered));
      return true;
    } else {
      try {
        const { doc, deleteDoc } = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
        const docRef = doc(db, collectionName, docId);
        await deleteDoc(docRef);
        return true;
      } catch (err) {
        handleFirestoreError(err, `delete ${collectionName}`);
        console.warn("Firestore delete failed. Deleting from local storage fallback instead:", err);
        const collectionKey = `${DB_PREFIX}${collectionName}`;
        const list = JSON.parse(localStorage.getItem(collectionKey) || '[]');
        const filtered = list.filter(doc => doc.id !== docId);
        localStorage.setItem(collectionKey, JSON.stringify(filtered));
        return true;
      }
    }
  },

  // Specialized User Settings Management
  async getSettings() {
    const user = getCurrentUser();
    if (!user) return null;

    const collectionName = COLLECTIONS.USER_SETTINGS;
    if (useLocal()) {
      const key = `${DB_PREFIX}${collectionName}_${user.uid}`;
      const data = localStorage.getItem(key);
      if (data) return JSON.parse(data);
      
      // Default Settings
      const defaultSettings = {
        theme: 'dark',
        googleSheetsSynced: false,
        spreadsheetId: '',
        geminiApiKey: '',
        socialLinks: { linkedin: '', naukri: '', indeed: '', github: '', portfolio: '' },
        autoApplyEnabled: false,
        autoApplyTime: '00:00',
        autoDailyLimit: 200,
        autoApplyStats: { scannedToday: 0, appliedToday: 0 },
        notifications: { reminders: true, deadlines: true, emails: false }
      };
      localStorage.setItem(key, JSON.stringify(defaultSettings));
      return defaultSettings;
    } else {
      try {
        const { doc, getDoc, setDoc } = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
        const docRef = doc(db, collectionName, user.uid);
        const snapshot = await getDoc(docRef);
        
        if (snapshot.exists()) {
          return snapshot.data();
        } else {
          const defaultSettings = {
            theme: 'dark',
            googleSheetsSynced: false,
            spreadsheetId: '',
            geminiApiKey: '',
            socialLinks: { linkedin: '', naukri: '', indeed: '', github: '', portfolio: '' },
            autoApplyEnabled: false,
            autoApplyTime: '00:00',
            autoDailyLimit: 200,
            autoApplyStats: { scannedToday: 0, appliedToday: 0 },
            notifications: { reminders: true, deadlines: true, emails: false }
          };
          await setDoc(docRef, defaultSettings);
          return defaultSettings;
        }
      } catch (err) {
        handleFirestoreError(err, 'getSettings');
        console.warn("Firestore getSettings failed. Loading local storage settings instead:", err);
        const key = `${DB_PREFIX}${collectionName}_${user.uid}`;
        const data = localStorage.getItem(key);
        if (data) return JSON.parse(data);
        
        const defaultSettings = {
          theme: 'dark',
          googleSheetsSynced: false,
          spreadsheetId: '',
          geminiApiKey: '',
          socialLinks: { linkedin: '', naukri: '', indeed: '', github: '', portfolio: '' },
          autoApplyEnabled: false,
          autoApplyTime: '00:00',
          autoDailyLimit: 200,
          autoApplyStats: { scannedToday: 0, appliedToday: 0 },
          notifications: { reminders: true, deadlines: true, emails: false }
        };
        localStorage.setItem(key, JSON.stringify(defaultSettings));
        return defaultSettings;
      }
    }
  },

  async updateSettings(updatedSettings) {
    const user = getCurrentUser();
    if (!user) throw new Error("Auth required to write settings.");

    const collectionName = COLLECTIONS.USER_SETTINGS;
    if (useLocal()) {
      const key = `${DB_PREFIX}${collectionName}_${user.uid}`;
      const current = await this.getSettings() || {};
      const merged = { ...current, ...updatedSettings };
      localStorage.setItem(key, JSON.stringify(merged));
      return merged;
    } else {
      try {
        const { doc, setDoc } = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
        const docRef = doc(db, collectionName, user.uid);
        await setDoc(docRef, updatedSettings, { merge: true });
        return updatedSettings;
      } catch (err) {
        handleFirestoreError(err, 'updateSettings');
        console.warn("Firestore updateSettings failed. Merging local settings fallback instead:", err);
        const key = `${DB_PREFIX}${collectionName}_${user.uid}`;
        const current = await this.getSettings() || {};
        const merged = { ...current, ...updatedSettings };
        localStorage.setItem(key, JSON.stringify(merged));
        return merged;
      }
    }
  },

  // Seed sample applications to production database
  async seedProductionDatabase() {
    const user = getCurrentUser();
    if (!user || isDemoMode) return;

    const baseTime = Date.now();
    const demoApps = [
      {
        jobTitle: 'Frontend Engineer (React)',
        companyName: 'InnovateTech',
        location: 'Bangalore, India',
        salary: '₹12,00,000 - ₹18,00,000',
        jobUrl: 'https://linkedin.com/jobs/example1',
        source: 'LinkedIn',
        status: 'interview',
        appliedDate: new Date(baseTime - 8 * 24 * 60 * 60 * 1000).toISOString(),
        followUpDate: new Date(baseTime + 2 * 24 * 60 * 60 * 1000).toISOString(),
        notes: 'Initial HR screening completed. Technical round scheduled for tomorrow.',
        resumeVersionUsed: 'Resume_General.pdf',
        coverLetterUsed: ''
      },
      {
        jobTitle: 'UI/UX Designer',
        companyName: 'CreativeSaaS',
        location: 'San Francisco, CA',
        salary: '$110,000 - $140,000',
        jobUrl: 'https://indeed.com/jobs/example2',
        source: 'Indeed',
        status: 'applied',
        appliedDate: new Date(baseTime - 3 * 24 * 60 * 60 * 1000).toISOString(),
        followUpDate: null,
        notes: 'Applied via Indeed Easy Apply. Profile matches 95% of skills requested.',
        resumeVersionUsed: 'Resume_General.pdf',
        coverLetterUsed: ''
      },
      {
        jobTitle: 'Full Stack Developer',
        companyName: 'SprintFinance',
        location: 'Remote',
        salary: '₹15,00,000 - ₹22,00,000',
        jobUrl: 'https://naukri.com/jobs/example3',
        source: 'Naukri',
        status: 'offer',
        appliedDate: new Date(baseTime - 12 * 24 * 60 * 60 * 1000).toISOString(),
        followUpDate: null,
        notes: 'Received official offer letter! Negotiating base salary parameters.',
        resumeVersionUsed: 'Resume_General.pdf',
        coverLetterUsed: ''
      }
    ];

    for (const app of demoApps) {
      try {
        const { collection, addDoc } = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
        const finalData = {
          ...app,
          userId: user.uid,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        await addDoc(collection(db, COLLECTIONS.APPLICATIONS), finalData);
      } catch (err) {
        console.error("Failed to seed single item into Firestore:", err);
      }
    }
    console.log("Seeded 3 sample applications to production Firebase.");
  }
};

export { COLLECTIONS };
