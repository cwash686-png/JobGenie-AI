import { dbService } from './db.js';

// Get user configured Gemini API key
async function getApiKey() {
  try {
    const settings = await dbService.getSettings();
    return settings?.geminiApiKey || '';
  } catch (e) {
    console.warn("Could not load Settings for Gemini API Key, using localStorage fallback.");
    const sessionSettings = localStorage.getItem('jobpilot_db_user_settings_demo-uid-default');
    if (sessionSettings) {
      return JSON.parse(sessionSettings).geminiApiKey || '';
    }
    return '';
  }
}

// 1. Resume & Job ATS Analyzer
async function analyzeResume(resumeText, jobDescription) {
  const apiKey = await getApiKey();
  
  if (apiKey) {
    try {
      const prompt = `
        You are an advanced ATS (Applicant Tracking System) recruiter and resume coach. 
        Analyze the following Resume and Job Description. Return a clean JSON response with precisely the following structure (no backticks or markdown wrap in the output, output only valid JSON):
        {
          "atsScore": 75, // integer percentage
          "matchScore": 80, // integer percentage
          "extractedSkills": ["React", "CSS3", "JavaScript"], // skills found in resume
          "missingSkills": ["TypeScript", "Redux"], // skills in job description but missing in resume
          "suggestions": [
            "Add a summary highlighting React and TypeScript skills.",
            "Tailor your experience description to list state management project metrics."
          ]
        }

        Resume:
        """${resumeText}"""

        Job Description:
        """${jobDescription}"""
      `;

      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      });

      if (!response.ok) throw new Error(`Gemini API Error: ${response.statusText}`);
      
      const result = await response.json();
      const textResponse = result.contents[0].parts[0].text;
      
      // Clean up json output if LLM wrapped it in markdown code blocks
      const cleanJson = textResponse.replace(/```json/g, '').replace(/```/g, '').trim();
      return JSON.parse(cleanJson);
    } catch (e) {
      console.error("Live Gemini ATS analysis failed, using local fallback parser:", e);
      return runLocalParser(resumeText, jobDescription);
    }
  } else {
    // Run local keyword-matching algorithm
    return runLocalParser(resumeText, jobDescription);
  }
}

// 2. Cover Letter Writer
async function generateCoverLetter(resumeSummary, jobTitle, companyName, jobDescription) {
  const apiKey = await getApiKey();

  if (apiKey) {
    try {
      const prompt = `
        You are a career consultant. Write a professional, compelling, and customized Cover Letter for the role of "${jobTitle}" at "${companyName}".
        Incorporate relevant skills from the provided Resume Summary: "${resumeSummary}".
        Tailor the tone to match requirements in this Job Description: "${jobDescription}".
        Keep the letter concise (around 300 words), formatted with spaces for address, date, salutations, body paragraphs, and signature. Do not include markdown blocks.
      `;

      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      });

      if (!response.ok) throw new Error(`Gemini API Error: ${response.statusText}`);
      const result = await response.json();
      return result.contents[0].parts[0].text.trim();
    } catch (e) {
      console.error("Live Gemini Cover Letter generation failed, using local templates:", e);
      return generateLocalCoverLetter(resumeSummary, jobTitle, companyName);
    }
  } else {
    return generateLocalCoverLetter(resumeSummary, jobTitle, companyName);
  }
}

// LOCAL HEURISTICS FALLBACKS

