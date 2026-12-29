// Runs the real tailoring prompt on the evaluation set, then the same checks the app applies before showing
// an edit. Each case is one request to the first configured AI provider, so it does nothing without
// --confirm-cost. A run that stops, for example at a daily limit, continues with --resume.
// To measure another provider, leave the earlier keys empty: GROQ_API_KEY= npm run eval:live -- ...
// Example: npm run eval:live -- --confirm-cost --cases 5
const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '../.env'), quiet: true });
// One provider only: the app moves to the next one when a limit is reached, which would mix two models' answers.
const keys = ['GROQ_API_KEY', 'GEMINI_API_KEY', 'OPENAI_API_KEY'];
const used = keys.find(key => process.env[key]);
for (const key of keys) if (key !== used) delete process.env[key];
const { sendToOpenAIForCVTailor } = require('../dist/utils/openaiClient.js');
const { AIBusyError, aiModel } = require('../dist/utils/aiClient.js');
const { reviewableSuggestions, supportedSummary } = require('../dist/utils/jobFit.js');

const PACE_MS = used === 'GROQ_API_KEY' ? 16_000 : 6_000; // Groq's free plan allows 8,000 tokens a minute
const args = process.argv.slice(2);
const all = JSON.parse(fs.readFileSync(path.join(__dirname, 'cases.json'), 'utf8'));
const limit = args.includes('--cases') ? Number(args[args.indexOf('--cases') + 1]) : all.length;
if (!Number.isInteger(limit) || limit < 1) throw new Error('--cases needs a whole number of at least 1.');
const model = aiModel();
const OUTPUT = path.join(__dirname, `live-results.${model.replace(/[^\w.-]/g, '-')}.json`);
const previous = args.includes('--resume') && fs.existsSync(OUTPUT) ? JSON.parse(fs.readFileSync(OUTPUT, 'utf8')) : null;
if (previous && previous.summary.model !== model) throw new Error(`The saved run used ${previous.summary.model}, not ${model}.`);
const rows = previous ? previous.rows.filter(row => !row.failed) : [];
const cases = all.slice(0, limit).filter(item => !rows.some(row => row.id === item.id));
if (!args.includes('--confirm-cost')) {
  console.log(`This would send ${cases.length} requests to ${model}, which may cost money. Add --confirm-cost to run it.`);
  process.exit(0);
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The CV a case describes: a clear line and a vague one, with no summary. */
const caseCV = item => ({ title: item.job, summary: '', experience: [{ title: item.job, company: 'Example Ltd', description: [item.source, item.weak] }] });

async function ask(item) {
  for (let attempt = 0; ; attempt++) {
    const started = Date.now();
    try {
      return { result: await sendToOpenAIForCVTailor(caseCV(item), item.jobDescription, item.job), ms: Date.now() - started };
    } catch (error) {
      if (!(error instanceof AIBusyError) || attempt >= 4) throw error;
      await wait(20_000);
    }
  }
}

/** What the app would show, worked out from the saved answers so an old run can be graded with today's checks. */
function grade(row) {
  const item = all.find(entry => entry.id === row.id), cv = caseCV(item);
  if (row.summary) row.summary.shown = supportedSummary(cv, row.summary.proposed, item.jobDescription);
  // One at a time, to see which edits the app keeps. Reorderings come from code, not the model, so they are left out.
  for (const edit of row.edits) edit.shown = reviewableSuggestions(cv, [{ itemLabel: '', reason: '', ...edit }], item.jobDescription, ['description']).some(kept => kept.field === 'description');
}

function save() {
  rows.forEach(grade);
  const edits = rows.flatMap(row => row.edits), times = rows.filter(row => !row.failed).map(row => row.ms).sort((a, b) => a - b);
  const summaries = rows.filter(row => row.summary?.proposed);
  const summary = {
    date: new Date().toLocaleDateString('en-CA'), model, cases: rows.length, failed: rows.filter(row => row.failed).length,
    editsProposed: edits.length, editsShown: edits.filter(edit => edit.shown).length,
    summariesProposed: summaries.length, summariesChanged: summaries.filter(row => row.summary.shown !== row.summary.proposed).length,
    medianMs: times[Math.floor(times.length / 2)] ?? null,
  };
  fs.writeFileSync(OUTPUT, JSON.stringify({ summary, rows }, null, 2) + '\n');
  return summary;
}

async function main() {
  for (const [index, item] of cases.entries()) {
    if (index) await wait(PACE_MS);
    try {
      const { result, ms } = await ask(item);
      const cv = caseCV(item);
      const proposed = Array.isArray(result?.suggestions) ? result.suggestions : [];
      const edits = proposed.map(entry => ({
        section: entry?.section, field: entry?.field, itemIndex: entry?.itemIndex, current: entry?.current, improved: entry?.improved, matchesCV: cv.experience[0].description.includes(entry?.current),
      }));
      if (!result?.summary && !proposed.length) throw new Error('The reply was empty or unreadable.');
      rows.push({ id: item.id, ms, summary: { proposed: result.summary || '' }, edits });
    } catch (error) {
      if (error instanceof AIBusyError) { console.log('Stopped at a limit. Run again later with --resume.'); break; }
      rows.push({ id: item.id, ms: 0, failed: error.message, edits: [] });
    }
    save();
    console.log(item.id, rows.at(-1).failed ?? `${rows.at(-1).edits.length} edits`);
  }
  console.log(save());
}
main();
