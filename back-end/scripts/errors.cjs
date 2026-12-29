// Prints the failures recorded by src/utils/errorReports.ts, most recent first, with repeats grouped.
//   npm run errors              everything recorded
//   npm run errors -- 24        the last 24 hours
//   npm run errors -- 24 -v     with the code locations
const fs = require('node:fs');
const path = require('node:path');

const folder = process.env.ERROR_LOG_FOLDER || path.join(__dirname, '../logs');
const args = process.argv.slice(2);
const hours = Number(args.find(arg => Number(arg) > 0)) || Infinity;
const groups = new Map();
for (const name of ['errors.log.old', 'errors.log', 'browser-errors.log.old', 'browser-errors.log']) {
  const file = path.join(folder, name);
  if (!fs.existsSync(file)) continue;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    let entry;
    try { entry = JSON.parse(line); } catch { continue; } // the last line can be half written
    if (Date.now() - Date.parse(entry.at) > hours * 3_600_000) continue;
    const key = JSON.stringify([entry.source, entry.what, entry.where, entry.name, entry.code, entry.message.replace(/\d+/g, '#')]);
    const seen = groups.get(key);
    groups.set(key, { ...entry, count: (seen?.count ?? 0) + 1, first: seen?.first ?? entry.at });
  }
}
const time = value => new Date(value).toLocaleString();
const sorted = [...groups.values()].sort((a, b) => b.at.localeCompare(a.at));
for (const item of sorted) {
  console.log(`\n${item.count}x  ${item.what}${item.where ? `  (${item.where})` : ''}  [${item.source}]`);
  console.log(`    ${[item.name, item.status, item.code].filter(Boolean).join(' ')}: ${item.message}`);
  console.log(`    last ${time(item.at)}${item.count > 1 ? `, first ${time(item.first)}` : ''}`);
  if (args.includes('-v')) for (const line of item.stack) console.log(`      ${line}`);
}
const total = sorted.reduce((sum, item) => sum + item.count, 0);
const period = hours === Infinity ? '' : ` in the last ${hours} hours`;
console.log(total ? `\n${total} failures of ${sorted.length} kinds${period}.` : `No failures recorded${period}.`);
