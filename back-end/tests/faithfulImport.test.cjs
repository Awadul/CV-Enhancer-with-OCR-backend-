const { test } = require('node:test');
const assert = require('node:assert/strict');
const { statedIn } = require('../dist/utils/supportedCvEdits.js');

// Replies in the order sendToOpenAI asks: personal details, experience, projects, skills.
let replies = [];
const aiClient = require('../dist/utils/aiClient.js');
aiClient.createAIClient = () => ({ chat: { completions: { create: async () => ({ choices: [{ message: { content: JSON.stringify(replies.shift()) } }] }) } } });
const { sendToOpenAI } = require('../dist/utils/openaiClient.js');
const { createImportTailorController } = require('../dist/controllers/cvImportTailorController.js');

const text = 'Maya Example\nFull-Stack Developer, Northwind Example, 2021 - Present\n- Built React order tracking\nSkills: React (Advanced), Node.js';
const invented = 'I am a developer with a strong focus on clean, maintainable code. I enjoy tackling complex problems.';
const read = (personal, skills = []) => { replies = [personal, { experience: [] }, { projects: [] }, { skills }]; return sendToOpenAI(text); };

test('a summary the CV does not contain is left out', async () => {
  assert.equal((await read({ title: 'Full-Stack Developer', summary: invented })).summary, '');
  assert.equal((await read({ title: 'Full-Stack Developer', summary: invented })).title, 'Full-Stack Developer');
  assert.equal((await read({ title: 'Principal Architect', summary: '' })).title, '');
});
test('a summary copied from the CV is kept', async () => {
  assert.equal((await read({ summary: 'Full-Stack Developer. Built React order tracking.' })).summary, 'Full-Stack Developer. Built React order tracking.');
});
test('a skill level is kept only when the CV states one', async () => {
  const { skills } = await read({}, [{ category: 'A', skills: ['React'], level: 'Advanced' }, { category: 'B', skills: ['Node.js'], level: 'Expert' }]);
  assert.deepEqual(skills.map(group => group.level), ['Advanced', undefined]);
});
test('uploaded CVs follow the same rule', async () => {
  const controller = createImportTailorController(async () => text, async () => ({ cvData: { title: 'Full-Stack Developer', summary: invented, experience: [{ title: 'Full-Stack Developer', description: ['Built React order tracking'] }] } }));
  const body = await new Promise(resolve => controller({ get: () => '', path: '/cv/import', body: {}, file: { buffer: Buffer.from(text) } }, { locals: {}, once() {}, off() {}, json: resolve, status() { return this; } }));
  assert.equal(body.cvData.summary, '');
  assert.equal(body.cvData.experience.length, 1);
});
test('numbers must match, and small wording differences do not matter', () => {
  assert.equal(statedIn('Built the shop for 40 staff', 'Building the shop for 40 staff'), true);
  assert.equal(statedIn('Built the shop for 40 staff', 'Built the shop for 400 staff'), false);
  assert.equal(statedIn('Built the shop', ''), false);
});
