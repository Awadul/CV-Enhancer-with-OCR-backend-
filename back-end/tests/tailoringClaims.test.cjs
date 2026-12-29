const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { unsupportedEdit } = require('../dist/utils/supportedCvEdits.js');
const bad = (source, proposed, job) => unsupportedEdit(source, proposed, job) !== null;
test('blocks job requirements unsupported by the original entry',()=>{assert.equal(bad('Built a React task interface.','Built an accessible React task interface.','Build accessible React interfaces.'),true);assert.equal(bad('Built a React task interface.','Built a React interface using PostgreSQL.','Use PostgreSQL.'),true);});
test('allows supported facts and faithful rewording',()=>{assert.equal(bad('Built accessible React interfaces.','Developed accessible React interfaces.','Build accessible React interfaces.'),false);});
test('blocks unsupported quantities and leadership',()=>{assert.equal(bad('Built a task app.','Led delivery and improved performance by 40%.','Build applications.'),true);assert.equal(bad('Reduced load time by 40%.','Load time reduced by 40%.','Improve load time.'),false);});

test('numeric substrings cannot support a different claimed metric',()=>{assert.equal(bad('Processed 140 records.','Processed 40 records.','Process records.'),true);});
test('a full stop does not hide an unsupported job requirement',()=>{assert.equal(bad('Built a task app.','Built a task app using PostgreSQL.','Need PostgreSQL, Docker'),true);});
test('the evaluation set is well formed and its published results are current', () => {
  const { report } = require('../evaluation/claimGuard.cjs');
  const { results, markdown } = report();
  assert.equal(fs.readFileSync(path.join(__dirname, '../evaluation/RESULTS.md'), 'utf8').replace(/\r\n/g, '\n'), markdown);
  const { caught, invented, kept, honest } = results['evidence check'];
  assert.equal(invented, 60); assert.equal(honest, 60);
  assert.ok(caught / invented >= 0.95, 'the claim check withholds fewer invented claims than before');
  assert.ok(kept / honest >= 0.9, 'the claim check withholds more honest edits than before');
});
test('server errors never include internal details', () => {
  const folder = path.join(__dirname, '../src/controllers');
  for (const file of fs.readdirSync(folder)) assert.doesNotMatch(fs.readFileSync(path.join(folder, file), 'utf8'), /status\(5\d\d\)\.json\([^\n]*(?:error|err)(?: as Error)?\)?\.message/, file);
});
