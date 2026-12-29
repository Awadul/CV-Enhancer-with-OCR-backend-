"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.jobKeywords = void 0;
exports.cvDataToText = cvDataToText;
exports.hasMeasurableResult = hasMeasurableResult;
exports.checkATSRules = checkATSRules;
const jobKeywords_1 = require("./jobKeywords");
var jobKeywords_2 = require("./jobKeywords");
Object.defineProperty(exports, "jobKeywords", { enumerable: true, get: function () { return jobKeywords_2.jobKeywords; } });
/**
 * CV readiness score: a transparent checklist, not a reproduction of any real
 * applicant tracking system. Points are earned by content, never by the mere
 * presence of a heading or an empty field.
 */
const VERBS = `achieved accelerated acquired adapted addressed administered advanced advised analyzed analysed answered applied architected
  arranged assembled assessed assisted audited authored automated balanced built calculated cared chaired championed checked clarified classified
  coached collaborated collected communicated compiled completed composed conducted configured consolidated constructed consulted contributed
  converted coordinated counselled created cultivated customized cut debugged decreased defined delegated delivered demonstrated deployed designed
  detected determined developed devised diagnosed directed discovered documented doubled drafted drove earned edited educated eliminated enabled
  encouraged engineered enhanced ensured established evaluated examined exceeded executed expanded expedited facilitated filed finalized fixed
  forecasted formulated founded gained generated governed grew guided handled headed helped hired hosted identified illustrated implemented improved
  increased influenced informed initiated inspected installed instituted instructed integrated interviewed introduced invented investigated
  launched led leveraged liaised maintained managed mapped marketed measured mentored merged met migrated minimized modelled modernized modified
  monitored motivated navigated negotiated nursed operated optimized orchestrated ordered organized organised outlined overhauled oversaw owned
  participated performed pioneered planned prepared presented prevented prioritized prioritised processed produced programmed promoted proposed
  protected prototyped provided published purchased raised ran reconciled recommended recorded recruited redesigned reduced refactored rehabilitated
  reorganized repaired replaced replied reported represented researched resolved responded restored restructured retained retrieved revamped
  reviewed revised saved scaled scheduled secured selected served shaped shipped simplified sold solved spearheaded standardized started streamlined
  strengthened structured supervised supplied supported surveyed targeted taught tested tracked trained transformed translated treated trimmed
  tripled troubleshot tutored unified updated upgraded used utilized validated verified visualized won worked wrote`.split(/\s+/);
/** Openings that are verbs but hide what the person did. */
const WEAK_VERBS = new Set(['experienced', 'skilled', 'based', 'need', 'dedicated', 'motivated', 'qualified', 'detailed', 'worked', 'helped', 'participated', 'used', 'utilized', 'assisted']);
const IRREGULAR = ['build', 'cut', 'drive', 'grow', 'lead', 'meet', 'oversee', 'run', 'sell', 'teach', 'win', 'write'];
const STRONG_VERBS = new Set([...IRREGULAR, ...VERBS.filter(verb => !WEAK_VERBS.has(verb)).flatMap(verb => {
        if (!verb.endsWith('ed'))
            return [verb];
        const base = verb.slice(0, -2);
        // Current roles use the present tense: "managed" also accepts "manage", "planned" accepts "plan".
        return [verb, base, `${base}e`, base.replace(/i$/, 'y'), base.replace(/(.)\1$/, '$1')];
    })]);
