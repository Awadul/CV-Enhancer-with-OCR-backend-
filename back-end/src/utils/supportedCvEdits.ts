import { canonical, isFiller, keywordMatcher, namedTerms, stem } from './jobKeywords';

/**
 * Turns a model's rewritten CV into a set of edits the original CV supports.
 *
 * The result is rebuilt from the original: an edit is copied across only when
 * it passes the checks below, and `changes` is computed from the real
 * difference, so the preview always matches what will be saved. This is a
 * conservative wording check, not proof of truth. Users still review each edit.
 */
type Item = Record<string, unknown>;
export interface CVChange {
  type: 'added' | 'removed' | 'modified' | 'shortened' | 'reordered';
  section: string; itemIndex: number; field: string; label: string;
  before: string; after: string | null; reason: string;
}
export interface WithheldEdit { section: string; label: string; proposed: string; reason: string }
export interface SupportedEdits { fixedCvData: Item; changes: CVChange[]; withheld: WithheldEdit[]; stats: Record<string, number> }

const isItem = (value: unknown): value is Item => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const plain = (value: unknown) => text(value).toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, '');
export const lettersOf = (value: string) => value.toLowerCase().match(/[\p{L}][\p{L}\p{N}+#]*/gu) || [];
const stems = (value: string) => new Set(lettersOf(value).map(word => stem(canonical(word))));

const NUMBER_WORDS = /\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|hundreds?|thousands?|millions?|billions?|dozens?|half|halved|doubled?|doubling|tripled?|tripling|quadrupled)\b/gi;
/** Results and standing: each family needs some form of the same word in the original. */
const CLAIMS = [
  /\bimprov/i, /\bincreas/i, /\breduc/i, /\bdecreas/i, /\bboost/i, /\baccelerat/i, /\benhanc/i, /\boptimi[sz]/i, /\bstreamlin/i, /\bmaximi[sz]/i,
  /\bminimi[sz]/i, /\bsav(?:ed|ing|ings)\b/i, /\beliminat/i, /\bexceed/i, /\boutperform/i, /\b(?:grew|growth|growing)\b/i, /\bresult(?:ing|ed)\b/i,
  /\bautomat/i, /\bcut(?:ting)?\b/i, /\befficien/i, /\bproductiv/i, /\b(?:led|lead|leads|leading|leader|leadership)\b/i, /\bmanag/i, /\bspearhead/i, /\bdirect(?:ed|ing)\b/i,
  /\bsupervis/i, /\b(?:oversaw|oversee|overseeing)\b/i, /\bhead(?:ed|ing)\b/i, /\borchestrat/i, /\bmentor/i, /\bfound(?:ed|er)\b/i, /\bpioneer/i,
  /\bexpert/i, /\bcertif/i, /\blicen[cs]/i, /\baward/i, /\bsenior\b/i, /\bfluent/i, /\bensur/i, /\bscalab/i, /\bsecur(?:e|ed|ity|ing)\b/i, /\baccessib/i, /\bproduction\b/i,
];

export const numbersIn = (value: string) => (value.match(/\d+(?:[.,]\d+)*%?/g) || []).map(number => number.replace(/,(?=\d{3})/g, ''));

/** Explains why `proposed` goes beyond `evidence`, or returns null when it does not. */
export function unsupportedEdit(evidence: string, proposed: string, jobDescription = ''): string | null {
  const known = new Set(numbersIn(evidence));
  const written = new Set((evidence.match(NUMBER_WORDS) || []).map(word => word.toLowerCase()));
  if (numbersIn(proposed).some(number => !known.has(number)) || (proposed.match(NUMBER_WORDS) || []).some(word => !written.has(word.toLowerCase()))) {
    return 'Adds a number that is not in this part of your CV.';
  }
  const mentioned = keywordMatcher([evidence]);
  const term = namedTerms(proposed).find(name => !mentioned(name));
  if (term) return `Mentions "${term}", which is not in this part of your CV.`;
  const claim = CLAIMS.find(pattern => pattern.test(proposed) && !pattern.test(evidence));
  if (claim) return `Claims "${proposed.match(new RegExp(`${claim.source}\\w*`, 'i'))?.[0]}", which this part of your CV does not say.`;

  const have = stems(evidence), wanted = stems(proposed);
  for (const word of lettersOf(jobDescription)) {
    const key = stem(canonical(word));
    if (word.length > 3 && !isFiller(word) && wanted.has(key) && !have.has(key)) return `Adds "${word}" from the job description, which is not in this part of your CV.`;
  }
  // Named terms are only recognised in Latin script, so new wording in other scripts cannot be checked.
  const original = new Set(lettersOf(evidence));
  if (lettersOf(proposed).some(word => /[^\u0000-\u024f]/.test(word) && !original.has(word))) return 'This wording could not be checked against your CV.';
  return null;
}

const LIMITED_ROLE = /\b(?:helped|helping|assist|supported|supporting|contribut|involved|participat|took part|part of|work(?:ed|ing)\s+on\b|collaborat)/i;
/** A line that only describes involvement needs that qualification in the rewrite. */
export const overstatesRole = (line: string, proposed: string) => LIMITED_ROLE.test(line) && !LIMITED_ROLE.test(proposed);

/** Whether a one-line suggestion is worth showing: it changes something and keeps every figure and named tool. */
export const worthwhileEdit = (line: string, proposed: string) => {
  const kept = new Set(numbersIn(proposed));
  const wording = (value: string) => plain(value.replace(/\b(?:an?|the)\b/gi, ' '));
  const names = keywordMatcher([proposed]);
  return wording(line) !== wording(proposed) && numbersIn(line).every(number => kept.has(number)) && namedTerms(line).every(names);
};

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function dateKey(value: unknown): string | null {
  const date = text(value).toLowerCase();
  if (/^(?:present|current|now|ongoing)$/.test(date)) return 'present';
  if (/^\d{4}$/.test(date)) return date;
  const named = /^([a-z]{3})[a-z]*\.?,?\s+(\d{4})$/.exec(date);
  if (named && MONTHS.includes(named[1])) return `${named[2]}-${MONTHS.indexOf(named[1]) + 1}`;
  const numeric = /^(\d{4})[-/.](\d{1,2})$/.exec(date);
  if (numeric) return `${numeric[1]}-${Number(numeric[2])}`;
  const reversed = /^(\d{1,2})[-/.](\d{4})$/.exec(date);
  return reversed ? `${reversed[2]}-${Number(reversed[1])}` : null;
}
/** Facts may be reformatted, never changed: "Jan 2020" to "2020-01", or a capital letter. */
const sameFact = (before: unknown, after: unknown) => {
  if (plain(before) && plain(before) === plain(after)) return true;
  const key = dateKey(before);
  return key !== null && key === dateKey(after);
};

const NOT_EVIDENCE = new Set(['photo', 'contact', 'links', 'references', 'sectionOrder', 'id', 'type', 'start_date', 'end_date', 'date', 'date_awarded']);
export function evidenceFrom(value: unknown, depth = 0): string[] {
  if (typeof value === 'string') return value.trim() ? [value] : [];
  if (!value || typeof value !== 'object' || depth > 8) return [];
  if (Array.isArray(value)) return value.flatMap(entry => evidenceFrom(entry, depth + 1));
  return Object.entries(value).flatMap(([key, entry]) => (NOT_EVIDENCE.has(key) ? [] : evidenceFrom(entry, depth + 1)));
}

/** The CV's own wording, one value per line, without contact details, links or dates. */
export const cvEvidence = (cvData: unknown) => evidenceFrom(cvData).join('\n');

/** Past forms that share no stem with the verb, so "built" can support "building". */
const PAST = new Map(`built build,wrote write,written write,led lead,ran run,gave give,given give,taught teach,made make,took take,taken take,kept keep,sold sell,grew grow,grown grow,
  held hold,met meet,drove drive,driven drive,oversaw oversee,brought bring,bought buy,won win,sent send,spoke speak,began begin,dealt deal,drew draw,drawn draw,chose choose,fed feed,cut cut`
  .split(',').map(pair => pair.trim().split(' ') as [string, string]));
export const verbStem = (word: string) => {
  const key = canonical(word), base = stem(PAST.get(key) || key);
  // The shared stem leaves short verbs whole, so "taking" and "moved" are reduced here to match "take" and "move".
  return (base === key ? base.replace(/^([a-z]{2,4})(?:ing|ed)$/, '$1').replace(/([^aeiouls])\1$/, '$1') : base).replace(/e$/, '');
};

/** Whether at least `share` of the meaningful words in `value`, and every number, appear in `source`. */
export function statedIn(source: string, value: string, share = 0.85): boolean {
  const known = new Set(numbersIn(source));
  if (numbersIn(value).some(number => !known.has(number))) return false;
  const have = new Set(lettersOf(source).map(verbStem)), words = lettersOf(value).filter(word => word.length > 1 && !isFiller(word));
  return words.length > 0 && words.filter(word => have.has(verbStem(word))).length / words.length >= share;
}

/**
 * Summaries draw on the whole CV, so every word can be true while the sentence is not: "wrote tests in Node.js"
 * from one line about tests and another about Node.js. Each thing a summary says was done has to come from one line.
 */
const LINKING = new Set(`a an the and or but who that which while then also as at by for from in into of on to with within across through after
  before during over under about up out is are was were be been being has have had their its his her our my this these each every per
  including plus both well where when various several other`.split(/\s+/));
const OFTEN: Record<string, string> = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year', annually: 'annual', nightly: 'night' };
/** Words for work in general. They say nothing about a particular line. */
const WORKING = 'experience experienced background work working worked career role roles';
const factWords = (value: string) => [...lettersOf(value).filter(word => word.length > 1 && !LINKING.has(word)).map(word => verbStem(OFTEN[word] || word)), ...numbersIn(value)];

/** Every line of the CV with the job, project or course it belongs to. A group of skills counts as one line. */
export function evidenceLines(value: unknown, context = '', depth = 0): string[] {
  if (depth > 8) return [];
  if (typeof value === 'string') return value.split('\n').filter(line => line.trim()).map(line => `${line}\n${context}`);
  if (Array.isArray(value)) return value.flatMap(entry => evidenceLines(entry, context, depth + 1));
  if (!isItem(value)) return [];
  const entries = Object.entries(value).filter(([key]) => !NOT_EVIDENCE.has(key));
  if (Array.isArray(value.skills) && typeof value.category === 'string') return [evidenceFrom(value).join(' ')];
  const about = depth === 0 ? text(value.title) : [context, ...entries.filter(([key, entry]) => typeof entry === 'string' && !['description', 'summary'].includes(key)).map(([, entry]) => entry)].join(' ');
  return [...(depth ? [about] : []), ...entries.flatMap(([, entry]) => evidenceLines(entry, about, depth + 1))];
}

const PAST_ONLY = new Set(['set', 'put', 'was', 'were', 'did', 'had', 'found', 'told', 'left', 'laid', 'paid', 'spent', 'shot', 'lent', 'read', 'rebuilt', 'became', 'got', 'saw', 'heard']);
/** The form of a verb. "Experienced in" describes a person rather than something done. */
export const verbForm = (word = ''): 'past' | 'ing' | 's' | null => {
  const key = word.toLowerCase();
  if (key === 'experienced') return null;
  if (/[a-z]{2}ed$/.test(key) || PAST_ONLY.has(key) || PAST.has(key)) return 'past';
  return /[a-z]{2}ing$/.test(key) ? 'ing' : /[a-z]{2}[^s]s$/.test(key) ? 's' : null;
};
const firstWord = (value: string) => value.replace(/^(?:(?:and|who|then|also|later|regularly)\s+)+/i, '').match(/^[\p{L}'-]+/u)?.[0];

/** Splits "Baker who baked bread, took orders and cleaned" into who it is about and the things done. */
function claimsIn(sentence: string): { lead: string; claims: string[] } {
  const body = sentence.trim().replace(/[.!?]+$/, '');
  const who = /\s+who\s+/i.exec(body);
  const words = [...body.matchAll(/[\p{L}'-]+/gu)];
  // Without "who", the first verb after the job title starts the claims.
  const verb = words.slice(1).find(word => ['past', 'ing'].includes(verbForm(word[0]) ?? ''));
  const start = who ? who.index + who[0].length : verb ? verb.index : body.length;
  const claims: string[] = [];
  let form: ReturnType<typeof verbForm> = null;
  for (const part of body.slice(start).split(/\s*[,;]\s+(?:and\s+)?|\s+(?:and|but|while)\s+/i)) {
    const next = verbForm(firstWord(part));
    // "Recorded and edited a podcast" is one claim: the first verb has no object of its own.
    const unfinished = claims.length > 0 && /^\S+$/.test(claims[claims.length - 1]);
    // "React and Node.js" continues the claim before it. "and wrote tests" is a new one.
    if (claims.length && (unfinished || !next || next !== form)) claims[claims.length - 1] += ` and ${part}`;
    else { claims.push(part); form = next; }
  }
  return { lead: body.slice(0, start), claims };
}

/** Finds the parts of `summary` that no single line of the CV supports. */
function brokenClaims(cvData: unknown, sentence: string, lines = evidenceLines(cvData)) {
  const title = isItem(cvData) ? text(cvData.title) : '';
  const shared = new Set(factWords(`${title} ${WORKING}`));
  const known = new Set(lines.flatMap(factWords));
  const units = lines.map(line => ({ line: line.split('\n')[0], words: new Set(factWords(line)) })); // a job title such as "Assistant" is not help given
  const { lead, claims } = claimsIn(sentence);
  const supported = (claim: string) => {
    // Words found nowhere in the CV are for the other checks. This one is about where the known words meet.
    const words = factWords(claim).filter(word => known.has(word) && !shared.has(word));
    return !words.length || units.some(unit => words.every(word => unit.words.has(word)) && !overstatesRole(unit.line, claim));
  };
  // Before the first claim, "Developer with React and SQL" may name tools from several lines, but a figure needs its own line.
  return { lead, claims, leadFits: !numbersIn(lead).length || supported(lead), fits: claims.map(supported) };
}

const sentencesIn = (value: string) => value.split(/(?<=[.!?])\s+/).filter(sentence => sentence.trim());

/** Whether a summary joins facts from different lines into something the CV does not say. */
export const joinsFacts = (cvData: unknown, summary: string): boolean => {
  const lines = evidenceLines(cvData);
  return sentencesIn(summary).some(sentence => { const { leadFits, fits } = brokenClaims(cvData, sentence, lines); return !leadFits || fits.includes(false); });
};

/** The summary without the claims no single line supports, or without the whole sentence when it cannot be shortened cleanly. */
export function withoutJoinedFacts(cvData: unknown, summary: string): string {
  const lines = evidenceLines(cvData);
  return sentencesIn(summary).flatMap(sentence => {
    const { lead, claims, leadFits, fits } = brokenClaims(cvData, sentence, lines);
    if (leadFits && !fits.includes(false)) return [sentence];
    const kept = claims.filter((_, index) => fits[index]);
    if (!leadFits || !kept.length || !/\swho\s+$/i.test(lead)) return [];
    return [`${lead}${kept.length > 1 ? `${kept.slice(0, -1).join(', ')} and ${kept[kept.length - 1]}` : kept[0]}.`];
  }).join(' ');
}

/** `droppable`: trimming may remove a whole entry. Jobs and education always stay. */
interface Shape { identity: string[]; facts: string[]; prose: string[]; bullets?: string; droppable?: boolean }
const SHAPES: Record<string, Shape> = {
  experience: { identity: ['title', 'company'], facts: ['title', 'company', 'location', 'start_date', 'end_date'], prose: ['summary'], bullets: 'description' },
  projects: { identity: ['project_name', 'organization'], facts: ['project_name', 'organization', 'start_date', 'end_date'], prose: ['summary'], bullets: 'description', droppable: true },
  internship_volunteering: { identity: ['involvement', 'organization'], facts: ['involvement', 'organization', 'start_date', 'end_date'], prose: [], bullets: 'description', droppable: true },
  education: { identity: ['degree', 'institution'], facts: ['degree', 'field', 'institution', 'location', 'start_date', 'end_date'], prose: [] },
  certifications: { identity: ['name', 'issuer'], facts: ['name', 'issuer', 'date'], prose: [], droppable: true },
};
const CUSTOM_ENTRY: Shape = { identity: ['title', 'subtitle'], facts: ['title', 'subtitle', 'date'], prose: [], bullets: 'points', droppable: true };

const linesOf = (value: unknown): string[] =>
  (Array.isArray(value) ? value : typeof value === 'string' ? value.split('\n') : []).map(text).filter(Boolean);

const count = (lines: string[], line: string) => lines.filter(item => item === line).length;
const wordsIn = (value: string) => value.split(/\s+/).filter(Boolean).length;
const NOT_SHORTER = 'Trimming only shortens or removes text. This does not.';

function similarity(a: string, b: string): number {
  const left = stems(a), right = stems(b);
  return [...left].filter(word => right.has(word)).length / Math.max(1, Math.min(left.size, right.size));
}

/**
 * `fix` rewords and may add supported skills. `trim` only shortens or removes:
 * every edit must be shorter than the line it replaces, and nothing is added.
 */
export function supportedCvEdits(original: Item, proposed: Item, reported: unknown, jobDescription = '', mode: 'fix' | 'trim' = 'fix'): SupportedEdits {
  const trim = mode === 'trim';
  const changes: CVChange[] = [];
  const withheld: WithheldEdit[] = [];
  const reasons = new Map((Array.isArray(reported) ? reported : [])
    .filter(change => isItem(change) && text(change.after || change.before) && text(change.reason)).map(change => [text(change.after) || `removed:${text(change.before)}`, text(change.reason).slice(0, 300)]));
  const record = (section: string, itemIndex: number, field: string, label: string, before: string, after: string | null, type?: CVChange['type']) => {
    const kind = type || (after === null ? 'removed' : !before ? 'added' : after.length < before.length * 0.8 ? 'shortened' : 'modified');
    changes.push({ type: kind, section, itemIndex, field, label, before, after, reason: reasons.get(after ?? `removed:${before}`) || (kind === 'removed' ? 'Removed from this entry.' : 'Rewords existing content.') });
  };

  const prose = (section: string, index: number, field: string, label: string, before: string, after: unknown, evidence: string): string => {
    const next = text(after);
    if (!next || next === before) return before;
    const problem = trim && next.length >= before.length ? NOT_SHORTER : unsupportedEdit(evidence, next, jobDescription);
    if (problem) { withheld.push({ section, label, proposed: next, reason: problem }); return before; }
    record(section, index, field, label, before, next);
    return next;
  };

  const bullets = (section: string, index: number, field: string, label: string, before: string[], proposal: unknown, entryEvidence: string, facts: string): string[] => {
    const after = linesOf(proposal);
    if (!after.length && !(trim && Array.isArray(proposal))) return before;
    const unused = new Set(before.filter(line => !after.includes(line)));
    const result: string[] = [];
    const rejected: string[] = [];
    const replaced = new Map<string, string>();
    const origin = (line: string) => before.indexOf(replaced.get(line) ?? line);
    for (const [position, line] of after.entries()) {
      if (count(result, line) >= Math.max(1, count(before, line))) continue;
      if (before.includes(line)) { result.push(line); continue; }
      const closest = [...unused].map(source => ({ source, score: similarity(source, line) })).sort((a, b) => b.score - a.score)[0];
      const samePlace = !trim && before.length === after.length && unused.has(before[position]) ? before[position] : undefined;
      const source = closest && closest.score >= 0.3 ? closest.source : samePlace;
      if (source) unused.delete(source);
      // A reworded line must be supported by the line it replaces, not by a neighbour.
      const problem = trim && (!source || line.length >= source.length) ? NOT_SHORTER
        : unsupportedEdit(source ? `${source}\n${facts}` : entryEvidence, line, jobDescription);
      if (problem) { withheld.push({ section, label, proposed: line, reason: problem }); rejected.push(line); if (source) result.push(source); continue; }
      record(section, index, field, label, source || '', line);
      if (source) replaced.set(line, source);
      result.push(line);
    }
    // After a rejected edit, a missing line may have been merged into it, so nothing is dropped.
    // Trimming expects removals, so there only lines related to the rejected edit stay.
    for (const line of unused) {
      if (rejected.length && (!trim || rejected.some(edit => similarity(edit, line) >= 0.3))) result.push(line);
      else record(section, index, field, label, line, null);
    }
    for (const line of new Set(before)) {
      if (after.includes(line)) for (let left = count(result, line); left < count(before, line); left++) record(section, index, field, label, line, null);
    }
    if (trim) result.sort((a, b) => origin(a) - origin(b));
    const sameLines = result.length === before.length && result.every(line => before.includes(line));
    if (sameLines && result.some((line, at) => line !== before[at])) record(section, index, field, label, '', result.join('\n'), 'reordered');
    return result;
  };

  const list = (section: string, shape: Shape, before: unknown[], after: unknown): unknown[] => {
    if (!Array.isArray(after)) return before;
    const identity = (item: unknown) => (isItem(item) ? shape.identity.map(field => plain(item[field])).join('|') : '');
    const candidates = new Set(after.map((_, position) => position));
    const matches = before.map(item => {
      const position = [...candidates].find(at => isItem(after[at]) && identity(after[at]) === identity(item));
      if (position !== undefined) candidates.delete(position);
      return position;
    });
    const result = before.map((item, index) => {
      let position = matches[index];
      if (position === undefined && candidates.has(index)) { position = index; candidates.delete(index); }
      const next = position === undefined ? undefined : after[position];
      if (!isItem(item)) return item;
      const label = shape.identity.map(field => text(item[field])).filter(Boolean).join(' at ');
      if (trim && shape.droppable && position === undefined) {
        record(section, index, '', label, evidenceFrom(item).join('\n') || label, null);
        return null;
      }
      if (!isItem(next)) return item;
      const merged: Item = { ...item };
      for (const field of shape.facts) {
        const value = text(next[field]);
        if (!value || value === text(item[field])) continue;
        if (sameFact(item[field], value)) { if (trim) continue; merged[field] = value; record(section, index, field, label, text(item[field]), value); }
        else withheld.push({ section, label, proposed: value, reason: text(item[field]) ? `Changes "${text(item[field])}", which is a fact only you can edit.` : 'Fills in a detail that is missing from your CV.' });
      }
      const evidence = evidenceFrom(item).join('\n');
      for (const field of shape.prose) {
        const value = prose(section, index, field, label, text(item[field]), next[field], evidence);
        if (value !== text(item[field])) merged[field] = value;
      }
      if (shape.bullets) {
        const source = item[shape.bullets], lines = linesOf(source);
        const facts = shape.identity.map(field => text(item[field])).join('\n');
        const value = bullets(section, index, shape.bullets, label, lines, next[shape.bullets], evidence, facts);
        if (value.length !== lines.length || value.some((line, at) => line !== lines[at])) merged[shape.bullets] = typeof source === 'string' ? value.join('\n') : value;
      }
      return merged;
    }).filter((item, index) => item !== null || before[index] === null);
    for (const position of candidates) {
      const item = after[position];
      if (isItem(item)) withheld.push({ section, label: 'New entry', proposed: evidenceFrom(item).join(' · ').slice(0, 300), reason: 'Adds an entry that is not in your CV.' });
    }
    return result;
  };

  const everything = evidenceFrom(original);
  const skills = (before: Item[], after: unknown): Item[] => {
    if (!Array.isArray(after) || !after.length) return before;
    const mentioned = keywordMatcher(everything);
    const originals = new Map(before.flatMap(group => linesOf(group.skills)).map(skill => [plain(skill), skill]));
    const placed = new Set<string>();
    const result: Item[] = [];
    for (const group of after) {
      if (!isItem(group) || !text(group.category)) continue;
      const source = before.find(item => plain(item.category) === plain(group.category));
      let category = text(group.category);
      if (!source && unsupportedEdit(everything.join('\n'), category, jobDescription)) category = 'Skills';
      const accepted: string[] = [];
      for (const skill of linesOf(group.skills)) {
        const key = plain(skill);
        if (!key || placed.has(key)) continue;
        if (originals.has(key) || (/[a-z0-9]/i.test(skill) && !/[^\u0000-\u024f]/.test(skill) && mentioned(skill))) { placed.add(key); accepted.push(originals.get(key) || skill); }
        else withheld.push({ section: 'skills', label: category, proposed: skill, reason: 'This skill does not appear anywhere in your CV.' });
      }
      if (accepted.length) result.push({ ...(source || {}), category, skills: accepted });
    }
    // Skills are never dropped: anything the rewrite left out goes back where it was.
    for (const group of before) {
      const missing = linesOf(group.skills).filter(skill => !placed.has(plain(skill)));
      if (!missing.length) continue;
      missing.forEach(skill => placed.add(plain(skill)));
      const home = result.find(item => plain(item.category) === plain(group.category));
      if (home) home.skills = [...(home.skills as string[]), ...missing]; else result.push({ ...group, skills: missing });
    }
    const show = (groups: Item[]) => groups.map(group => `${text(group.category)}: ${linesOf(group.skills).join(', ')}`).join('\n');
    if (show(before) === show(result)) return before;
    const added = [...placed].some(key => !originals.has(key));
    record('skills', 0, 'skills', added ? 'Skills added from elsewhere in your CV' : 'Skills reordered', show(before), show(result), 'modified');
    return result;
  };

  /** Trimming can only remove skills. */
  const fewerSkills = (before: Item[], after: unknown): Item[] => {
    if (!Array.isArray(after)) return before;
    const wanted = new Set(after.filter(isItem).flatMap(group => linesOf(group.skills)).map(plain));
    const kept = before.map(group => linesOf(group.skills).filter(skill => wanted.has(plain(skill))));
    if (!kept.some(group => group.length)) return before;
    return before.flatMap((group, index) => {
      const dropped = linesOf(group.skills).filter(skill => !wanted.has(plain(skill)));
      if (!dropped.length) return [group];
      record('skills', index, 'skills', text(group.category), dropped.join(', '), null);
      return kept[index].length ? [{ ...group, skills: kept[index] }] : [];
    });
  };
  const nameOf = (item: unknown) => (isItem(item) ? text(item.name) || text(item.language) : text(item));
  const fewer = (section: string, before: unknown[], after: unknown): unknown[] => {
    if (!Array.isArray(after)) return before;
    const wanted = new Set(after.map(nameOf).map(plain));
    return before.filter((item, index) => {
      if (!plain(nameOf(item)) || wanted.has(plain(nameOf(item)))) return true;
      record(section, index, '', '', nameOf(item), null);
      return false;
    });
  };

  const fixed: Item = { ...original };
  const nextSummary = text(proposed.summary), joined = nextSummary !== text(original.summary) && joinsFacts(original, nextSummary);
  if (joined) withheld.push({ section: 'summary', label: 'Summary', proposed: nextSummary, reason: 'Joins details from different parts of your CV into something it does not say.' });
  const summary = joined ? text(original.summary) : prose('summary', 0, 'summary', 'Summary', text(original.summary), nextSummary, everything.join('\n'));
  if (summary !== text(original.summary)) fixed.summary = summary;
  for (const [section, shape] of Object.entries(SHAPES)) {
    const before = Array.isArray(original[section]) ? original[section] as unknown[] : [];
    if (before.length || Array.isArray(proposed[section])) {
      const value = list(section, shape, before, proposed[section]);
      if (before.length) fixed[section] = value;
    }
  }
  const beforeSkills = (Array.isArray(original.skills) ? original.skills : []).filter(isItem);
  const nextSkills = (trim ? fewerSkills : skills)(beforeSkills, proposed.skills);
  if (nextSkills !== beforeSkills) fixed.skills = nextSkills;
  if (trim) for (const section of ['languages_spoken', 'references']) {
    if (Array.isArray(original[section])) fixed[section] = fewer(section, original[section] as unknown[], proposed[section]);
  }
  if (Array.isArray(original.customSections) && Array.isArray(proposed.customSections)) {
    const rewritten = proposed.customSections.filter(isItem);
    fixed.customSections = original.customSections.map(section => {
      const next = isItem(section) && rewritten.find(item => item.id === section.id);
      if (!next || !isItem(section) || !Array.isArray(section.entries)) return section;
      return { ...section, entries: list(text(section.title) || 'custom', CUSTOM_ENTRY, section.entries, next.entries) };
    });
  }
  if (trim) {
    const wordsSaved = changes.reduce((sum, change) => sum + wordsIn(change.before) - wordsIn(change.after || ''), 0);
    const bulletsRemoved = changes.filter(change => change.type === 'removed' && ['description', 'points'].includes(change.field)).length;
    return { fixedCvData: fixed, changes, withheld, stats: { bulletsRemoved, wordsSaved } };
  }
  return { fixedCvData: fixed, changes, withheld, stats: { fixesApplied: changes.length, sectionsImproved: new Set(changes.map(change => change.section)).size } };
}
