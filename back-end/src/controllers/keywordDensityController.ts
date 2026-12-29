import { Request, Response } from 'express';
import { STOP_WORDS } from '../utils/stopWords';
import { reportError } from '../utils/errorReports';

interface KeywordEntry {
  keyword: string;
  category: string;
  count: number;
  density: number;
  status: 'optimal' | 'under-represented' | 'missing' | 'over-represented';
  color: string;
  suggestedCount: number;
  reason: string;
}

interface KeywordDensityResult {
  overallScore: number;
  totalKeywords: number;
  matchedCount: number;
  missingCount: number;
  overRepresentedCount: number;
  underRepresentedCount: number;
  keywords: KeywordEntry[];
  categories: Record<string, { total: number; matched: number; missing: number; overRepresented: number }>;
  jobDescription: string;
  cvTextLength: number;
  analysisTimestamp: string;
}

const TECH_PREFIXES = [
  'python', 'javascript', 'typescript', 'java', 'react', 'angular', 'vue', 'node', 'django',
  'flask', 'spring', 'dotnet', 'csharp', 'go', 'rust', 'ruby', 'php', 'swift', 'kotlin',
  'scala', 'sql', 'nosql', 'mongodb', 'postgresql', 'mysql', 'redis', 'elasticsearch',
  'graphql', 'rest', 'api', 'docker', 'kubernetes', 'k8s', 'aws', 'azure', 'gcp',
  'terraform', 'ansible', 'jenkins', 'git', 'linux', 'bash', 'html', 'css', 'sass',
  'less', 'webpack', 'vite', 'npm', 'yarn', 'junit', 'pytest', 'selenium', 'cypress',
  'postman', 'gitlab', 'github', 'jira', 'agile', 'scrum', 'kanban', 'machine learning',
  'ml', 'ai', 'deep learning', 'nlp', 'computer vision', 'data science', 'data analysis',
  'etl', 'pipeline', 'cloud', 'serverless', 'microservices', 'frontend', 'backend',
  'fullstack', 'devops', 'sre', 'security', 'cybersecurity', 'encryption', 'authentication',
  'authorization', 'oauth', 'jwt', 'tcp', 'http', 'websocket', 'tailwind', 'bootstrap',
  'storybook', 'figma', 'adobe', 'photoshop', 'sketch', 'slack', 'discord', 'teams',
  'zoom', 'google', 'excel', 'salesforce', 'hubspot', 'crm', 'erp', 'sap', 'recruitment',
  'hiring', 'talent', 'hr', 'blockchain', 'iot', 'robotics', 'ar', 'vr', 'web3',
];

const SOFT_PREFIXES = [
  'leadership', 'communication', 'teamwork', 'collaboration', 'problem-solving',
  'critical-thinking', 'time-management', 'organization', 'attention-to-detail',
  'creativity', 'innovation', 'adaptability', 'flexibility', 'motivation', 'initiative',
  'responsibility', 'accountability', 'reliability', 'integrity', 'professionalism',
  'work ethic', 'self-starter', 'independent', 'autonomous', 'proactive', 'strategic',
  'analytical', 'detail-oriented', 'results-oriented', 'goal-oriented', 'customer-focused',
  'client-facing', 'stakeholder', 'cross-functional', 'diverse', 'inclusive', 'culture',
  'values', 'passion', 'excellence', 'quality', 'continuous', 'improvement', 'learning',
  'growth', 'development', 'mentorship', 'coaching', 'feedback', 'negotiation',
  'persuasion', 'influence', 'management', 'supervision', 'oversight', 'governance',
  'compliance', 'ethics', 'transparency', 'ownership', 'engagement', 'satisfaction',
  'experience', 'presentation', 'public', 'speaking', 'writing', 'documentation',
];

function extractKeywordsFromJD(jobDescription: string): { keyword: string; count: number }[] {
  const text = jobDescription.toLowerCase();
  const words = text
    .replace(/[^a-z0-9\s\-]/g, ' ')
    .split(/\s+/)
    .map(w => w.trim())
    .filter(w => w.length > 1 && !STOP_WORDS.has(w));

  const bigrams: string[] = [];
  for (let i = 0; i < words.length - 1; i++) {
    const pair = `${words[i]} ${words[i + 1]}`;
    if (words[i + 1].length > 2) {
      bigrams.push(pair);
    }
  }

  const freqMap = new Map<string, number>();
  words.forEach(w => freqMap.set(w, (freqMap.get(w) || 0) + 1));
  bigrams.forEach(b => freqMap.set(b, (freqMap.get(b) || 0) + 1));

  const sorted = Array.from(freqMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 60)
    .map(([keyword, count]) => ({ keyword, count }));

  return sorted;
}