const opensWithAction = (line) => {
    const first = (/^[a-z]+/i.exec(line)?.[0] || '').toLowerCase();
    return !WEAK_VERBS.has(first) && (STRONG_VERBS.has(first) || /^[a-z]{3,}ed$/.test(first));
};
const MISSPELLINGS = /\b(?:teh|reciev(?:e|ed|ing)|acheiv(?:e|ed|ement|ements)|definately|seperat(?:e|ed|ely)|occured|responsibilites|managment|experiance|enviroment|sucess(?:ful|fully)?|proffesional|developement|maintainance|liason|comunication|knowlege)\b/gi;
function cvDataToText(cvData) {
    const parts = [];
    if (cvData.first_name || cvData.last_name) {
        parts.push(`Name: ${cvData.first_name || ''} ${cvData.last_name || ''}`);
    }
    if (cvData.title)
        parts.push(`Title: ${cvData.title}`);
    if (cvData.summary)
        parts.push(`Summary: ${cvData.summary}`);
    if (cvData.contact && typeof cvData.contact === 'object') {
        const c = cvData.contact;
        if (c.email)
            parts.push(`Email: ${c.email}`);
        if (c.phone)
            parts.push(`Phone: ${c.phone}`);
        if (c.location)
            parts.push(`Location: ${c.location}`);
    }
    if (Array.isArray(cvData.education) && cvData.education.length) {
        parts.push('Education:');
        for (const edu of cvData.education) {
            const e = edu;
            parts.push(`- ${e.degree || ''} ${e.field || ''} at ${e.institution || ''} (${e.start_date || ''} - ${e.end_date || ''})`);
        }
    }
    if (Array.isArray(cvData.experience) && cvData.experience.length) {
        parts.push('Experience:');
        for (const exp of cvData.experience) {
            const e = exp;
            parts.push(`- ${e.title || ''} at ${e.company || ''}, ${e.location || ''} (${e.start_date || ''} - ${e.end_date || ''})`);
            if (e.summary)
                parts.push(`  Summary: ${e.summary}`);
            if (Array.isArray(e.description)) {
                for (const d of e.description) {
                    if (d)
                        parts.push(`  - ${d}`);
                }
            }
        }
    }
    if (Array.isArray(cvData.projects) && cvData.projects.length) {
        parts.push('Projects:');
        for (const proj of cvData.projects) {
            const p = proj;
            parts.push(`- ${p.project_name || ''} (${p.organization || ''})`);
            if (p.description)
                parts.push(`  ${p.description}`);
            if (Array.isArray(p.technologies))
                parts.push(`  Technologies: ${p.technologies.join(', ')}`);
        }
    }
    if (Array.isArray(cvData.skills) && cvData.skills.length) {
        parts.push('Skills:');
        for (const skill of cvData.skills) {
            const s = skill;
            const skillList = Array.isArray(s.skills) ? s.skills.join(', ') : '';
            parts.push(`- ${s.category || ''}: ${skillList}`);
        }
    }
    if (Array.isArray(cvData.certifications) && cvData.certifications.length) {
        parts.push('Certifications:');
        for (const cert of cvData.certifications) {
            const c = cert;
            parts.push(`- ${c.name || ''} (${c.issuer || ''})`);
        }
    }
    if (Array.isArray(cvData.languages_spoken) && cvData.languages_spoken.length) {
        parts.push('Languages:');
        for (const lang of cvData.languages_spoken) {
            const l = typeof lang === 'string' ? { language: lang } : lang;
            parts.push(`- ${l.language || l.name || ''} (${l.level || ''})`);
        }
    }
    return parts.join('\n');
}
const EMAIL = /[^\s@|,;<>]{1,64}@[^\s@|,;<>]{1,190}\.[a-z]{2,}/i;
const PHONE = /\+?\d[\d\s().-]{7,20}\d/;
const PROFILE_LINK = /https?:\/\/|www\.|linkedin\.com|github\.com/i;
const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const DATE = new RegExp(`\\b(?:${MONTH}\\s+(?:19|20)\\d{2}|\\d{1,2}[/.-](?:19|20)\\d{2}|(?:19|20)\\d{2}[/.-]\\d{1,2}|(?:19|20)\\d{2})\\b`, 'i');
const BULLET = /^\s*[•·▪◦●‣*–-]\s*/;
const text = (value) => (typeof value === 'string' ? value.trim() : '');
const entries = (value) => (Array.isArray(value) ? value : []).filter(item => item && typeof item === 'object');
const countWords = (value) => (value.match(/[\p{L}\p{N}][\p{L}\p{N}'’+#./-]*/gu) || []).length;
const NOT_CONTENT = new Set(['photo', 'links', 'references', 'sectionOrder', 'id', 'type', 'theme', 'level']);
function contentLines(value, depth = 0) {
    if (typeof value === 'string')
        return value.split(/\n+/).map(line => line.trim().slice(0, 1000)).filter(Boolean);
    if (!value || typeof value !== 'object' || depth > 6)
        return [];
    if (Array.isArray(value))
        return value.flatMap(item => contentLines(item, depth + 1));
    return Object.entries(value).flatMap(([key, item]) => (NOT_CONTENT.has(key) ? [] : contentLines(item, depth + 1)));
}
function profileFromData(cv) {
    const contact = (cv.contact && typeof cv.contact === 'object' ? cv.contact : {});
    const roles = [...entries(cv.experience), ...entries(cv.projects), ...entries(cv.internship_volunteering)];
    const roleLines = roles.flatMap(role => [
        ...(Array.isArray(role.description) ? role.description : text(role.description).split(/\n+/)).map(text),
        text(role.summary),
    ]).map(line => line.replace(BULLET, '').slice(0, 1000)).filter(Boolean);
    const described = roles.filter(role => text(role.title) || text(role.company) || text(role.project_name) || text(role.involvement));
    const datable = described.filter(role => !text(role.project_name) && role.type !== 'Project');
    const dated = (role) => Boolean(text(role.start_date) || text(role.end_date));
    return {
        lines: contentLines(cv),
        email: EMAIL.test(text(contact.email)),
        otherContact: PHONE.test(text(contact.phone)) || contentLinks(contact.links),
        summaryWords: countWords(text(cv.summary)),
        experienceWords: described.length ? countWords(roleLines.join(' ')) : 0,
        hasEducation: entries(cv.education).some(item => (text(item.degree) || text(item.field)) && text(item.institution)),
        skillCount: entries(cv.skills).flatMap(group => (Array.isArray(group.skills) ? group.skills : [])).filter(skill => text(skill)).length,
        datedRoles: datable.length ? datable.filter(dated).length / datable.length : described.length ? 1 : 0,
        bullets: roleLines,
    };
}
function contentLinks(links) {
    return Boolean(links && typeof links === 'object' && Object.values(links).some(link => text(link)));
}
const HEADINGS = [
    ['summary', /^(?:(?:professional|career|executive|personal) )?(?:summary|profile|statement|objective)$|^about(?: me)?$/],
    ['experience', /^(?:(?:work|professional|employment|relevant|clinical|teaching|career|industry|volunteer|volunteering|key|personal|academic|selected) )*(?:experience|history|employment|projects?|internships?|volunteering)$/],
    ['education', /^(?:education|academic (?:background|qualifications)|qualifications)(?: (?:and|&) (?:training|qualifications|certifications))?$/],
    ['skills', /^(?:(?:technical|key|core|professional|clinical|relevant) )*(?:skills|competencies|technologies|expertise)(?: (?:and|&) [a-z]+)?$/],
    ['other', /^(?:certifications?|licen[cs]es?|awards?|languages|interests|hobbies|references|publications|courses|training|contact(?: (?:details|information))?|achievements)$/],
];
function headingOf(line) {
    if (line.length > 400)
        return null;
    const spaced = /^(?:\S ){3,}\S$/.test(line) ? line.replace(/ /g, '') : line;
    const [, label, rest] = /^([^:]{3,50})(?::\s*(.*))?$/.exec(spaced) || [];
    if (!label)
        return null;
    const name = label.toLowerCase().replace(/[^a-z& ]/g, ' ').replace(/\s+/g, ' ').trim();
    const match = HEADINGS.find(([, pattern]) => pattern.test(name));
    return match ? { section: match[0], rest: rest || '' } : null;
}
function profileFromText(content) {
    const lines = content.split(/\r?\n/).map(line => line.trim().slice(0, 1000)).filter(Boolean);
    const sections = { summary: [], experience: [], education: [], skills: [], other: [] };
    let current = null;
    const marked = [];
    let open = false;
    for (const line of lines) {
        const heading = headingOf(line);
        if (heading) {
            current = heading.section;
            open = false;
            if (heading.rest)
                sections[current].push(heading.rest);
            continue;
        }
        if (current)
            sections[current].push(line);
        if (BULLET.test(line)) {
            marked.push(line.replace(BULLET, ''));
            open = true;
        }
        // PDF extraction wraps long bullets onto following lines.
        else if (open && /^[a-z0-9(]/.test(line))
            marked[marked.length - 1] += ` ${line}`;
        else
            open = false;
    }
    const experience = sections.experience.join(' ');
    return {
        lines,
        email: EMAIL.test(content.slice(0, 60000)),
        otherContact: lines.slice(0, 15).some(line => PHONE.test(line)) || PROFILE_LINK.test(content),
        summaryWords: countWords(sections.summary.join(' ')),
        experienceWords: countWords(experience),
        hasEducation: countWords(sections.education.join(' ')) >= 3,
        skillCount: sections.skills.join(', ').split(/[,;|•·]/).filter(item => /[a-z]/i.test(item)).length,
        datedRoles: DATE.test(experience) ? 1 : 0,
        bullets: (marked.length ? marked : sections.experience.filter(line => countWords(line) >= 5 && !DATE.test(line))).map(line => line.slice(0, 1000)),
    };
}
/** True for amounts and outcomes; false for years, dates, phone numbers and product versions. */
function hasMeasurableResult(line) {
    const cleaned = line
        .replace(new RegExp(DATE.source.replace('|(?:19|20)\\d{2})', ')'), 'gi'), ' ')
        .replace(/\b24\/7\b/g, ' ')
        .replace(/\b(?:ISO|Python|Java|HTML|CSS|PHP|Office|Windows|Angular|Vue|Level|Grade|Phase|Tier|Band|Web|Version|v)\s?\d+(?:[.:]\d+)*/g, ' ')
        .replace(/(?<=\S\s)[A-Z]\w{0,30}\s\d{1,6}(?:\.\d{1,3})?(?![\d%,.])/g, ' ')
        .replace(/\b(?:19|20)\d{2}\b(?!\s+[a-z]{3,}s\b)/g, ' ');
    if (/(?:[$£€¥₹]|\b(?:USD|GBP|EUR|PKR|Rs\.?)\s?)\d/.test(cleaned))
        return true;
    if (/\d\s?(?:%|(?:percent|x|k|m|bn|ms|kg|km|gb|tb)\b)/i.test(cleaned))
        return true;
    if (/\b(?:doubled|tripled|quadrupled|halved)\b/i.test(cleaned))
        return true;
    const plain = cleaned.replace(/\+?\d[\d\s().-]{7,20}\d/g, ' ');
    return /\b\d{1,3}(?:,\d{3}){1,4}\b|\b\d{1,6}\+?\s+(?!(?:and|or|to|in|for|on|with|at|of|the|from|by|years?|yrs?)\b)[a-z][a-z-]{2,}/.test(plain);
}
const rule = (name, score, maxScore, passed, details) => ({ rule: name, passed, score: Math.max(0, Math.min(maxScore, Math.round(score))), maxScore, details });
const presence = (name, points, ok, found, missing) => rule(name, ok ? points : 0, points, ok, ok ? found : missing);
function checkATSRules(content, jobDescription, cvData) {
    const profile = cvData ? profileFromData(cvData) : profileFromText(content.slice(0, 60000));
    const { bullets } = profile;
    const allText = profile.lines.join(' ');
    const wordCount = countWords(allText);
    const distinctWords = new Set(allText.toLowerCase().match(/[\p{L}]{2,}/gu) || []).size;
    const hasSubstance = distinctWords >= 40;
    const recommendations = [];
    const advise = (item, advice) => { if (!item.passed)
        recommendations.push(advice); return item; };
    const contactScore = (profile.email ? 5 : 0) + (profile.otherContact ? 3 : 0);
    const sections = [{
            category: 'Essential sections',
            rules: [
                advise(rule('Contact details', contactScore, 8, contactScore === 8, contactScore === 8 ? 'Email and a phone number or profile link found' : profile.email ? 'Email found, but no phone number or profile link' : 'No email address found'), 'Add an email address and a phone number or profile link.'),
                advise(presence('Professional summary', 5, profile.summaryWords >= 10, 'Found', 'No summary with at least a sentence of content'), 'Add a two or three sentence summary of your background.'),
                advise(presence('Work experience or projects', 12, profile.experienceWords >= 12, 'Found, with descriptions', 'No role or project with a description of what you did'), 'Describe what you did in at least one role or project.'),
                advise(presence('Education', 5, profile.hasEducation, 'Found', 'No qualification with an institution found'), 'Add your education, or relevant training if you have no formal qualification.'),
                advise(presence('Skills', 5, profile.skillCount >= 3, `${profile.skillCount} skills listed`, 'Fewer than three skills listed'), 'Add a skills section with the skills you use.'),
                advise(rule('Dates on roles', profile.datedRoles * 5, 5, profile.datedRoles === 1, profile.datedRoles === 1 ? 'Dates found' : 'Some or all roles have no dates'), 'Add start and end dates to each role.'),
            ],
        }];
    const strong = bullets.filter(opensWithAction).length;
    const measured = bullets.filter(hasMeasurableResult).length;
    const detailed = bullets.filter(line => countWords(line) >= 7).length;
    const measuredTarget = Math.max(1, Math.min(3, Math.ceil(bullets.length / 4)));
    const strongShare = bullets.length ? strong / bullets.length : 0;
    sections.push({
        category: 'Experience quality',
        rules: [
            advise(rule('Action-led descriptions', Math.min(1, strongShare / 0.6) * 10 * Math.min(1, bullets.length / 3), 10, strongShare >= 0.6 && bullets.length >= 3, `${strong} of ${bullets.length} descriptions open with a clear action`), 'Open descriptions with what you did, such as "Trained", "Built" or "Reconciled".'),
            advise(rule('Measurable results', Math.min(1, measured / measuredTarget) * 10, 10, measured >= measuredTarget, measured ? `${measured} of ${bullets.length} descriptions include a quantity or result` : 'No quantities or results found. Dates are not counted'), 'Where you know the real figure, add scale or results. Only use numbers that are accurate and that you can explain.'),
            advise(rule('Enough detail', Math.min(1, detailed / 4) * 10, 10, detailed >= 4, `${detailed} descriptions have enough detail to understand the work`), 'Explain the task, how you did it and what changed, in at least four descriptions.'),
        ],
    });
    const misspelled = [...new Set((allText.match(MISSPELLINGS) || []).map(word => word.toLowerCase()))];
    const lengthScore = !hasSubstance ? 0 : wordCount > 1200 ? 5 : Math.min(1, wordCount / 300) * 10;
    sections.push({
        category: 'Length and spelling',
        rules: [
            advise(rule('CV length', lengthScore, 10, hasSubstance && wordCount >= 300 && wordCount <= 1200, `${wordCount} words. A typical range is 300 to 1,200`), wordCount > 1200 ? 'Shorten your CV to the most relevant work.' : 'Add more detail about your work. The CV is short.'),
            advise(rule('Common misspellings', hasSubstance ? 5 - misspelled.length * 2 : 0, 5, hasSubstance && !misspelled.length, misspelled.length ? `Check: ${misspelled.join(', ')}` : hasSubstance ? 'None of the misspellings we check for were found' : 'Not enough text to check'), misspelled.length ? `Correct these words: ${misspelled.join(', ')}.` : 'Add more text so spelling can be checked.'),
        ],
    });
    let keywordGaps;
    if (jobDescription?.trim()) {
        const keywords = (0, jobKeywords_1.jobKeywords)(jobDescription);
        if (keywords.length < 3)
            recommendations.push('Paste the full job description to compare your CV with the role.');
        else {
            const mentioned = (0, jobKeywords_1.keywordMatcher)(profile.lines);
            const missing = keywords.filter(item => !mentioned(item.keyword));
            const weigh = (items) => items.reduce((sum, item) => sum + item.weight, 0);
            const coverage = 1 - weigh(missing) / weigh(keywords);
            // Half the total, so a polished CV for a different job cannot look like a good match.
            const readiness = sections.flatMap(section => section.rules).reduce((sum, item) => sum + item.maxScore, 0);
            keywordGaps = missing.slice(0, 15).map(item => item.keyword);
            sections.push({
                category: 'Match to the job',
                rules: [advise(rule('Job keywords found in your CV', Math.min(1, coverage / 0.8) * readiness, readiness, coverage >= 0.6, `${keywords.length - missing.length} of ${keywords.length} terms found${keywordGaps.length ? `. Not found: ${keywordGaps.join(', ')}` : ''}`), `The job mentions ${keywordGaps.slice(0, 8).join(', ')}. Add a term only if you genuinely have that experience.`)],
            });
        }
    }
    const rules = sections.flatMap(section => section.rules);
    const maxScore = rules.reduce((sum, item) => sum + item.maxScore, 0);
    let overallScore = rules.reduce((sum, item) => sum + item.score, 0);
    const limit = wordCount < 60 ? 0.3 : wordCount < 120 ? 0.6 : 1;
    if (overallScore > maxScore * limit) {
        overallScore = Math.floor(maxScore * limit);
        recommendations.unshift(`Your score is limited to ${limit * 100}% because the CV has only ${wordCount} words.`);
    }
    return { overallScore, maxScore, percentage: maxScore ? Math.round((overallScore / maxScore) * 100) : 0, sections, recommendations, ...(keywordGaps ? { keywordGaps } : {}) };
}
