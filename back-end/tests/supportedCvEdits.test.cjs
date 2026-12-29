const { test } = require('node:test');
const assert = require('node:assert/strict');
const { overstatesRole, supportedCvEdits, unsupportedEdit, worthwhileEdit } = require('../dist/utils/supportedCvEdits.js');
const { createFixATSController } = require('../dist/controllers/fixATSController.js');

const cv = () => ({
  first_name: 'Sam', last_name: 'Rivera', title: 'Developer', photo: 'data:x', contact: { email: 'sam@example.test', phone: '555 0142' },
  summary: 'Developer who builds internal tools with React.',
  experience: [
    { title: 'Developer', company: 'Example Ltd', type: 'Full-time', start_date: 'Jan 2020', end_date: 'Present', description: ['Worked on React dashboards for the support team', 'Responsible for writing API tests', 'Cut report time by 40%'] },
    { title: 'Intern', company: 'Sample Co', start_date: '2019', end_date: '2019', description: ['Fixed bugs in a Python script'] },
  ],
  projects: [{ project_name: 'Tracker', description: 'Made a task tracker\nUsed SQLite for storage' }],
  education: [{ degree: 'BSc', field: 'Computing', institution: 'Example University' }],
  skills: [{ category: 'Frontend', skills: ['React', 'CSS'], level: 'Advanced' }, { category: 'Other', skills: ['Git'] }],
  languages_spoken: ['English'], customSections: [{ id: 'c1', title: 'Talks', entries: [{ title: 'Meetup', points: ['Spoke about testing'] }] }],
});
const run = (edit, job, reported = []) => { const before = cv(), after = cv(); edit(after); const result = supportedCvEdits(before, after, reported, job); assert.deepEqual(before, cv(), 'input was mutated'); return result; };
const bullets = result => result.fixedCvData.experience[0].description;

