import { jobKeywords, keywordMatcher } from './jobKeywords';
import { cvEvidence, joinsFacts, overstatesRole, statedIn, unsupportedEdit, withoutJoinedFacts, worthwhileEdit } from './supportedCvEdits';

/**
 * What tailoring can offer beyond the model's bullet edits. A CV whose bullets already
 * read well needs no rewording, but can still lead with what the job asks for. These
 * edits only reorder the candidate's own text, so they cannot add a claim.
 */
export interface TailorSuggestion {
  section: string; field: string; itemIndex: number; itemLabel: string;
  current: string; improved: string; reason: string;
  /** For a reordering: the position each line or skill had before. */
  order?: number[];
}
type Item = Record<string, any>;

const strings = (value: unknown): string[] | null =>
  Array.isArray(value) && value.every(entry => typeof entry === 'string' && entry.trim() && !entry.includes('\n')) ? value as string[] : null;
const items = (value: unknown): Item[] => Array.isArray(value) ? value.slice(0, 200) : [];
const listed = (terms: string[]) => terms.slice(0, 4).join(', ');

function reordered(lines: string[], score: (line: string) => number): number[] | null {
  const scores = lines.map(score);
  const order = lines.map((_, index) => index).sort((a, b) => scores[b] - scores[a] || a - b);
  return order.some((from, to) => from !== to) ? order : null;
}

function orderingEdits(cvData: Item, jobDescription: string): TailorSuggestion[] {
  const keywords = jobKeywords(jobDescription);
  const termsIn = (line: string) => { const mentions = keywordMatcher([line]); return keywords.filter(({ keyword }) => mentions(keyword)); };
  const edits: TailorSuggestion[] = [];

  items(cvData.experience).forEach((entry, itemIndex) => {
    const lines = strings(entry?.description);
    if (!lines || lines.length < 2) return;
    const order = reordered(lines, line => termsIn(line).reduce((total, { weight }) => total + weight, 0));
    // Moving lower lines around is noise. Only the line read first is worth a decision.
    if (!order || order[0] === 0) return;
    edits.push({
      section: 'experience', field: 'order', itemIndex, itemLabel: [entry.title, entry.company].filter(Boolean).join(' at '),
      current: lines.join('\n'), improved: order.map(from => lines[from]).join('\n'), order,
      reason: `Starts with the line that covers most of what this job asks for: ${listed(termsIn(lines[order[0]]).map(term => term.keyword))}. The wording is unchanged.`,
    });
  });

  items(cvData.skills).forEach((entry, itemIndex) => {
    const skills = strings(entry?.skills);
    if (!skills || skills.length < 2) return;
    const wanted = (skill: string) => termsIn(skill).length > 0;
    const order = reordered(skills, skill => Number(wanted(skill)));
    if (!order) return;
    edits.push({
      section: 'skills', field: 'skills', itemIndex, itemLabel: entry.category || 'Skills',
      current: skills.join(', '), improved: order.map(from => skills[from]).join(', '), order,
      reason: `Puts the skills this job asks for first: ${listed(skills.filter(wanted))}.`,
    });
  });
  return edits;
}

/** Words a new summary may use to join up the CV's own words. */
const JOINING = 'experience background work working worked career role roles';

/** The model's summary with every sentence the CV does not support removed. */
export function supportedSummary(cvData: Item, proposed: unknown, jobDescription = ''): string {
  const current = typeof cvData?.summary === 'string' ? cvData.summary.trim() : '';
  const next = typeof proposed === 'string' ? proposed.trim().slice(0, 6000) : '';
  if (!next) return current;
  const evidence = cvEvidence(cvData);
  // A rewrite that drops a figure or a tool is worse than what the candidate wrote.
  if (current) return unsupportedEdit(evidence, next, jobDescription) || !worthwhileEdit(current, next) || joinsFacts(cvData, next) ? current : next;
  // There is no original wording to compare a new summary with, so every word needs to come from the CV.
  return withoutJoinedFacts(cvData, next.split(/(?<=[.!?])\s+/).filter(sentence =>
    !unsupportedEdit(evidence, sentence, jobDescription) && statedIn(`${evidence}\n${JOINING}`, sentence, 1)).join(' '));
}

/** The suggestions shown for review: checked wording edits, then reordering of the CV's own text. */
export function reviewableSuggestions(cvData: Item, proposed: unknown, jobDescription: string, fields: string[]): TailorSuggestion[] {
  const edits = (Array.isArray(proposed) ? proposed : []).slice(0, 12).filter((entry: any) => entry &&
    ['experience', 'projects'].includes(entry.section) && fields.includes(entry.field) &&
    Number.isInteger(entry.itemIndex) && entry.itemIndex >= 0 && entry.itemIndex < 200 &&
    ['current', 'improved', 'reason', 'itemLabel'].every(key => typeof entry[key] === 'string' && entry[key].length <= 6000))
    .filter(entry => {
      const source = cvData[entry.section]?.[entry.itemIndex]?.[entry.field];
      return (Array.isArray(source) ? source.includes(entry.current) : source === entry.current) &&
        worthwhileEdit(entry.current, entry.improved) &&
        !overstatesRole(entry.current, entry.improved) &&
        !unsupportedEdit(entry.current, entry.improved, jobDescription);
    })
    .map(({ section, field, itemIndex, itemLabel, current, improved, reason }: any) => ({ section, field, itemIndex, itemLabel, current, improved, reason }));
  return [...edits, ...orderingEdits(cvData, jobDescription)];
}

/** Which of the job's terms the CV mentions, so a candidate can see gaps we will not fill for them. */
export function jobTerms(cvData: Item, jobDescription: string): { found: string[]; missing: string[] } {
  const mentions = keywordMatcher(cvEvidence(cvData).split('\n'));
  const found: string[] = [], missing: string[] = [];
  for (const { keyword } of jobKeywords(jobDescription)) {
    if (mentions(keyword)) found.push(keyword);
    // A longer phrase such as "improve API performance" may be in the CV in other words, so only names count as missing.
    else if (keyword.split(' ').every(word => !keyword.includes(' ') || /^[A-Z]/.test(word))) missing.push(keyword);
  }
  return { found: found.slice(0, 12), missing: missing.slice(0, 8) };
}
