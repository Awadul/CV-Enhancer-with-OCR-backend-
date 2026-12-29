const { test } = require('node:test');
const assert = require('node:assert/strict');
const { checkATSRules, cvDataToText, jobKeywords } = require('../dist/utils/atsChecker.js');

const rule = (result, name) => {
  const found = result.sections.flatMap(section => section.rules).find(item => item.rule === name);
  assert.ok(found, `missing rule: ${name}`);
  return found;
};
const score = (cv, jd) => checkATSRules(cvDataToText(cv), jd, cv);

const nurse = {
  first_name: 'Sam', last_name: 'Rivera', title: 'Registered Nurse',
  contact: { email: 'sam.rivera@example.test', phone: '+1 555 010 2030', location: 'Leeds' },
  summary: 'Registered nurse with experience in acute medical wards, patient assessment and discharge planning. Works closely with families and multidisciplinary teams to keep care safe and well documented.',
  experience: [
    { title: 'Staff Nurse', company: 'Example General Hospital', start_date: '2021-03', end_date: 'Present', description: [
      'Assessed and prioritised care for up to 8 patients per shift on an acute medical ward.',
      'Administered intravenous medication and recorded observations in the electronic health record.',
      'Coordinated discharge planning with social workers, pharmacists and families.',
      'Trained 12 newly qualified nurses in wound care and safe medication checks.' ] },
    { title: 'Healthcare Assistant', company: 'Example Care Home', start_date: '2018-01', end_date: '2021-02', description: [
      'Supported residents with mobility, nutrition and personal care while maintaining dignity.',
      'Reported changes in condition to senior nurses and updated daily care plans.',
      'Reduced missed medication rounds by 30% after introducing a shared handover checklist.' ] },
  ],
  education: [{ degree: 'BSc', field: 'Nursing', institution: 'Example University', start_date: '2015-09', end_date: '2018-06' }],
  skills: [{ category: 'Clinical', skills: ['Patient assessment', 'Wound care', 'IV therapy', 'Medication administration'] }],
};
const nurseText = `Sam Rivera
Registered Nurse
sam.rivera@example.test | +1 555 010 2030

PROFESSIONAL SUMMARY
${nurse.summary}

WORK EXPERIENCE
Staff Nurse, Example General Hospital    March 2021 - Present
${nurse.experience[0].description.map(line => `• ${line}`).join('\n')}
Healthcare Assistant, Example Care Home    Jan 2018 - Feb 2021
${nurse.experience[1].description.map(line => `• ${line}`).join('\n')}

EDUCATION
BSc Nursing, Example University, 2018

SKILLS
Patient assessment, wound care, IV therapy, medication administration`;

