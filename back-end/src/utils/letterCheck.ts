import { isFiller, keywordMatcher, namedTerms } from './jobKeywords';
import { evidenceFrom, evidenceLines, lettersOf, numbersIn, overstatesRole, verbForm, verbStem } from './supportedCvEdits';

/**
 * Finds sentences in a cover letter that say more about the candidate than their CV does.
 *
 * A letter differs from a CV edit: it may talk about the employer ("your Kubernetes platform") and about
 * plans ("I would like to learn Go"). Only claims about the candidate have to be in the CV. Nothing is
 * removed here. The candidate sees each sentence with the reason and decides. This compares wording, so it
 * can miss an invention that has no number, name or strong claim in it.
 */
export interface LetterClaim { sentence: string; reasons: string[] }
export interface LetterCheck { checked: boolean; claims: LetterClaim[] }
export interface LetterJob { jobDescription: string; companyName: string; jobTitle: string }

type Item = Record<string, unknown>;
const isItem = (value: unknown): value is Item => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** Same length as the original, so positions still match. */
const plainMarks = (value: string) => value.replace(/[\u2010\u2011]/g, '-').replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');

const COUNTS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const TENS: Record<string, string> = { thirty: '30', forty: '40', fifty: '50', sixty: '60', seventy: '70', eighty: '80', ninety: '90' };
const AMOUNTS = /\b(?:decades?|dozens?|hundreds?|thousands?|millions?|billions?|doubled?|doubling|tripled?|tripling|quadrupled|halved)\b/gi;
/** "Eight patients" and "8 patients" are the same figure. */
const asDigits = (value: string) => value.replace(/[A-Za-z]+/g, word => {
  const key = word.toLowerCase(), at = COUNTS.indexOf(key);
  return at >= 0 ? String(at + 2) : TENS[key] || word;
});
/** "2m" and "2 million" are the same amount. */
const longAmounts = (value: string) => value.replace(/(\d)\s?(m|bn|k)\b/gi, (_, digit: string, unit: string) => `${digit} ${{ m: 'million', bn: 'billion', k: 'thousand' }[unit.toLowerCase()]}`);
const figures = (value: string) => [...numbersIn(asDigits(value)), ...(value.match(AMOUNTS) || []).map(word => word.toLowerCase().replace(/s$/, ''))];
/** Each figure with the wording and position it has in the text, so "ten" is reported as "ten". */
const figuresIn = (value: string) => [...value.matchAll(/(?<![A-Za-z\d])\d+(?:[.,]\d+)*%?(?![A-Za-z\d])|(?<![A-Za-z\d])[A-Za-z]+(?![\d])/g)].flatMap(match => figures(match[0]).map(key => ({ key, shown: match[0], at: match.index! })));

/** Named tools and other names, without contractions, possessives and the tail of a figure such as "12,000-subscriber". */
const namesIn = (value: string) => namedTerms(value.replace(/\b(\w+)'(?:m|ve|d|ll|re)\b/g, '$1').replace(/'s\b/g, '').replace(/\d[\d,.]*-/g, ' '))
  .filter(name => !/^\d/.test(name));

