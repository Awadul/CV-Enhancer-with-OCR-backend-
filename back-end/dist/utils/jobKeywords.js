"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isFiller = exports.canonical = void 0;
exports.stem = stem;
exports.jobKeywords = jobKeywords;
exports.keywordMatcher = keywordMatcher;
exports.namedTerms = namedTerms;
const stopWords_1 = require("./stopWords");
const MAX_KEYWORDS = 25;
const TOKEN = /\.net\b|[a-z0-9][a-z0-9+#]*(?:[./&'’-][a-z0-9+#]+)*/gi;
const list = (text) => new Set(text.trim().split(/\s+/));
/** Words that end a phrase. */
const BREAKS = list(`a an the and or but nor with within without in on at to for of by from as is are was were be been being
  have has had will would can could should must may might using use used uses including include includes included such like
  via per across through into than that which who whose this these those it its we our us you your they their he she
  not no any all each every both either other more most plus also etc eg ie e.g i.e while when where how what
  and/or about around between during over under up out off if so then there here you'll you're you've we're we'll we've it's nice`);
/** Hiring language: never a skill by itself, and trimmed from either end of a phrase. */
const GENERIC = list(`experience experienced experiences knowledge skill skills skilled ability abilities able proficiency proficient
  familiarity familiar understanding expertise expert background requirement requirements required require requires requiring need needs needed
  must-have nice-to-have preferred desirable desired essential bonus advantage advantageous ideal ideally minimum least years year yrs months
  month week weeks day days daily weekly monthly hour hours strong excellent good great solid proven demonstrated deep working hands-on
  practical relevant related similar equivalent previous prior successful effective effectively high highly key core main various multiple several
  many wide range variety level senior junior mid lead candidate candidates applicant applicants role roles position job jobs team teams
  company companies organisation organization business environment fast-paced dynamic busy modern world-class innovative exciting passionate
  passion motivated self-motivated responsibility responsibilities responsible duties duty qualification qualifications qualified
  certification certifications certified certificate licence license degree bachelor bachelors bachelor's master masters master's phd diploma
  field industry professional professionals tool tools technology technologies technique techniques method methods methodology methodologies
  framework frameworks language languages platform platforms system systems software application applications service services solution solutions
  process processes practice practices principle principles best standard standards quality new existing own full part time full-time part-time
  people person individual individuals member members colleague colleagues client clients customer customers user users stakeholder stakeholders
  opportunity opportunities apply please join looking seeking hiring hire want wants offer offers benefits salary location office remote hybrid
  based ensure ensuring help helping work works comfortable confident confidence interest interested willingness willing eager written verbal
  oral spoken english fluent fluency attention detail well one two three four five six seven eight nine ten first second etc overall general
  track record status budget-friendly basic advanced intermediate complex large small scale end area areas aspect aspects type types kind variety set day-to-day ongoing
  about us description summary overview what who why`);
/** Capitalised terms that describe the employer or offer rather than a skill. */
const NOT_SKILLS = list(`uk us usa eu uae nhs eoe eeo eeoc pto ceo cto cfo coo hr ltd inc llc plc am pm asap faq id tbd
  monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december
  london leeds manchester york england scotland wales ireland europe america canada australia india pakistan`);
/** Recognised in any sentence and in any letter case. */
const KNOWN = list(`python javascript typescript java kotlin swift golang rust ruby php scala c++ c# .net node.js react angular vue django
  flask spring laravel sql nosql mysql postgresql mongodb redis elasticsearch graphql docker kubernetes terraform ansible jenkins aws azure gcp
  linux git ci/cd html css tailwind figma photoshop illustrator excel powerpoint tableau looker salesforce hubspot sap quickbooks xero
  jira agile scrum kanban seo sem ppc copywriting bookkeeping payroll procurement logistics recruitment phlebotomy triage safeguarding
  autocad solidworks matlab spss gdpr hipaa ifrs gaap`);
const ALIASES = {
    k8s: 'kubernetes', postgres: 'postgresql', nodejs: 'node.js', node: 'node.js', js: 'javascript', ts: 'typescript',
    reactjs: 'react', 'react.js': 'react', vuejs: 'vue', 'vue.js': 'vue', angularjs: 'angular', go: 'golang', cicd: 'ci/cd',
    dotnet: '.net', 'asp.net': '.net', csharp: 'c#', docs: 'documentation', cpp: 'c++', mongo: 'mongodb',
};
const KEEP_WHOLE = new Set(['ci/cd', 'tcp/ip', 'pl/sql', 'a/b', 'ui/ux', 'ux/ui']);
const REQUIREMENT = /\b(?:requir\w*|experienced?|knowledge|proficien\w+|familiar\w*|skill\w*|expertise|needs?|must|certif\w+|responsib\w+|includ\w+|using|understanding|background|qualif\w+|hands-on|essential|desirable|preferred|ability|you will|you'll)\b/i;
const REQUIREMENT_HEADING = /^(?:the (?:ideal|successful) candidate.{0,20}$|(?:key|main|core|essential|desirable|preferred|minimum|technical|job|role)\s+)*(?:requirements?|qualifications?|skills?|responsibilities|duties|experience|must[- ]haves?|nice[- ]to[- ]haves?|what you.{0,30}|who you.{0,20}|you (?:have|will).{0,20}|essential|desirable)\b.{0,20}$/i;
const OTHER_HEADING = /^(?:about|benefits|perks|what we offer|we offer|why |how to apply|location|salary|compensation|equal|our )/i;
const OPTIONAL = /\b(?:nice[- ]to[- ]have|a plus|bonus|preferred|desirable|advantage\w*)\b/i;
const canonical = (token) => {
    const lower = token.toLowerCase().replace(/’/g, "'").replace(/'s$/, '');
    return ALIASES[lower] || lower;
};
exports.canonical = canonical;
/** Crude, symmetric reduction so "managed budgets" can support "budget management". */
function stem(word) {
    if (!/^[a-z]{5,}$/.test(word) || KNOWN.has(word))
        return word.length > 3 && /^[a-z]+[^s]s$/.test(word) ? word.slice(0, -1) : word;
    if (word.startsWith('analy'))
        return 'analy';
    const base = word.replace(/(?:ements?|ments?|ations?|ings?|ions?|ers?|ed|es|s|e)$/, '');
    return base.length < 4 ? word : base.replace(/(.)\1$/, '$1').replace(/[iye]$/, '');
}
const isGeneralVerb = (word) => stopWords_1.STOP_WORDS.has(word)
    || (word.endsWith('ing') && (stopWords_1.STOP_WORDS.has(word.slice(0, -3)) || stopWords_1.STOP_WORDS.has(`${word.slice(0, -3)}e`) || stopWords_1.STOP_WORDS.has(word.slice(0, -4))));
/** Filler that carries no claim about the candidate. */
const isFiller = (word) => BREAKS.has(word) || stopWords_1.STOP_WORDS.has(word) || word === 'team' || word === 'teams';
exports.isFiller = isFiller;
const isNamed = (token) => !/^\d+\+?$/.test(token) && /[+#/]|\.\w|\d/.test(token) || /[A-Z]/.test(token);
const isSkillName = (token) => {
    const key = (0, exports.canonical)(token);
    return KNOWN.has(key) || (isNamed(token) && !/^\d[\d.,-]*$/.test(token) && !NOT_SKILLS.has(key) && !GENERIC.has(key) && !BREAKS.has(key) && !isGeneralVerb(key));
};
function tokens(text) {
    return (text.match(TOKEN) || []).flatMap(token => token.includes('/') && !KEEP_WHOLE.has(token.toLowerCase()) && !BREAKS.has(token.toLowerCase()) ? token.split('/') : [token]);
}
function phrases(segment) {
    const chunks = segment.split(/[,;:()[\]|•–—]|\s-\s/);
    const isList = chunks.length > 2;
    const found = [];
    for (const chunk of chunks) {
        let run = [];
        const flush = () => {
            // "CI/CD pipelines" asks for CI/CD, so a CV naming CI/CD should match.
            const known = run.filter(token => KNOWN.has((0, exports.canonical)(token)));
            if (known.length) {
                found.push(...known);
                run = [];
                return;
            }
            while (run.length && (GENERIC.has((0, exports.canonical)(run[0])) || isGeneralVerb((0, exports.canonical)(run[0])) || /^\d/.test(run[0])))
                run.shift();
            while (run.length && (GENERIC.has((0, exports.canonical)(run[run.length - 1])) || /^\d/.test(run[run.length - 1])))
                run.pop();
            if (run.length > 1 && run.length <= 3 && !run.some(token => NOT_SKILLS.has((0, exports.canonical)(token)) || GENERIC.has((0, exports.canonical)(token))))
                found.push(run.join(' '));
            else if (run.length === 1) {
                const key = (0, exports.canonical)(run[0]);
                const listed = isList && key.length > 4 && !NOT_SKILLS.has(key) && !isGeneralVerb(key);
                if (isSkillName(run[0]) || listed)
                    found.push(run[0]);
            }
            else
                for (const token of run)
                    if (isSkillName(token))
                        found.push(token);
            run = [];
        };
        for (const token of tokens(chunk)) {
            if (BREAKS.has(token.toLowerCase()))
                flush();
            else
                run.push(token);
        }
        flush();
    }
    return found;
}
function jobKeywords(jobDescription) {
    const segments = jobDescription.slice(0, 30000).split(/\n+|(?<=[.!?])\s+/)
        .map(line => line.replace(/^[\s\-*•·▪◦]+/, '').replace(/[.!?\s]+$/, '').slice(0, 1000)).filter(Boolean);
    const found = new Map();
    const add = (keyword, weight) => {
        const key = tokens(keyword).map(token => stem((0, exports.canonical)(token))).join(' ');
        const existing = found.get(key);
        if (existing) {
            existing.count++;
            existing.weight = Math.max(existing.weight, weight);
        }
        else if (found.size < 200)
            found.set(key, { keyword, weight, count: 1 });
    };
    let inRequirements = false;
    const read = (everything) => {
        for (const segment of segments) {
            const heading = segment.replace(/:$/, '');
            if (REQUIREMENT_HEADING.test(heading) && heading.split(/\s+/).length <= 6 && !segment.includes(',')) {
                inRequirements = true;
                continue;
            }
            if (OTHER_HEADING.test(heading) && heading.split(/\s+/).length <= 6) {
                inRequirements = false;
                continue;
            }
            const weight = OPTIONAL.test(segment) ? 1 : 2;
            if (everything || inRequirements || REQUIREMENT.test(segment))
                for (const phrase of phrases(segment))
                    add(phrase, weight);
            else
                for (const token of tokens(segment))
                    if (KNOWN.has((0, exports.canonical)(token)))
                        add(token, weight);
        }
    };
    read(false);
    if (found.size < 3) {
        found.clear();
        inRequirements = false;
        read(true);
    }
    const all = [...found.entries()];
    // "analytics" adds nothing once "Google Analytics" is listed.
    const kept = all.filter(([key]) => key.includes(' ') || !all.some(([other]) => other.includes(' ') && other.split(' ').includes(key)));
    return kept.map(([, value]) => value)
        .sort((a, b) => b.weight * b.count - a.weight * a.count)
        .slice(0, MAX_KEYWORDS)
        .map(({ keyword, weight }) => ({ keyword, weight }));
}
/** Returns a test for whether the CV mentions a term, by whole word, alias or word form. */
function keywordMatcher(lines) {
    const indexed = lines.map(line => new Set((line.match(TOKEN) || []).flatMap(token => [token, ...(/[/-]/.test(token) ? token.split(/[/-]/) : [])]).flatMap(token => { const key = (0, exports.canonical)(token); return [key, stem(key)]; })));
    return keyword => {
        const wanted = tokens(keyword).map(exports.canonical);
        return indexed.some(line => wanted.every(word => line.has(word) || line.has(stem(word))));
    };
}
/** Tools, products, acronyms and other names in running text. Ordinary sentence capitals are ignored. */
function namedTerms(text) {
    return [...text.matchAll(TOKEN)].filter(match => {
        const token = match[0];
        if (token === 'go')
            return false; // the verb, not the language
        if (KNOWN.has((0, exports.canonical)(token)))
            return true;
        const startsSentence = /(?:^|[.!?:•\n]\s*)$/.test(text.slice(Math.max(0, match.index - 5), match.index));
        if (startsSentence && /^[A-Z][a-z'’-]*$/.test(token))
            return false;
        return token !== 'I' && token !== 'A' && isNamed(token);
    }).map(match => match[0]);
}