function categorizeKeyword(keyword: string): string {
  const lower = keyword.toLowerCase();
  for (const prefix of TECH_PREFIXES) {
    if (lower.includes(prefix)) return 'Technical';
  }
  for (const prefix of SOFT_PREFIXES) {
    if (lower.includes(prefix)) return 'Soft Skills';
  }
  return 'General';
}

function calculateDensity(count: number, cvTextLength: number): number {
  if (cvTextLength === 0) return 0;
  return (count / cvTextLength) * 1000;
}

export const analyzeKeywordDensity = async (req: Request, res: Response) => {
  try {
    const { cvText, jobDescription } = req.body;

    if (!cvText || typeof cvText !== 'string') {
      return res.status(400).json({ message: 'cvText is required and must be a string.' });
    }
    if (!jobDescription || typeof jobDescription !== 'string' || !jobDescription.trim()) {
      return res.status(400).json({ message: 'jobDescription is required and must be a non-empty string.' });
    }

    const jdKeywords = extractKeywordsFromJD(jobDescription);
    const cvLower = cvText.toLowerCase();
    const cvWords = cvLower.split(/\s+/).filter(w => w.length > 1);
    const cvTextLength = cvWords.length;

    const keywords: KeywordEntry[] = [];
    const categories: Record<string, { total: number; matched: number; missing: number; overRepresented: number }> = {};

    let matchedCount = 0;
    let missingCount = 0;
    let overRepresentedCount = 0;
    let underRepresentedCount = 0;

    for (const { keyword, count: jdCount } of jdKeywords) {
      const escapedKeyword = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const cvCount = cvLower.split(new RegExp(`\\b${escapedKeyword}\\b`, 'gi')).length - 1;
      const density = calculateDensity(cvCount, cvTextLength);
      const jdDensity = calculateDensity(jdCount, jobDescription.split(/\s+/).length);

      let status: KeywordEntry['status'];
      let color: string;
      let suggestedCount = jdCount;
      let reason = '';

      if (cvCount === 0) {
        status = 'missing';
        color = '#EF4444';
        missingCount++;
        reason = `Not found in CV. Appears ${jdCount}x in job description.`;
      } else if (density < jdDensity * 0.5) {
        status = 'under-represented';
        color = '#F59E0B';
        underRepresentedCount++;
        suggestedCount = Math.max(jdCount, Math.ceil(jdDensity * cvTextLength / 1000));
        reason = `Found ${cvCount}x but appears ${jdCount}x in JD. Suggested: ${suggestedCount}+ mentions.`;
      } else if (density >= jdDensity * 0.5 && density <= jdDensity * 2) {
        status = 'optimal';
        color = '#10B981';
        matchedCount++;
        reason = `Well-represented. Found ${cvCount}x, JD requires ${jdCount}x.`;
      } else if (density > jdDensity * 2 && density <= jdDensity * 4) {
        status = 'over-represented';
        color = '#3B82F6';
        overRepresentedCount++;
        reason = `Appears ${cvCount}x — slightly over-represented (JD mentions ${jdCount}x). Consider consolidating.`;
      } else {
        status = 'over-represented';
        color = '#6366F1';
        overRepresentedCount++;
        reason = `Keyword stuffing detected: ${cvCount}x mentions vs ${jdCount}x in JD. Reduce for better readability.`;
      }

      const category = categorizeKeyword(keyword);
      if (!categories[category]) {
        categories[category] = { total: 0, matched: 0, missing: 0, overRepresented: 0 };
      }
      categories[category].total++;
      if (status === 'optimal') categories[category].matched++;
      if (status === 'missing') categories[category].missing++;
      if (status === 'over-represented') categories[category].overRepresented++;

      keywords.push({
        keyword,
        category,
        count: cvCount,
        density: parseFloat(density.toFixed(3)),
        status,
        color,
        suggestedCount,
        reason,
      });
    }

    const overallScore = cvTextLength > 0
      ? Math.round(((matchedCount + underRepresentedCount * 0.5) / jdKeywords.length) * 100)
      : 0;

    const result: KeywordDensityResult = {
      overallScore: Math.min(100, Math.max(0, overallScore)),
      totalKeywords: jdKeywords.length,
      matchedCount,
      missingCount,
      overRepresentedCount,
      underRepresentedCount,
      keywords,
      categories,
      jobDescription,
      cvTextLength,
      analysisTimestamp: new Date().toISOString(),
    };

    res.json(result);
  } catch (error) {
    reportError('Error analyzing keyword density', error);
    res.status(500).json({ message: 'Something went wrong on our side. Please try again.' });
  }
};