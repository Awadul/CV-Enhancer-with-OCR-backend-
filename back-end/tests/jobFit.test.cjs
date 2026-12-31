const { test } = require('node:test');
const assert = require('node:assert/strict');
const { jobTerms, reviewableSuggestions, supportedSummary } = require('../dist/utils/jobFit.js');

const job = 'Requirements: React, Node.js and PostgreSQL. Kubernetes is essential.';
const cv = (change = {}) => ({
  title: 'Web Developer', summary: '',
  experience: [{ title: 'Web Developer', company: 'Sample Retail', start_date: '2019', description: ['Ordered office stock', 'Built the shop in React and Node.js for 40 staff', 'Answered support calls'] }],
  skills: [{ category: 'Tools', skills: ['Excel', 'React', 'Figma', 'PostgreSQL'] }], ...change,
});
const suggest = (data, proposed = []) => reviewableSuggestions(data, proposed, job, ['description']);
const edit = (current, improved, change = {}) => ({ section: 'experience', field: 'description', itemIndex: 0, itemLabel: 'x', current, improved, reason: 'y', ...change });

test('a CV that needs no rewording still leads with what the job asks for', () => {
  const [lines, skills, ...rest] = suggest(cv());
  assert.deepEqual(rest, []);
  assert.deepEqual([lines.section, lines.field, lines.order], ['experience', 'order', [1, 0, 2]]);
  assert.equal(lines.improved, 'Built the shop in React and Node.js for 40 staff\nOrdered office stock\nAnswered support calls');
  assert.deepEqual([skills.section, skills.field, skills.order], ['skills', 'skills', [1, 3, 0, 2]]);
  assert.equal(skills.improved, 'React, PostgreSQL, Excel, Figma');
});
test('reordering never adds, drops or rewords anything', () => {
  for (const { current, improved, field } of suggest(cv())) {
    const split = value => value.split(field === 'order' ? '\n' : ', ').sort();
    assert.deepEqual(split(improved), split(current));
  }
});
test('nothing is suggested when the most relevant line and skills are already first', () => {
  assert.deepEqual(suggest(cv({ experience: [{ description: ['Built the shop in React', 'Ordered stock', 'Used Node.js'] }], skills: [{ skills: ['React', 'Excel'] }] })), []);
});
test('incomplete CV sections are skipped', () => {
  for (const change of [{ experience: null, skills: null }, { experience: [null, { description: 'text' }, { description: ['a', 2] }], skills: [{}, { skills: 'React' }] }]) assert.deepEqual(suggest(cv(change)), []);
});
test('model edits are still checked, and may not drop a named tool', () => {
  const line = 'Built the shop in React and Node.js for 40 staff';
  const stock = 'Was responsible for ordering office stock';
  const data = cv();
  data.experience[0].description[0] = stock;
  const kept = suggest(data, [
    edit(line, 'Built the Node.js shop for 40 staff'), edit(line, 'Built the shop in React and Node.js on Kubernetes for 40 staff'),
    edit(stock, 'Ordered office stock'), edit('Excel, React', 'React', { section: 'skills', field: 'skills' }),
  ]).filter(item => !item.order);
  assert.deepEqual(kept.map(item => item.improved), ['Ordered office stock']);
});
test('tailoring keeps the applicant’s level of responsibility and checks against the actual CV', () => {
  const current = 'Worked on Redis caching and reduced p95 API latency from 780 ms to 310 ms in load tests.';
  const data = cv({ experience: [{ description: [current] }], skills: [] });
  const overstated = 'Implemented Redis caching and reduced p95 API latency from 780 ms to 310 ms in load tests.';
  const faithful = 'Contributed to Redis caching and reduced p95 API latency from 780 ms to 310 ms in load tests.';
  assert.deepEqual(suggest(data, [
    edit(current, overstated),
    edit(overstated, 'Reduced p95 API latency from 780 ms to 310 ms by implementing Redis caching in load tests.'),
    edit(current, faithful),
  ]).map(item => item.improved), [faithful]);
});
test('a new summary may use only the words of the CV', () => {
  const good = 'Web Developer who built the shop in React and Node.js for 40 staff.';
  assert.equal(supportedSummary(cv(), good, job), good);
  assert.equal(supportedSummary(cv(), 'Web Developer building the shop in React and Node.js.', job), 'Web Developer building the shop in React and Node.js.');
  assert.equal(supportedSummary(cv(), `${good} Enjoys tackling complex problems with clean code.`, job), good);
  for (const invented of ['Senior developer with Kubernetes experience.', 'Web Developer with 2019 projects.', 'Passionate and creative developer.', undefined, 42]) assert.equal(supportedSummary(cv(), invented, job), '');
});
test('an existing summary is kept when the rewrite adds a claim or loses a figure', () => {
  const summary = 'Web developer with 6 years building shops for retail teams.';
  const data = cv({ summary });
  assert.equal(supportedSummary(data, 'Web developer who built the shop in React.', job), summary);
  assert.equal(supportedSummary(data, 'Expert web developer with 6 years building shops.', job), summary);
  assert.equal(supportedSummary(data, 'Web developer building shops for retail teams for 6 years.', job), 'Web developer building shops for retail teams for 6 years.');
});
test('missing job terms are named, not filled in', () => {
  const { found, missing } = jobTerms(cv(), job);
  assert.ok(['React', 'Node.js', 'PostgreSQL'].every(term => found.includes(term)));
  assert.deepEqual(missing, ['Kubernetes']);
});
