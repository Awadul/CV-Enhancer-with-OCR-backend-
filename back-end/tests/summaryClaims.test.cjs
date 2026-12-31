const { test } = require('node:test');
const assert = require('node:assert/strict');
const { supportedSummary } = require('../dist/utils/jobFit.js');
const { joinsFacts, withoutJoinedFacts } = require('../dist/utils/supportedCvEdits.js');
const { supportedPolishSuggestions } = require('../dist/controllers/resumePolishController.js');
const cases = require('../evaluation/summaryCases.json');

const caseCV = item => ({ title: item.title, summary: '', experience: [{ title: item.title, company: 'Example Ltd', description: item.lines }] });
const cv = (change = {}) => ({
  title: 'Developer', summary: '',
  experience: [
    { title: 'Developer', company: 'Sample Retail', start_date: '2019', description: ['Built the shop in React', 'Wrote Jest tests for the checkout', 'Helped with moving the orders API to Go'] },
    { title: 'Intern', company: 'Example Ltd', description: 'Fixed bugs in a Python script\nAnswered 30 support emails a week' },
  ],
  projects: [{ project_name: 'Tracker', description: ['Made a task tracker with SQLite'] }],
  skills: [{ category: 'Tools', skills: ['React', 'Docker', 'Figma'] }], ...change,
});
const kept = text => withoutJoinedFacts(cv(), text);

test('honest summaries are kept and merged ones are not', () => {
  for (const item of cases) {
    for (const summary of item.honest) assert.equal(supportedSummary(caseCV(item), summary), summary);
    for (const summary of item.merged) assert.notEqual(supportedSummary(caseCV(item), summary), summary, summary);
  }
});
test('only the merged part of a sentence is dropped, and it still reads as a sentence', () => {
  assert.equal(kept('Developer who built the shop in React, wrote Jest tests in Python and answered support emails.'), 'Developer who built the shop in React and answered support emails.');
  assert.equal(kept('Developer who built the shop in React and Python. Developer who wrote Jest tests.'), 'Developer who wrote Jest tests.');
  assert.equal(kept('Developer building the shop in Python.'), '', 'without "who" the sentence cannot be shortened safely');
});
test('details may come from the job, project or skill group a line belongs to', () => {
  for (const text of ['Developer who built the shop in React at Sample Retail.', 'Developer who made the Tracker task tracker with SQLite.', 'Developer with React, Docker and Figma experience.', 'Developer experienced in React and Python.']) assert.equal(kept(text), text);
  for (const text of ['Developer who built the shop in React at Example Ltd.', 'Developer who built the shop in React and Docker.']) assert.equal(kept(text), '', text);
});
test('help given is not turned into work done alone', () => {
  assert.equal(kept('Developer who moved the orders API to Go.'), '');
  assert.equal(kept('Developer who helped move the orders API to Go.'), 'Developer who helped move the orders API to Go.');
});
test('short verbs match in every form', () => {
  const data = { title: 'Engineer', experience: [{ title: 'Engineer', description: ['Was responsible for visiting the site and taking photos', 'Moved old endpoints to Python'] }] };
  for (const text of ['Engineer who took photos.', 'Engineer who moved old endpoints to Python.']) assert.equal(supportedSummary(data, text), text);
});
test('a summary preserves an explicitly limited role', () => {
  const data = { title: 'Engineer', experience: [{ description: ['Worked on moving old endpoints to Python'] }] };
  assert.equal(supportedSummary(data, 'Engineer who moved old endpoints to Python.'), '');
  const faithful = 'Engineer who worked on moving old endpoints to Python.';
  assert.equal(supportedSummary(data, faithful), faithful);
});
test('a figure stays with what it counted', () => {
  assert.equal(kept('Developer who answered 30 support emails a week.'), 'Developer who answered 30 support emails a week.');
  for (const text of ['Developer who fixed 30 bugs in a Python script.', 'Developer with 30 Jest tests.', 'Developer who wrote Jest tests each week.']) assert.equal(kept(text), '', text);
});
test('a rewritten summary may keep its own facts but not merge others', () => {
  const data = cv({ summary: 'Developer with 6 years building shops for retail teams.' });
  assert.equal(joinsFacts(data, 'Developer building shops for retail teams for 6 years.'), false);
  const merged = 'Developer with 6 years building shops for retail teams in Python.';
  assert.equal(supportedSummary(data, merged), data.summary);
  const polish = improved => supportedPolishSuggestions({ suggestions: [{ section: 'summary', field: 'summary', current: data.summary, improved, reason: 'x' }] }, data).length;
  assert.deepEqual([polish(merged), polish('Developer building shops for retail teams for 6 years.')], [0, 1]);
});
test('odd input is safe', () => {
  for (const data of [{}, { experience: null, skills: 'x' }, { experience: [null, { description: 4 }] }]) for (const text of ['', '...', 'who', 'Developer who ', 'a, b and c']) assert.equal(typeof withoutJoinedFacts(data, text), 'string');
});