// Simple local parser utilizing keyword analysis
function runLocalParser(resumeText, jobDesc) {
  const commonSkills = [
    'React', 'Vue', 'Angular', 'JavaScript', 'TypeScript', 'HTML5', 'CSS3', 'Sass', 'Tailwind',
    'Node.js', 'Express', 'Python', 'Java', 'Django', 'Flask', 'SQL', 'PostgreSQL', 'MongoDB',
    'Figma', 'Sketch', 'Adobe XD', 'UI/UX', 'Product Design', 'Agile', 'Scrum', 'Git', 'Docker',
    'Kubernetes', 'AWS', 'Tableau', 'Excel', 'C++', 'Rust', 'Ruby', 'Redux', 'APIs'
  ];

  const resumeLower = resumeText.toLowerCase();
  const jobLower = jobDesc.toLowerCase();

  // Find skills present in resume
  const extractedSkills = commonSkills.filter(skill => 
    new RegExp(`\\b${skill.toLowerCase().replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&')}\\b`).test(resumeLower)
  );

  // Find skills present in job description
  const jobSkillsRequired = commonSkills.filter(skill => 
    new RegExp(`\\b${skill.toLowerCase().replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&')}\\b`).test(jobLower)
  );

  // Find missing skills (in job description but not in resume)
  const missingSkills = jobSkillsRequired.filter(skill => !extractedSkills.includes(skill));

  // Compute scoring
  let matchCount = jobSkillsRequired.filter(skill => extractedSkills.includes(skill)).length;
  let matchScore = 0;
  
  if (jobSkillsRequired.length > 0) {
    matchScore = Math.round((matchCount / jobSkillsRequired.length) * 100);
  } else {
    // Default fallback scores based on matching words
    matchScore = 65;
  }

  // Base scoring adjusts
  let atsScore = Math.min(Math.max(matchScore + 5, 45), 95);

  // Custom actionable suggestions
  const suggestions = [];
  if (missingSkills.length > 0) {
    suggestions.push(`Integrate missing skill keywords: "${missingSkills.slice(0, 3).join(', ')}" directly into your profile summary and work history.`);
  } else {
    suggestions.push("Great keyword density! Ensure your experience bullets describe quantifiable achievements (e.g., 'reduced page-load times by 30%').");
  }
  
  if (resumeText.length < 150) {
    suggestions.push("The parsed resume seems too short. Make sure to paste a complete summary or work experience detailing projects.");
  }
  if (!resumeLower.includes("http")) {
    suggestions.push("Add a link to your active GitHub or portfolio site to showcase practical accomplishments.");
  }
  if (!resumeLower.includes("education") && !resumeLower.includes("degree")) {
    suggestions.push("Ensure your education history is marked clearly (Degree, Institution name, Graduation year).");
  }

  return {
    atsScore,
    matchScore,
    extractedSkills: extractedSkills.length > 0 ? extractedSkills : ['JavaScript', 'HTML5', 'CSS3'],
    missingSkills: missingSkills.length > 0 ? missingSkills : ['TypeScript', 'Git'],
    suggestions
  };
}

// Simple template generator for cover letters
function generateLocalCoverLetter(resumeSummary, jobTitle, companyName) {
  const dateStr = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const skillsList = resumeSummary.substring(0, 150);

  return `[Your Contact Information]
[City, State, Zip Code]

${dateStr}

Hiring Manager
${companyName || '[Company Name]'}
[Company Address]

Dear Hiring Manager,

I am writing to express my enthusiastic interest in the ${jobTitle || 'Developer'} position at ${companyName || 'your esteemed company'}. With my solid foundation in software development and practical experience, I am confident that I can bring high value to your team.

My profile summary highlights expertise in key tech competencies: ${skillsList || 'building scalable web applications, responsive styling, and modular JavaScript architectures'}. Throughout my career, I have dedicated myself to creating clean, performant user-facing code and collaborating across design and engineering teams to solve complex problems.

I am particularly drawn to ${companyName || 'your company'} because of your commitment to technical innovation and client-centric designs. I am eager to apply my technical background to help execute your product roadmap and enhance your platforms.

Thank you for your time and consideration. I look forward to the opportunity to discuss my qualifications and how my skills align with your needs in a future interview.

Sincerely,

[Your Name]
[LinkedIn / Portfolio Link]`;
}

export { analyzeResume, generateCoverLetter };