/** Results and standing. Each needs some form of the same word in the CV. */
const STRONG: [claim: RegExp, evidence: RegExp][] = [
  [/\b(?:led|leading|spearheaded|headed)\b/i, /\b(?:led|lead|leads|leading|leader|head|headed|manag\w*|supervis\w*|captain)\b/i],
  [/\b(?:managed|managing|oversaw|overseeing|supervised|supervising)\b/i, /\b(?:manag|oversaw|oversee|supervis|led\b|lead\b|leader|head\b)/i],
  [/\bmentor(?:ed|ing)\b/i, /\b(?:mentor|coach|train|taught|teach|supervis)/i],
  [/\b(?:increased|increasing|boosted|boosting|grew|jumped|lifted|raised)\b/i, /\b(?:increas|boost|grew|grow|rais|lift|rose)/i],
  [/\b(?:reduced|reducing|lowered|minimi[sz]ing|cutting)\b/i, /\b(?:reduc|lower|minimi[sz]|cut|decreas|sav|less|fewer)/i],
  [/\b(?:improved|improving|accelerated|optimi[sz]ed|optimi[sz]ing|streamlined)\b/i, /\b(?:improv|accelerat|optimi[sz]|streamlin|faster|better|reduc|increas|rose|rais|cut\b)/i],
  [/\b(?:exceeded|outperformed)\b/i, /\b(?:exceed|outperform|above target|beat)/i],
  [/\baward(?:s|ed|-winning)?\b/i, /\b(?:award|prize|won\b)/i],
  [/\b(?:certified|licen[cs]ed|accredited)\b/i, /\b(?:certif|licen[cs]|accredit)/i],
  [/\b(?:fluent|fluently|bilingual)\b/i, /\b(?:fluent|bilingual|native|proficien)/i],
  [/\b(?:expert in|mastered|mastery)\b/i, /\b(?:expert|master)/i],
  [/\b(?:founded|co-founded)\b/i, /\bfound(?:ed|er|ing)\b/i],
  [/\bthe (?:fastest|largest|biggest|best|highest)\b/i, /\b(?:fastest|largest|biggest|best|highest)\b/i],
];