test('faithful rewording, reordering and date formatting are kept', () => {
  const result = run(after => {
    after.experience[0].description = ['Wrote API tests', 'Built React dashboards for the support team', 'Cut report time by 40%'];
    after.experience[0].start_date = '2020-01';
    after.summary = 'Developer building internal React tools.';
  });
  assert.deepEqual(bullets(result), ['Wrote API tests', 'Built React dashboards for the support team', 'Cut report time by 40%']);
  assert.equal(result.fixedCvData.experience[0].start_date, '2020-01');
  assert.equal(result.fixedCvData.summary, 'Developer building internal React tools.');
  assert.deepEqual(result.withheld, []);
  assert.equal(result.changes.length, 4);
});
test('a summary may not join details from different parts of the CV', () => {
  // The only Python in this CV is a bug fix in a script.
  const result = run(after => { after.summary = 'Developer building internal tools with React and Python.'; });
  assert.equal(result.fixedCvData.summary, cv().summary);
  assert.match(result.withheld[0].reason, /Joins details/);
});
test('invented numbers, results, tools and standing are withheld and the original line stays', () => {
  for (const line of ['Built React dashboards for 12 support agents', 'Built React dashboards for ten support agents', 'Built React dashboards for the support team, improving efficiency', 'Built React and Kubernetes dashboards for the support team', 'Built React dashboards for the support team in Snowflake', 'Led React dashboards for the support team', 'Built scalable React dashboards for the support team', 'Cut React dashboard time for the support team by 40%', 'Built React dashboards for the support team with Python']) {
    const result = run(after => { after.experience[0].description[0] = line; });
    assert.deepEqual(result.fixedCvData, cv(), line);
    assert.equal(result.changes.length, 0, line);
    assert.equal(result.withheld.length, 1, line);
    assert.equal(result.withheld[0].proposed, line);
  }
});
test('job requirements the entry does not show are withheld, including lower-case ones', () => {
  const result = run(after => { after.experience[0].description[0] = 'Built React dashboards for the support team using observability practices'; }, 'You need observability and incident response experience.');
  assert.deepEqual(bullets(result), cv().experience[0].description);
  assert.match(result.withheld[0].reason, /observability/);
});
test('ordinary wording shared with a job description is not mistaken for a claim', () => {
  const job = 'You will collaborate across teams, document APIs, ensure quality, deliver features and review code with Node.js.';
  for (const [before, after] of [['Made docs for the API', 'Documented the API clearly for the team'], ['Worked on releases', 'Supported software releases across the team'], ['Was in charge of code reviews', 'Reviewed code for the team'], ['Set up node js server', 'Configured a Node.js server']]) assert.equal(unsupportedEdit(before, after, job), null, after);
  for (const after of ['Automated releases', 'Coordinated releases using Jenkins', 'Released software, cutting delays']) assert.ok(unsupportedEdit('Worked on releases', after, job), after);
});
test('an invented purpose and a bigger role are recognised', () => {
  assert.ok(unsupportedEdit('Was involved in the hygiene audit', 'Took part in the hygiene audit to ensure compliance'));
  assert.equal(overstatesRole('Helped with entering orders', 'Entered orders'), true);
  assert.equal(overstatesRole('Was involved in the audit', 'Conducted the audit'), true);
  assert.equal(overstatesRole('Helped with entering orders', 'Helped enter orders'), false);
  assert.equal(overstatesRole('Was responsible for the rota', 'Wrote the rota'), false);
  assert.equal(overstatesRole('Gave customer support by phone', 'Answered customer calls'), false);
});
test('suggestions that lose a figure or change nothing are not worth showing', () => {
  assert.equal(worthwhileEdit('Reduced load time from 9 seconds to 2 seconds by indexing tables', 'Indexed tables for reports'), false);
  assert.equal(worthwhileEdit('Wrote tests for billing', 'Wrote tests for billing.'), false);
  assert.equal(worthwhileEdit('Helped move the site to TypeScript', 'Helped move site to TypeScript'), false);
  assert.equal(worthwhileEdit('Was responsible for the rota for 12 staff', 'Wrote the rota for 12 staff'), true);
});
test('phone numbers and dates do not support a claimed quantity', () => {
  for (const summary of ['Developer with 2020 projects built with React.', 'Developer who served 555 users with React.', 'Developer with five years building React tools.']) assert.equal(run(after => { after.summary = summary; }).fixedCvData.summary, cv().summary, summary);
});
test('facts and identity cannot be changed or filled in', () => {
  const result = run(after => {
    after.first_name = 'Alex'; after.title = 'Senior Developer'; after.contact.email = 'other@example.test'; after.languages_spoken = ['English', 'French'];
    after.experience[0].title = 'Senior Developer'; after.experience[0].company = 'Bigger Ltd'; after.experience[1].end_date = '2020';
    after.education[0].degree = 'MSc'; after.education[0].start_date = '2015';
  });
  assert.deepEqual(result.fixedCvData, cv());
  assert.ok(result.withheld.length >= 5);
});
test('new roles are not added and omitted content is never lost silently', () => {
  const added = run(after => { after.experience.push({ title: 'CTO', company: 'Fake', description: ['Ran things'] }); after.certifications = [{ name: 'AWS Certified' }]; });
  assert.deepEqual(added.fixedCvData, cv()); assert.equal(added.withheld.length, 2);
  const dropped = run(after => { after.experience.pop(); after.skills = [{ category: 'Frontend', skills: ['CSS'] }]; delete after.projects; delete after.education; });
  assert.equal(dropped.fixedCvData.experience.length, 2);
  assert.deepEqual(dropped.fixedCvData.projects, cv().projects);
  assert.deepEqual(dropped.fixedCvData.skills.flatMap(group => group.skills).sort(), ['CSS', 'Git', 'React']);
  assert.equal(dropped.fixedCvData.skills[0].level, 'Advanced');
});
test('reordered roles are matched by identity, not position', () => {
  const result = run(after => { after.experience.reverse(); after.experience[0].description = ['Resolved bugs in a Python script']; });
  assert.deepEqual(result.fixedCvData.experience.map(role => role.company), ['Example Ltd', 'Sample Co']);
  assert.deepEqual(result.fixedCvData.experience[1].description, ['Resolved bugs in a Python script']);
});
test('a removed line is disclosed, and kept if it was merged into a rejected edit', () => {
  const removed = run(after => { after.experience[0].description.splice(1, 1); });
  assert.deepEqual(removed.changes.map(change => [change.type, change.before]), [['removed', 'Responsible for writing API tests']]);
  const merged = run(after => { after.experience[0].description = ['Built React dashboards and API tests for 9 teams', 'Cut report time by 40%']; });
  assert.deepEqual([...bullets(merged)].sort(), [...cv().experience[0].description].sort());
});
test('skills must appear somewhere in the CV', () => {
  const result = run(after => { after.skills[1].skills = ['Git', 'Python', 'SQLite', 'Docker', 'Java']; after.skills[0].level = 'Expert'; }, 'Docker, Java and SQLite');
  assert.deepEqual(result.fixedCvData.skills[1].skills, ['Git', 'Python', 'SQLite']);
  assert.equal(result.fixedCvData.skills[0].level, 'Advanced');
  assert.deepEqual(result.withheld.map(edit => edit.proposed), ['Docker', 'Java']);
});
test('the preview describes the real difference, not what the model reports', () => {
  const result = run(after => { after.experience[1].description = ['Resolved bugs in a Python script']; }, '', [
    { after: 'Something never applied', reason: 'x', type: 'added' }, { after: 'Resolved bugs in a Python script', reason: 'Clearer verb', type: 'added' }, null]);
  assert.equal(result.changes.length, 1);
  assert.deepEqual([result.changes[0].before, result.changes[0].after, result.changes[0].reason], ['Fixed bugs in a Python script', 'Resolved bugs in a Python script', 'Clearer verb']);
});
test('project text and custom sections keep their format', () => {
  const result = run(after => { after.projects[0].description = ['Built a task tracker', 'Used SQLite for storage']; after.customSections[0].entries[0].points = ['Presented about testing']; });
  assert.equal(result.fixedCvData.projects[0].description, 'Built a task tracker\nUsed SQLite for storage');
  assert.deepEqual(result.fixedCvData.customSections[0].entries[0].points, ['Presented about testing']);
});
test('text in a script the check cannot read is withheld', () => {
  assert.ok(unsupportedEdit('Built tools', 'Built tools میں ماہر'));
  assert.equal(unsupportedEdit('Manage budgets', 'Managed budgets'), null);
});
test('malformed model output leaves the CV unchanged', () => {
  for (const bad of [{}, { experience: 'x', skills: [null, 'x'], summary: 4 }, { experience: [null, 5], skills: [{ skills: 'React' }], customSections: [null] }]) assert.deepEqual(supportedCvEdits(cv(), bad, 'x').fixedCvData, cv());
});
test('the endpoint returns checked edits and reports failure as failure', async () => {
  const call = async generate => { const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } }; const log = console.error; console.error = () => {}; try { await createFixATSController(generate)({ body: { cvData: cv() } }, res); } finally { console.error = log; } return res; };
  const good = await call(async () => ({ fixedCvData: { ...cv(), summary: 'Award-winning developer.' }, changes: [] }));
  assert.equal(good.body.fixedCvData.summary, cv().summary); assert.equal(good.body.withheld.length, 1);
  assert.equal((await call(async () => { throw new SyntaxError('cut off'); })).code, 502);
  assert.equal((await call(async () => ({}))).code, 502);
});

