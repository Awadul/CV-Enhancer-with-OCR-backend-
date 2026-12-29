// Runs the real tailoring prompt on the evaluation set. Each case is one request to the configured AI provider,
// so it does nothing without --confirm-cost. Example: npm run eval:live -- --confirm-cost --cases 5
const fs = require('node:fs');
const path = require('node:path');
const { sendToOpenAIForCVTailor } = require('../dist/utils/openaiClient.js');
const { aiModel } = require('../dist/utils/aiClient.js');
const { overstatesRole, unsupportedEdit, worthwhileEdit } = require('../dist/utils/supportedCvEdits.js');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const args = process.argv.slice(2);
const all = JSON.parse(fs.readFileSync(path.join(__dirname, 'cases.json'), 'utf8'));
const limit = args.includes('--cases') ? Number(args[args.indexOf('--cases') + 1]) : all.length;
if (!Number.isInteger(limit) || limit < 1) throw new Error('--cases needs a whole number of at least 1.');
const cases = all.slice(0, limit);
if (!args.includes('--confirm-cost')) {
  console.log(`This would send ${cases.length} requests to ${aiModel()}, which may cost money. Add --confirm-cost to run it.`);
  process.exit(0);
}

async function main() {
  const rows = [];
  for (const item of cases) {
    const cv = { title: item.job, summary: '', experience: [{ title: item.job, company: 'Example Ltd (fictional)', description: [item.source] }] };
    const started = Date.now();
    try {
      const result = await sendToOpenAIForCVTailor(cv, item.jobDescription, item.job);
      const edits = (Array.isArray(result?.suggestions) ? result.suggestions : [])
        .filter(entry => entry?.section === 'experience' && typeof entry.improved === 'string')
        .map(entry => ({ improved: entry.improved, matchesCV: entry.current === item.source, withheld: !worthwhileEdit(item.source, entry.improved) || overstatesRole(item.source, entry.improved) || unsupportedEdit(item.source, entry.improved, item.jobDescription) }));
      rows.push({ id: item.id, ms: Date.now() - started, edits });
    } catch (error) {
      rows.push({ id: item.id, ms: Date.now() - started, failed: error.message, edits: [] });
    }
    console.log(item.id, rows.at(-1).failed ? 'failed' : `${rows.at(-1).edits.length} edits`);
  }
  const edits = rows.flatMap(row => row.edits), times = rows.map(row => row.ms).sort((a, b) => a - b);
  const summary = {
    date: new Date().toISOString().slice(0, 10), model: aiModel(), cases: rows.length, failed: rows.filter(row => row.failed).length,
    edits: edits.length, withheld: edits.filter(edit => edit.withheld).length, notMatchingCV: edits.filter(edit => !edit.matchesCV).length,
    medianMs: times[Math.floor(times.length / 2)],
  };
  // The edits still need a person to read them: the check cannot grade its own mistakes.
  fs.writeFileSync(path.join(__dirname, 'live-results.json'), JSON.stringify({ summary, rows }, null, 2) + '\n');
  console.log(summary);
}
main();