const CANDIDATE = /\b(?:I|I'm|I've|I'd|I'll|[Mm]y|me|[Ww]e)\b/;
const EMPLOYER = /\b(?:you|your|you're|you'll|required|requirements?|requires?|essential|role|position|posting|opportunity|opening)\b/i;
/** Plans, wishes and gaps the candidate admits to. */
const NOT_DONE = /\b(?:would|will|(?<!\bI )can|could|pick up|hope|eager|keen|excited|motivated|ready|(?:am|'m|be) prepared|willing(?:ness)?|happy|committed|enthusiastic|excites|next|progression|poised|attain|obtain|chance to|opportunity to|does not|doesn't|no experience|new to|interested|looking forward|look forward|learn|learning|haven't|hasn't|have not|has not|don't|do not|not yet|yet to|lack|I'd|I'll|although|while my)\b/i;
const ADMITS_GAP = /\b(?:haven't|hasn't|have not|has not|don't|do not|doesn't|does not|no experience|new to|lack)\b/i;
const HAS_DONE = /\b(?:I've|I have|I had|I did)\b(?! not| yet)/;

type Mode = 'claim' | 'plan' | 'employer' | 'other';
interface Clause { text: string; mode: Mode }

/** Splits a sentence at commas and dashes. A clause with no subject of its own continues the one before it. */
function clausesOf(sentence: string, company: string): Clause[] {
  const clauses: Clause[] = [];
  let mode: Mode = 'other';
  for (const text of sentence.split(/(?<!\d),\s*|,(?!\d)\s*|;\s*|:\s+|\s+-\s+|\s*[\u2013\u2014]\s*|\s+(?:but|while|although)\s+(?=I\b|my\b)|\s+and\s+(?=I\b|I'|my\b|am\b)/)) {
    if (!text.trim()) continue;
    const own: Mode | null = NOT_DONE.test(text) && !HAS_DONE.test(text) ? 'plan' : CANDIDATE.test(text) ? 'claim'
      : EMPLOYER.test(text) || (company && text.toLowerCase().includes(company)) ? 'employer' : null;
    // "With 5 years in retail" and "Fluent in Polish" have no subject but are still about the candidate.
    mode = own ?? (mode === 'other' && /^\s*(?:with|as|after|having|fluent|experienced|skilled|certified|\w+ing)\b/i.test(text) && !/^\s*imagin/i.test(text) ? 'claim' : mode);
    clauses.push({ text, mode });
  }
  return clauses;
}

/** Whether the words at `at` describe the candidate: "my Go experience" does, "your Go services" does not. */
function aboutCandidate(clause: Clause, at: number, company: string): boolean {
  const before = clause.text.slice(0, at).toLowerCase();
  if (ADMITS_GAP.test(before)) return false;
  const last = (pattern: RegExp) => [...before.matchAll(pattern)].pop()?.index ?? -1;
  const mine = Math.max(last(/\bmy\b/g), last(/\bi've (?:used|built|run|worked|gained|led)\b/g));
  const theirs = Math.max(last(/\b(?:your|you|the role|required|requirements?|needs?|towards?|translates?|relevant|component|aligns?|transferable|(?:base|basis|foundation) for|prepares? me|equips? me)\b/g), company ? before.lastIndexOf(company) : -1);
  if (theirs > mine) return false;
  if (clause.mode === 'claim') return !(EMPLOYER.test(clause.text.slice(at)) && mine < 0 && !/\bi\b/.test(before));
  // "I'm eager to bring my Kubernetes experience" is a claim inside a plan.
  if (/\b(?:expand|extend|broaden|build|develop|grow)\w*\b/.test(before)) return false;
  return /\bmy (?:(?!to |in |into |by |on |with |for )[\w-]+ ){0,2}$/.test(before) || /\bmy (?:[\w-]+ ){0,3}(?:experience|knowledge|background|skills?|proficiency|expertise) (?:with|in|of|using) (?:[\w-]+ )?$/.test(before);
}

/** Other ways to say the candidate was not alone. */
const SHARED_WORK = /\b(?:support\w*|assist\w*|help\w*|alongside|beside|side[- ]by[- ]side|together with|partnered with|worked with)\b/i;

/** Years covered by the dates in the CV, so "eight years" is supported by 2016 to 2024. */
function yearsWorked(cvData: unknown): Set<string> {
  const known = new Set<string>(), all: number[] = [];
  const yearOf = (value: unknown) => /present|current|now|ongoing/i.test(String(value ?? '')) ? new Date().getFullYear() : Number(/\b(?:19|20)\d{2}\b/.exec(String(value ?? ''))?.[0]) || 0;
  for (const job of isItem(cvData) && Array.isArray(cvData.experience) ? cvData.experience.filter(isItem) : []) {
    const start = yearOf(job.start_date), end = yearOf(job.end_date);
    if (!start || !end) continue;
    all.push(start, end);
    for (const years of [end - start - 1, end - start]) known.add(String(years));
  }
  if (all.length) for (const less of [0, 1]) known.add(String(Math.max(...all) - Math.min(...all) - less));
  return known;
}

/** Entries grouped by employer or school, to notice a fact moved from one to another. `unplaced` is the rest of the CV. */
function placesIn(cvData: unknown): { places: { name: string; text: string }[]; unplaced: string } {
  const places = new Map<string, string>(), rest: string[] = [];
  if (!isItem(cvData)) return { places: [], unplaced: '' };
  for (const value of Object.values(cvData)) for (const item of Array.isArray(value) ? value : [value]) {
    const name = !isItem(item) ? undefined : [item.company, item.organization, item.institution].find((entry): entry is string => typeof entry === 'string' && entry.trim().length > 2)?.trim();
    if (name) places.set(name, `${places.get(name) || ''}\n${plainMarks(evidenceFrom(item).join('\n'))}`);
    else rest.push(...evidenceFrom(item));
  }
  return { places: [...places].map(([name, text]) => ({ name, text })), unplaced: plainMarks(rest.join('\n')) };
}

const ABBREVIATIONS = /\b(?:e\.g|i\.e|etc|Mr|Mrs|Ms|Dr|St|Ltd|Inc|Co|approx|vs)\.$/i;
function sentencesOf(letter: string): string[] {
  const found: string[] = [];
  for (const paragraph of letter.split(/\n+/)) {
    let current = '';
    for (const part of paragraph.split(/(?<=[.!?])(?=\s)/)) {
      current += part;
      if (!ABBREVIATIONS.test(current)) { found.push(current.trim()); current = ''; }
    }
    if (current.trim()) found.push(current.trim());
  }
  return found;
}
const GREETING = /^(?:dear|hi|hello|to whom)\b[^.!?]{0,80}[,:!]?$/i;
const SIGN_OFF = /^(?:(?:yours |best |kind |warm )?(?:sincerely|faithfully|regards|best|wishes|thanks|thank you|cheers)[,.!]?)$/i;
/** "I saw", "I enjoyed" and similar describe the writer, not work that belongs in a CV. */
const NOT_WORK = new Set(`saw enjoyed loved liked felt noticed read heard learned learnt wanted admired believed realised realized found spent lived honed developed gained
  sharpened given gave become became grown decided applied reached attached included enclosed hoped been had was were did excited motivated inspired impressed interested`.split(/\s+/));

const GENERAL_NAMES = new Set(['cv', 'cvs', 'resume', 'ok', 'uk', 'us', 'usa', 'eu']);

/** Removes unfilled signature placeholders such as "[Your Name]", which would otherwise be sent as they are. */
export const withoutPlaceholders = (letter: string) => letter.replace(/^[ \t]*\[[^\]\n]{1,40}\][ \t]*$/gm, '').replace(/\n{3,}/g, '\n\n').trim();

export function checkLetter(cvData: unknown, letter: string, job: LetterJob): LetterCheck {
  const text = plainMarks(letter);
  // The rules below read English. Other languages are reported as unchecked rather than as clean.
  const words = lettersOf(text), english = words.filter(word => /^(?:i|my|the|and|to|of|with|for)$/.test(word)).length;
  if (words.length < 5 || english / words.length < 0.08 || /[^\u0000-\u024f\u2000-\u20cf\u2122]{3}/.test(text)) return { checked: false, claims: [] };

  const evidence = plainMarks(evidenceFrom(cvData).join('\n'));
  const advert = plainMarks(`${job.companyName}\n${job.jobTitle}\n${job.jobDescription}`);
  const company = plainMarks(job.companyName).trim().toLowerCase();
  const inCV = keywordMatcher([evidence]), inAdvert = keywordMatcher([advert]), inHeading = keywordMatcher([`${job.companyName} ${job.jobTitle}`]);
  const cvFigures = new Set(figures(longAmounts(evidence))), advertFigures = new Set(figures(longAmounts(advert))), years = yearsWorked(cvData);
  const cvWords = new Set(lettersOf(evidence).map(verbStem));
  // Lines carry the job they belong to after a line break. Job titles such as "Assistant" are not help given.
  const helped = evidenceLines(cvData).filter(line => line.includes('\n')).map(line => plainMarks(line.split('\n')[0])).filter(line => overstatesRole(line.replace(/\bassistants?\b/gi, ''), ''))
    .map(line => ({ line, words: [...new Set(lettersOf(line).filter(word => word.length > 2 && !isFiller(word) && !/^(?:help|assist|support|contribut|involv|participat)/.test(word)).map(verbStem))] }));
  const { places, unplaced } = placesIn(cvData);

  const list = (names: string[]) => { const quoted = [...new Set(names)].map(name => `"${name}"`); return quoted.length > 1 ? `${quoted.slice(0, -1).join(', ')} and ${quoted[quoted.length - 1]}` : quoted[0]; };
  const problems = (sentence: string): string[] => {
    const found: string[] = [], fromAdvert: string[] = [], unknown: string[] = [];
    // "Google" and "Ads" side by side are one name.
    const add = (names: string[], name: string) => {
      const previous = names[names.length - 1];
      if (previous && sentence.includes(`${previous} ${name}`)) names[names.length - 1] = `${previous} ${name}`; else names.push(name);
    };
    for (const clause of clausesOf(sentence, company)) {
      for (const { key, shown, at } of figuresIn(clause.text)) {
        if (cvFigures.has(key) || cvFigures.has(key.replace(/%$/, '')) || (years.has(key) && /\byears?\b/i.test(clause.text))) continue;
        if (!advertFigures.has(key)) found.push(`The figure "${shown}" isn't in your CV.`);
        else if (aboutCandidate(clause, at, company) && !EMPLOYER.test(clause.text)) found.push(`The figure "${shown}" comes from the job advert, not your CV.`);
      }
      for (const name of namesIn(clause.text)) {
        if (inCV(name) || inHeading(name) || GENERAL_NAMES.has(name.toLowerCase())) continue;
        const known = inAdvert(name), about = aboutCandidate(clause, clause.text.indexOf(name), company);
        if (known && about) add(fromAdvert, name);
        // A name in neither place is only acceptable as something the candidate wants to learn. Plain words such as "logistics" are not names.
        if (!known && (clause.mode !== 'plan' || about) && !/^[a-z]+$/.test(name)) add(unknown, name);
      }
      if (clause.mode !== 'claim') continue;
      for (const [claim, support] of STRONG) {
        const match = claim.exec(clause.text);
        if (match && !support.test(evidence) && aboutCandidate(clause, match.index, company)) found.push(`Your CV doesn't say "${match[0].toLowerCase()}".`);
      }
      const used = new Set(lettersOf(clause.text).map(verbStem));
      const source = helped.find(entry => entry.words.length > 1 && entry.words.filter(word => used.has(word)).length / entry.words.length >= 0.6 && overstatesRole(entry.line, sentence) && !SHARED_WORK.test(sentence));
      if (source) found.push(`Your CV says you helped with this: "${source.line}".`);

      // "I collaborated with agencies on paid campaigns" has no number or name, but nothing in the CV is about it.
      const done = /\bI(?:'ve| have| also| then| [a-z]+ly)* ([a-z]+)\b(.*)/.exec(clause.text);
      if (done && verbForm(done[1]) === 'past' && !NOT_WORK.has(done[1])) {
        const content = lettersOf(done[2]).filter(word => word.length > 3 && !isFiller(word));
        if (content.length >= 3 && ![done[1], ...content].some(word => cvWords.has(verbStem(word)))) found.push('Nothing in your CV mentions this.');
      }
    }
    // A true figure or tool given to the wrong employer.
    const named = places.filter(place => sentence.toLowerCase().includes(place.name.toLowerCase()));
    if (named.length === 1) {
      const here = `${named[0].text}\n${unplaced}`, elsewhere = places.filter(place => place !== named[0]).map(place => place.text).join('\n');
      const figuresHere = new Set(figures(here)), figuresElsewhere = new Set(figures(elsewhere)), nameHere = keywordMatcher([here]), nameElsewhere = keywordMatcher([elsewhere]);
      const moved = figuresIn(sentence).find(({ key }) => figuresElsewhere.has(key) && !figuresHere.has(key) && !years.has(key))?.shown
        ?? namesIn(sentence).find(name => nameElsewhere(name) && !nameHere(name) && !inHeading(name));
      if (moved) found.push(`Your CV doesn't link "${moved}" to ${named[0].name}.`);
    }
    if (fromAdvert.length) found.push(`${list(fromAdvert)} ${new Set(fromAdvert).size > 1 ? 'are' : 'is'} in the job advert but not in your CV.`);
    if (unknown.length) found.push(`${list(unknown)} ${new Set(unknown).size > 1 ? "aren't" : "isn't"} in your CV or the job advert.`);
    return [...new Set(found)];
  };

  const claims = sentencesOf(letter).flatMap(sentence => {
    const plain = plainMarks(sentence);
    if (GREETING.test(plain) || SIGN_OFF.test(plain) || /^\[.*\]$/.test(plain)) return [];
    const reasons = problems(longAmounts(plain.replace(/(\d) %/g, '$1%')));
    return reasons.length ? [{ sentence, reasons }] : [];
  });
  return { checked: true, claims };
}
