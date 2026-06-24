import { dbService } from './db.js';

// Configuration keys for GIS client
const GOOGLE_CLIENT_ID = 'YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com';
const SCOPES = 'https://www.googleapis.com/auth/spreadsheets';

// Mock Spreadsheet ID
export const MOCK_SPREADSHEET_ID = '1demo-spreadsheet-id-jobpilot-ai-tracker-2026';

// Exported Google Sheets Controller
export const sheetsService = {
  // Check if connected (checks settings)
  async getConnectionStatus() {
    const settings = await dbService.getSettings();
    return !!(settings?.googleSheetsSynced && settings?.spreadsheetId);
  },

  // Authorize Google and retrieve token
  async connectGoogleSheets(isDemo = true) {
    if (isDemo) {
      // Simulate OAuth2 popup login delay
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      const newSettings = {
        googleSheetsSynced: true,
        spreadsheetId: MOCK_SPREADSHEET_ID
      };
      await dbService.updateSettings(newSettings);
      return { success: true, spreadsheetId: MOCK_SPREADSHEET_ID };
    }

    // Production Google Auth Flow
    return new Promise((resolve, reject) => {
      if (typeof google === 'undefined') {
        reject(new Error("Google identity library not loaded. Ensure GIS script is included."));
        return;
      }

      try {
        const tokenClient = google.accounts.oauth2.initTokenClient({
          client_id: GOOGLE_CLIENT_ID,
          scope: SCOPES,
          callback: async (tokenResponse) => {
            if (tokenResponse.error !== undefined) {
              reject(tokenResponse);
              return;
            }
            
            // Access token received. Initialize a new spreadsheet
            try {
              const spreadsheetId = await this.createSpreadsheet(tokenResponse.access_token);
              const newSettings = {
                googleSheetsSynced: true,
                spreadsheetId: spreadsheetId
              };
              await dbService.updateSettings(newSettings);
              resolve({ success: true, spreadsheetId });
            } catch (err) {
              reject(err);
            }
          },
        });

        tokenClient.requestAccessToken({ prompt: 'consent' });
      } catch (err) {
        reject(err);
      }
    });
  },

  // Create a new sheet via API
  async createSpreadsheet(accessToken) {
    const response = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        properties: {
          title: 'JobPilot AI - Job Applications Tracker'
        }
      })
    });

    if (!response.ok) {
      throw new Error(`Failed to create spreadsheet: ${response.statusText}`);
    }

    const data = await response.json();
    
    // Add headers to the created spreadsheet
    const spreadsheetId = data.spreadsheetId;
    await this.updateHeaders(accessToken, spreadsheetId);
    
    return spreadsheetId;
  },

  // Write sheet headers
  async updateHeaders(accessToken, spreadsheetId) {
    const headers = [['Application ID', 'Job Title', 'Company Name', 'Location', 'Salary', 'Source', 'Status', 'Applied Date', 'Notes']];
    const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/A1:I1?valueInputOption=USER_ENTERED`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        values: headers
      })
    });

    if (!response.ok) {
      throw new Error(`Failed to write headers: ${response.statusText}`);
    }
  },

  // Sync current applications list to Sheets
  async syncApplications(applications, isDemo = true) {
    if (isDemo) {
      // Simulate sync activity
      await new Promise(resolve => setTimeout(resolve, 2000));
      return { success: true, count: applications.length };
    }

    // Production sync logic
    const settings = await dbService.getSettings();
    if (!settings?.spreadsheetId) {
      throw new Error("Google Sheets is not linked.");
    }

    // Request new token or verify if current exists
    // For simplicity in pure client-side, we re-auth or assume token is cached in current session context
    const token = await this.getFreshAccessToken();
    if (!token) {
      throw new Error("Authentication token expired. Please reconnect.");
    }

    // Convert list to rows
    const rows = applications.map(app => [
      app.id,
      app.jobTitle,
      app.companyName,
      app.location || '',
      app.salary || '',
      app.source || '',
      app.status || '',
      app.appliedDate || '',
      app.notes || ''
    ]);

    const range = `Sheet1!A2:I${rows.length + 1}`;
    
    // Clear old values first
    await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${settings.spreadsheetId}/values/A2:I1000:clear`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    // Write new values
    const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${settings.spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        values: rows
      })
    });

    if (!response.ok) {
      throw new Error(`Sync error: ${response.statusText}`);
    }

    return { success: true, count: applications.length };
  },

  // Import rows from Sheets into applications
  async importApplications(isDemo = true) {
    if (isDemo) {
      await new Promise(resolve => setTimeout(resolve, 1800));
      // Return 2 mock jobs to import
      return [
        {
          jobTitle: 'Backend Dev (Python)',
          companyName: 'ScaleAnalytics',
          location: 'Remote',
          salary: '$95,000',
          source: 'Indeed',
          status: 'pending',
          appliedDate: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
          notes: 'Imported from spreadsheet tracker.'
        },
        {
          jobTitle: 'Solutions Architect',
          companyName: 'CloudCorp',
          location: 'Seattle, WA',
          salary: '$165,000',
          source: 'LinkedIn',
          status: 'applied',
          appliedDate: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
          notes: 'Imported from spreadsheet tracker.'
        }
      ];
    }

    const settings = await dbService.getSettings();
    if (!settings?.spreadsheetId) {
      throw new Error("Google Sheets is not linked.");
    }

    const token = await this.getFreshAccessToken();
    const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${settings.spreadsheetId}/values/Sheet1!A2:I1000`, {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    if (!response.ok) {
      throw new Error(`Import failed: ${response.statusText}`);
    }

    const data = await response.json();
    const rows = data.values || [];
    
    // Map rows back to database layout
    return rows.map(row => ({
      jobTitle: row[1] || 'Unknown Position',
      companyName: row[2] || 'Unknown Company',
      location: row[3] || '',
      salary: row[4] || '',
      source: row[5] || 'Other',
      status: row[6] || 'applied',
      appliedDate: row[7] || new Date().toISOString(),
      notes: row[8] || ''
    }));
  },

  async getFreshAccessToken() {
    // Return standard global token state (or prompt login)
    // Normally client app caches the token in memory
    return window.gapi?.client?.getToken()?.access_token || null;
  }
};