test('a handful of heading words cannot earn a passing score', () => {
  for (const text of ['email summary experience education skills 2023', 'Email\nSummary\nExperience\nEducation\nSkills\n2023', 'SUMMARY EXPERIENCE EDUCATION SKILLS '.repeat(80)]) {
    const result = checkATSRules(text);
    assert.ok(result.percentage <= 25, `${result.percentage}% for ${text.slice(0, 40)}`);
  }
});
test('empty structured sections earn nothing for existing', () => {
  const result = score({ first_name: 'A', experience: [], education: [], skills: [], projects: [] });
  assert.ok(result.percentage <= 15, String(result.percentage));
  assert.equal(rule(result, 'Work experience or projects').passed, false);
});
test('a complete CV scores well as structured data and as text, for a non-technical profession', () => {
  const structured = score(nurse), text = checkATSRules(nurseText);
  assert.ok(structured.percentage >= 80, JSON.stringify(structured, null, 1));
  assert.ok(text.percentage >= 75, JSON.stringify(text, null, 1));
  assert.ok(Math.abs(structured.percentage - text.percentage) <= 15);
});
test('any past-tense action counts, but weak openers and adjectives do not', () => {
  const opening = lines => rule(score({ ...nurse, experience: [{ title: 'Role', company: 'Example', description: lines }] }), 'Action-led descriptions').passed;
  assert.equal(opening(['Escalated changes in patient condition', 'Compared campaign cohorts', 'Manage the ward rota']), true);
  assert.equal(opening(['Responsible for the ward', 'Helped with campaigns', 'Experienced in rota planning', 'Need to update records']), false);
});
test('years, date ranges, phone numbers and product versions are not measurable results', () => {
  const lines = ['Worked at the clinic from 2019 to 2023 on the main ward', 'Joined the support team in March 2021 and left 06/2022', 'Call the office on +44 20 7946 0958 for a reference', 'Built internal tools using Python 3 and HTML5 with ISO 27001 controls', 'Provided 24/7 support for Office 365 users'];
  const cv = { ...nurse, summary: 'Support engineer', experience: [{ title: 'Engineer', company: 'Example', description: lines }] };
  assert.equal(rule(score(cv), 'Measurable results').score, 0);
});
test('real quantities count as measurable results', () => {
  for (const line of ['Reduced waiting time by 30%', 'Managed a budget of $1.2m', 'Trained 12 nurses in wound care', 'Served 2,000+ customers a month', 'Cut costs by £500 each week', 'Made search 3x faster', 'Doubled newsletter signups', 'Reduced latency from 800ms to 200ms']) {
    const cv = { ...nurse, experience: [{ title: 'Lead', company: 'Example', description: [line] }] };
    assert.ok(rule(score(cv), 'Measurable results').score > 0, line);
  }
});
test('correct words are not reported as misspellings; real ones are', () => {
  const good = { ...nurse, summary: 'Utilized utilities until the facility was stable. Tilled fields. Utilised tools.' };
  assert.equal(rule(score(good), 'Common misspellings').passed, true);
  const bad = rule(score({ ...nurse, summary: 'Definately recieved seperate awards' }), 'Common misspellings');
  assert.equal(bad.passed, false);
  assert.match(bad.details, /definately/i);
});
test('keywords come from the job itself for any profession', () => {
  const jobs = [
    ['Need SEO, Salesforce, copywriting, Figma, Google Analytics', ['seo', 'salesforce', 'copywriting', 'figma', 'google analytics']],
    ['Registered nurse for a busy ward.\nRequirements:\n- Experience with wound care and patient assessment\n- Knowledge of infection control\n- BLS certification required', ['wound care', 'patient assessment', 'infection control', 'bls']],
    ['We are hiring an engineer. You must have strong experience with C++, C#, .NET, Node.js and CI/CD. Familiarity with Kubernetes is a plus.', ['c++', 'c#', '.net', 'node.js', 'ci/cd', 'kubernetes']],
    ['Accountant. Responsibilities include month-end close, bank reconciliation and financial reporting. Proficiency in Excel and QuickBooks required.', ['bank reconciliation', 'financial reporting', 'excel', 'quickbooks']],
  ];
  for (const [jd, expected] of jobs) {
    const found = jobKeywords(jd).map(item => item.keyword.toLowerCase());
    for (const word of expected) assert.ok(found.includes(word), `${word} not in ${JSON.stringify(found)}`);
    for (const filler of ['strong', 'experience', 'need', 'required', 'familiarity', 'we', 'must', 'plus', 'busy']) assert.ok(!found.includes(filler), `${filler} in ${JSON.stringify(found)}`);
  }
});
test('contractions, seniority, benefits and stray numbers are not keywords', () => {
  const jd = `Account Executive. You'll own the sales cycle. Requirements: 3+ years B2B sales, proficiency with Salesforce, CI/CD pipelines and pipeline management. Level 3 Food Hygiene certificate.
Nice to have: experience with gRPC
What we offer
Competitive salary, gym membership, pension scheme`;
  const found = jobKeywords(jd).map(item => item.keyword.toLowerCase());
  for (const word of ['b2b sales', 'salesforce', 'ci/cd', 'pipeline management', 'food hygiene', 'grpc']) assert.ok(found.includes(word), `${word} not in ${JSON.stringify(found)}`);
  for (const noise of ["you'll", '3+', 'nice', '3 food hygiene', 'gym membership', 'pension scheme']) assert.ok(!found.includes(noise), noise);
});
test('a strong CV for an unrelated job stays at or below half', () => {
  const result = score(nurse, 'Requirements: Go, Kafka, PostgreSQL, Terraform and Kubernetes');
  assert.ok(result.percentage <= 50, String(result.percentage));
});
test('a mismatched job lowers the score and lists the gaps', () => {
  const marketing = 'Digital marketing manager. Requirements: experience with SEO, Salesforce, copywriting, Figma and Google Analytics.';
  const nursing = 'Registered nurse. Requirements: experience with wound care, patient assessment, discharge planning and medication administration.';
  const wrong = score(nurse, marketing), right = score(nurse, nursing);
  assert.equal(rule(wrong, 'Job keywords found in your CV').passed, false);
  assert.equal(rule(right, 'Job keywords found in your CV').passed, true);
  assert.ok(right.percentage - wrong.percentage >= 20, `${right.percentage} vs ${wrong.percentage}`);
  assert.ok(wrong.keywordGaps.includes('Salesforce'));
  assert.deepEqual(right.keywordGaps, []);
});
test('keyword matching respects whole terms, aliases and word forms', () => {
  const cv = skills => ({ ...nurse, summary: 'Developer', experience: [{ title: 'Developer', company: 'Example', description: ['Managed budgets for the platform group'] }], skills: [{ category: 'Tech', skills }] });
  const gaps = (skills, jd) => score(cv(skills), jd).keywordGaps.map(word => word.toLowerCase());
  assert.ok(gaps(['JavaScript'], 'Requirements: Java, SQL, Docker').includes('java'));
  assert.ok(gaps(['C++'], 'Requirements: C#, SQL, Docker').includes('c#'));
  assert.deepEqual(gaps(['K8s', 'Postgres', 'NodeJS', 'budget management'], 'Requirements: Kubernetes, PostgreSQL, Node.js, budget management'), []);
  assert.ok(!gaps([], 'Requirements: budget management, SQL, Docker').includes('budget management'));
});
test('a vague job description is not scored as a perfect match', () => {
  const result = score(nurse, 'Great job, apply now!');
  assert.equal(result.keywordGaps, undefined);
  assert.ok(!result.sections.some(section => section.category === 'Match to the job'));
  assert.ok(result.recommendations.some(text => /full job description/i.test(text)));
});
test('advice never asks for invented numbers or unearned keywords', () => {
  const result = score({ ...nurse, experience: [{ title: 'Nurse', company: 'Example', description: ['Helped patients'] }] }, 'Requirements: SEO, Salesforce, Figma');
  const advice = result.recommendations.join(' ');
  assert.match(advice, /only .*(accurate|genuin|know|true)/i);
});
test('totals are consistent and bounded', () => {
  for (const result of [score(nurse), checkATSRules(''), checkATSRules(nurseText, 'Requirements: wound care, SEO, Excel')]) {
    assert.ok(result.percentage >= 0 && result.percentage <= 100);
    assert.equal(result.percentage, Math.round(result.overallScore / result.maxScore * 100));
    for (const item of result.sections.flatMap(section => section.rules)) assert.ok(item.score >= 0 && item.score <= item.maxScore && Number.isInteger(item.score));
  }
});
test('large and adversarial input is scored quickly', () => {
  const started = Date.now();
  checkATSRules('1,'.repeat(30000), 'a, '.repeat(10000));
  checkATSRules('a '.repeat(30000), 'Requirements: ' + 'word-'.repeat(6000));
  assert.ok(Date.now() - started < 2000, `${Date.now() - started}ms`);
});