const { createTrimController } = require('../dist/controllers/trimToOnePageController.js');
const full = () => ({ ...cv(), languages_spoken: ['English', { language: 'French', level: 'B1' }], references: [{ name: 'Pat Lee', email: 'pat@example.test' }] });
const trim = (edit, reported = []) => { const before = full(), after = full(); edit(after); const result = supportedCvEdits(before, after, reported, '', 'trim'); assert.deepEqual(before, full(), 'input was mutated'); return result; };

test('a duplicated line is kept, or its removal is disclosed', () => {
  const twice = { experience: [{ title: 'A', company: 'B', description: ['Wrote tests', 'Wrote tests', 'Fixed bugs'] }] };
  for (const mode of ['fix', 'trim']) {
    assert.deepEqual(supportedCvEdits(twice, structuredClone(twice), [], '', mode).fixedCvData, twice);
    const once = structuredClone(twice); once.experience[0].description.shift();
    const result = supportedCvEdits(twice, once, [], '', mode);
    assert.deepEqual(result.fixedCvData, once);
    assert.deepEqual(result.changes.map(change => change.before), ['Wrote tests']);
  }
});
test('trimming keeps shorter faithful text and discloses every removal', () => {
  const result = trim(after => {
    after.experience[0].description = ['Cut report time by 40%', 'Built React dashboards for support'];
    after.projects = []; after.skills = [{ category: 'Frontend', skills: ['React'] }];
    after.languages_spoken = ['English']; after.references = [];
  });
  assert.deepEqual(result.fixedCvData.experience[0].description, ['Built React dashboards for support', 'Cut report time by 40%'], 'original order');
  assert.deepEqual(result.fixedCvData.projects, []);
  assert.deepEqual(result.fixedCvData.skills, [{ category: 'Frontend', skills: ['React'], level: 'Advanced' }]);
  assert.deepEqual(result.fixedCvData.languages_spoken, ['English']);
  assert.equal(result.changes.filter(change => change.type === 'removed').length, 6);
  assert.equal(result.changes.length, 7);
  assert.ok(result.changes.some(change => /task tracker/.test(change.before)));
  assert.equal(result.stats.bulletsRemoved, 1);
  assert.ok(result.stats.wordsSaved > 0);
  assert.deepEqual(result.withheld, []);
});
test('the stated reason for a removal is shown only for that line', () => {
  const line = 'Responsible for writing API tests';
  const result = trim(after => { after.experience[0].description.splice(1, 1); after.references = []; }, [{ type: 'removed', before: line, after: null, reason: 'Least specific' }]);
  assert.deepEqual(result.changes.map(change => change.reason), ['Least specific', 'Removed from this entry.']);
});
test('trimming never adds, lengthens or invents', () => {
  for (const line of ['Worked on many React dashboards for the whole support team', 'React dashboards for 9 teams', 'Led React dashboards']) {
    const result = trim(after => { after.experience[0].description[0] = line; });
    assert.deepEqual(result.fixedCvData, full(), line); assert.equal(result.withheld.length, 1, line);
  }
  const added = trim(after => { after.experience[0].description.push('Ran demos'); after.skills[0].skills.push('Python'); after.experience.push({ title: 'CTO', company: 'Fake' }); after.languages_spoken.push('German'); });
  assert.deepEqual(added.fixedCvData, full()); assert.deepEqual(added.changes, []);
});
test('a rejected trim does not block unrelated removals', () => {
  const result = trim(after => { after.experience[0].description = ['React dashboards for 9 teams', 'Cut report time by 40%']; });
  assert.deepEqual(result.fixedCvData.experience[0].description, ['Worked on React dashboards for the support team', 'Cut report time by 40%']);
  assert.deepEqual(result.changes.map(change => change.before), ['Responsible for writing API tests']);
});
test('trimming cannot remove jobs, education, facts, or sections the model left out', () => {
  const result = trim(after => { after.experience.shift(); after.education = []; after.title = 'Dev'; delete after.projects; delete after.skills; delete after.references; delete after.customSections; delete after.summary; });
  assert.deepEqual(result.fixedCvData, full()); assert.deepEqual(result.changes, []);
});
test('all bullets of a job can be removed when stated explicitly, but not when the field is missing', () => {
  assert.deepEqual(trim(after => { after.experience[1].description = []; }).fixedCvData.experience[1].description, []);
  assert.deepEqual(trim(after => { delete after.experience[1].description; }).fixedCvData, full());
});
test('the trim endpoint returns checked edits and reports failure as failure', async () => {
  const call = async generate => { const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } }; const log = console.error; console.error = () => {}; try { await createTrimController(generate)({ body: { cvData: full(), maxPages: 1 } }, res); } finally { console.error = log; } return res; };
  const good = await call(async () => ({ trimmedCvData: { ...full(), summary: 'Developer who builds tools.' }, changes: [], stats: { wordsSaved: 999 } }));
  assert.equal(good.body.trimmedCvData.summary, 'Developer who builds tools.'); assert.equal(good.body.stats.wordsSaved, 3); assert.equal('fixedCvData' in good.body, false);
  assert.equal((await call(async () => { throw new SyntaxError('cut off'); })).code, 502);
  assert.equal((await call(async () => ({}))).code, 502);
});
