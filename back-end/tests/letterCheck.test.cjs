const { test } = require('node:test');
const assert = require('node:assert/strict');
const { checkLetter, withoutPlaceholders } = require('../dist/utils/letterCheck.js');
const { createCoverLetterController } = require('../dist/controllers/coverLetterController.js');
const cases = require('../evaluation/letterCases.json');

const cv = {
  title: 'Developer', experience: [
    { title: 'Developer', company: 'Sample Retail', start_date: '2019', end_date: '2024', description: ['Built the orders API in Node.js', 'Led a team of 5', 'Helped move the stock service to Docker'] },
    { title: 'Intern', company: 'Example Ltd', description: ['Fixed 12 bugs in a Python script'] },
  ],
};
const job = { jobTitle: 'Engineer', companyName: 'Lumen', jobDescription: 'Lumen moves 40,000 parcels a day on Kubernetes. Budget 2m. You will lead a team of nine and mentor juniors.' };
const reasons = text => { const result = checkLetter(cv, `Dear Hiring Manager,\n\nI am a developer and the work at Lumen is close to my own.\n\n${text}`, job); assert.equal(result.checked, true); return result.claims.flatMap(claim => claim.reasons); };

test('sentences from real letters are judged as a person labelled them', () => {
  for (const item of cases) {
    const check = text => checkLetter(item.cv, `Dear Hiring Manager,\n\nThis is a letter for the role and I am glad to write it.\n\n${text}`, item).claims.map(claim => claim.sentence);
    for (const text of item.beyond) assert.deepEqual(check(text), [text], `missed: ${text}`);
    for (const text of item.fine) assert.deepEqual(check(text), [], `false alarm: ${text}`);
  }
});
test('the advert may be described and planned for, but not claimed as experience', () => {
  for (const text of ['Your Kubernetes platform moves 40,000 parcels a day.', 'I would like to learn Kubernetes.', 'I have not used Kubernetes yet.', 'I am ready to lead your team of nine.', 'A 2 million budget is a big part of the role.']) assert.deepEqual(reasons(text), [], text);
  for (const text of ['I ran Kubernetes at Sample Retail.', 'I am eager to bring my Kubernetes experience to your team.', 'I built systems that moved 40,000 parcels.', 'I led a team of nine.']) assert.equal(reasons(text).length, 1, text);
});
test('figures match however they are written', () => {
  for (const text of ['I led a team of five.', 'I led a five-person team for five years.', 'I fixed twelve bugs in a Python script.']) assert.deepEqual(reasons(text), [], text);
  assert.deepEqual(reasons('I led a team of five and cut costs by 40%.'), ['The figure "40%" isn\'t in your CV.']);
});
test('every reason is given, so fixing one does not hide another', () => {
  assert.deepEqual(reasons('I moved the stock service to Docker and Terraform, which reduced costs by 30%.'), [
    'Your CV says you helped with this: "Helped move the stock service to Docker".', 'The figure "30%" isn\'t in your CV.', 'Your CV doesn\'t say "reduced".', '"Terraform" isn\'t in your CV or the job advert.']);
});
test('a fact given to the wrong employer is pointed out', () => {
  assert.deepEqual(reasons('At Example Ltd I worked in Node.js.'), ['Your CV doesn\'t link "Node.js" to Example Ltd.']);
  assert.deepEqual(reasons('At Sample Retail I built the orders API in Node.js.'), []);
});
test('a letter it cannot read is reported as unchecked, not as clean', () => {
  for (const text of ['', 'Hello', 'Sehr geehrte Damen und Herren, ich habe fünf Jahre als Entwickler gearbeitet und Kubernetes betrieben.', '尊敬的招聘经理，我有五年的开发经验，领导过九人团队。']) assert.deepEqual(checkLetter(cv, text, job), { checked: false, claims: [] });
  for (const data of [null, {}, 'x', { experience: [null, 4] }]) assert.equal(checkLetter(data, 'I am the developer who led a team of nine for the company and I built Kubernetes.', job).claims.length, 1);
});
test('unfilled signatures are removed', () => {
  assert.equal(withoutPlaceholders('Dear Hiring Manager,\n\nHello.\n\nSincerely,\n[Your Name]'), 'Dear Hiring Manager,\n\nHello.\n\nSincerely,');
});
test('the letter endpoint returns the check with each letter', async () => {
  const letter = 'Dear Hiring Manager,\n\nI am a developer and I built the orders API in Node.js. I ran Kubernetes for the company.\n\nSincerely,\n[Your Name]';
  const res = { json(body) { this.body = body; } };
  await createCoverLetterController(async () => [{ style: 'formal', coverLetter: letter }])({ body: { cvData: cv, ...job } }, res);
  const [variant] = res.body.variants;
  assert.equal(variant.checked, true);
  assert.deepEqual(variant.claims, [{ sentence: 'I ran Kubernetes for the company.', reasons: ['"Kubernetes" is in the job advert but not in your CV.'] }]);
  assert.ok(variant.coverLetter.includes(variant.claims[0].sentence) && !variant.coverLetter.includes('['));
});
