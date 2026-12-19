import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';

const { initDb } = await import('../src/db/index.js');
const { seedDatabase } = await import('../src/db/seedData.js');
const { createApp } = await import('../src/app.js');
const {
  percentageToUniversityGrade,
  computeSubjectStanding,
  computeTermGPA
} = await import('../src/services/gradeEngine.js');

let server;
let base;

async function call(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

async function login(email) {
  const r = await call('/api/auth/login', {
    method: 'POST',
    body: { email, password: 'Password123!' }
  });
  assert.equal(r.status, 200, `login failed for ${email}`);
  return r.data.token;
}

before(async () => {
  await initDb({ memory: true });
  await seedDatabase({ forceReset: true });
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server?.close());

test('grade scale maps percentages to the 1.00-5.00 scale', () => {
  assert.equal(percentageToUniversityGrade(100).grade, 1.0);
  assert.equal(percentageToUniversityGrade(96).grade, 1.0);
  assert.equal(percentageToUniversityGrade(85).grade, 1.75);
  assert.equal(percentageToUniversityGrade(60).grade, 3.0);
  assert.equal(percentageToUniversityGrade(59.99).grade, 5.0);
});

test('weighted standing and target plan math', () => {
  const st = computeSubjectStanding({
    components: [
      { component_id: 1, name: 'Quiz', weight_percent: 50 },
      { component_id: 2, name: 'Exam', weight_percent: 50 }
    ],
    assessments: [
      { assessment_id: 1, component_id: 1, title: 'Q1', max_score: 10, due_date: '2020-01-01' },
      { assessment_id: 2, component_id: 2, title: 'Final', max_score: 100, due_date: '2999-01-01' }
    ],
    scores: [{ score_id: 1, assessment_id: 1, raw_score: 8, status: 'submitted' }],
    targetGrade: 2.0,
    referenceDate: '2026-01-01'
  });
  assert.equal(st.running_percent, 80);
  assert.equal(st.running_grade, 2.0);
  // locked 40, need 80 total -> 40/50 = 80% on final
  assert.equal(st.target_plan.required_average_percent, 80);
  assert.equal(st.target_plan.required_assessments[0].needed_raw_score, 80);
});

test('term GPA is unit-weighted', () => {
  assert.equal(
    computeTermGPA([
      { running_grade: 1.0, units: 3 },
      { running_grade: 3.0, units: 1 }
    ]),
    1.5
  );
});

test('auth rejects bad credentials and missing tokens', async () => {
  const bad = await call('/api/auth/login', {
    method: 'POST',
    body: { email: 'student@gradepulse.edu.ph', password: 'wrong' }
  });
  assert.equal(bad.status, 401);
  const noTok = await call('/api/student/dashboard');
  assert.equal(noTok.status, 401);
});

test('role-based access is enforced', async () => {
  const studentToken = await login('student@gradepulse.edu.ph');
  assert.equal((await call('/api/admin/overview', { token: studentToken })).status, 403);
  assert.equal((await call('/api/instructor/dashboard', { token: studentToken })).status, 403);
});

test('student dashboard, score entry and target planner', async () => {
  const token = await login('student@gradepulse.edu.ph');
  const dash = await call('/api/student/dashboard', { token });
  assert.equal(dash.status, 200);
  assert.equal(dash.data.total_subjects, 4);
  assert.ok(dash.data.term_gpa >= 1 && dash.data.term_gpa <= 5);

  const csc = dash.data.subjects.find((s) => s.subject_code === 'CSC145');
  assert.ok(csc.risk.is_at_risk, 'CSC145 should be flagged at risk for Alex');

  const pending = csc.components.flatMap((c) => c.assessments).find((a) => !a.is_graded);
  const saved = await call(`/api/student/assessments/${pending.assessment_id}/score`, {
    method: 'PUT',
    token,
    body: { raw_score: pending.max_score }
  });
  assert.equal(saved.status, 200);
  assert.ok(saved.data.subject.running_percent > csc.running_percent);

  const over = await call(`/api/student/assessments/${pending.assessment_id}/score`, {
    method: 'PUT',
    token,
    body: { raw_score: pending.max_score + 1 }
  });
  assert.equal(over.status, 400);

  const tgt = await call(`/api/student/enrollments/${csc.enrollment_id}/target-grade`, {
    method: 'PUT',
    token,
    body: { target_grade: 2.5 }
  });
  assert.equal(tgt.status, 200);
  assert.equal(tgt.data.subject.target_plan.target_grade, 2.5);
});

test('high-risk student is flagged on instructor dashboard', async () => {
  const token = await login('instructor@gradepulse.edu.ph');
  const dash = await call('/api/instructor/dashboard', { token });
  assert.equal(dash.status, 200);
  const marco = dash.data.at_risk_list.find((e) => e.student_name === 'Marco Villanueva');
  assert.ok(marco);
  assert.equal(marco.risk.risk_level, 'high');
});

test('instructor cannot modify another instructor subject', async () => {
  const token = await login('instructor@gradepulse.edu.ph');
  const adviser = await call('/api/instructor/dashboard?mode=adviser', { token });
  const foreign = adviser.data.subjects.find((s) => s.code === 'CSC145');
  const r = await call(`/api/instructor/subjects/${foreign.subject_id}/components`, {
    method: 'POST',
    token,
    body: { name: 'Hack', weight_percent: 10 }
  });
  assert.equal(r.status, 403);
});

test('admin overview and account management', async () => {
  const token = await login('admin@gradepulse.edu.ph');
  const ov = await call('/api/admin/overview', { token });
  assert.equal(ov.status, 200);
  assert.equal(ov.data.counts.total_users, 10);
  assert.ok(ov.data.counts.active_alerts > 0);

  const created = await call('/api/admin/users', {
    method: 'POST',
    token,
    body: { name: 'New Student', email: 'new@gradepulse.edu.ph', password: 'secret1', role: 'student' }
  });
  assert.equal(created.status, 201);

  const updated = await call(`/api/admin/users/${created.data.user.user_id}`, {
    method: 'PUT',
    token,
    body: {
      name: 'New Student Edited',
      email: 'new@gradepulse.edu.ph',
      role: 'student',
      id_number: '2026-0001'
    }
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.user.id_number, '2026-0001');

  // Self-demotion and self-deletion must be blocked
  const me = await call('/api/auth/me', { token });
  const selfDemote = await call(`/api/admin/users/${me.data.user.user_id}`, {
    method: 'PUT',
    token,
    body: { name: me.data.user.name, email: me.data.user.email, role: 'student' }
  });
  assert.equal(selfDemote.status, 400);

  const selfDelete = await call(`/api/admin/users/${me.data.user.user_id}`, {
    method: 'DELETE',
    token
  });
  assert.equal(selfDelete.status, 400);

  // Invalid subject units and invalid enrollment IDs return clean 4xx responses
  const badSubj = await call('/api/admin/subjects', {
    method: 'POST',
    token,
    body: { code: 'BAD999', title: 'Invalid Units', term: '1st Semester AY 2026-2027', units: 9 }
  });
  assert.equal(badSubj.status, 400);

  const badEnr = await call('/api/admin/enrollments', {
    method: 'POST',
    token,
    body: { student_id: 99999, subject_id: 99999 }
  });
  assert.equal(badEnr.status, 404);
});

test('auth session refresh and invalid target grade validation', async () => {
  const token = await login('student@gradepulse.edu.ph');
  const refreshed = await call('/api/auth/refresh', { method: 'POST', token });
  assert.equal(refreshed.status, 200);
  assert.ok(refreshed.data.token);

  const dash = await call('/api/student/dashboard', { token });
  const enrId = dash.data.subjects[0].enrollment_id;
  const badTarget = await call(`/api/student/enrollments/${enrId}/target-grade`, {
    method: 'PUT',
    token,
    body: { target_grade: 1.13 }
  });
  assert.equal(badTarget.status, 400);
});

// ---------------------------------------------------------------------------
// Review fixes (score lock, error messages, weight cap, JWT secret, login limit)
// ---------------------------------------------------------------------------

test('student cannot change a score the instructor recorded', async () => {
  const instToken = await login('instructor@gradepulse.edu.ph');
  const stuToken = await login('student@gradepulse.edu.ph');

  const instDash = await call('/api/instructor/dashboard', { token: instToken });
  const ccc = instDash.data.subjects.find((s) => s.code === 'CCC151');
  const alex = ccc.students.find((s) => s.student_email === 'student@gradepulse.edu.ph');
  const quiz = ccc.class_assessments[0];

  // Instructor records an official score from the gradebook
  const official = await call(`/api/instructor/assessments/${quiz.assessment_id}/scores/${alex.student_id}`, {
    method: 'PUT',
    token: instToken,
    body: { raw_score: 10 }
  });
  assert.equal(official.status, 200);

  // The student sees it as locked
  const dash = await call('/api/student/dashboard', { token: stuToken });
  const item = dash.data.subjects
    .find((s) => s.subject_code === 'CCC151')
    .components.flatMap((c) => c.assessments)
    .find((a) => a.assessment_id === quiz.assessment_id);
  assert.equal(item.score_locked, true);
  assert.equal(item.raw_score, 10);

  // Every way of changing it is refused, and the score stays 10
  for (const body of [{ raw_score: quiz.max_score }, { status: 'missing' }, { status: 'pending', raw_score: null }]) {
    const r = await call(`/api/student/assessments/${quiz.assessment_id}/score`, {
      method: 'PUT',
      token: stuToken,
      body
    });
    assert.equal(r.status, 403, `expected 403 for ${JSON.stringify(body)}`);
  }
  const after = await call(`/api/instructor/enrollments/${alex.enrollment_id}`, { token: instToken });
  const kept = after.data.enrollment.components
    .flatMap((c) => c.assessments)
    .find((a) => a.assessment_id === quiz.assessment_id);
  assert.equal(kept.raw_score, 10);
});

test('student can still record and change their own scores', async () => {
  const token = await login('student@gradepulse.edu.ph');
  const dash = await call('/api/student/dashboard', { token });
  const mat = dash.data.subjects.find((s) => s.subject_code === 'MAT102');
  const open = mat.components.flatMap((c) => c.assessments).find((a) => !a.is_graded);
  assert.ok(open, 'MAT102 should have an unrecorded item for Alex');

  const first = await call(`/api/student/assessments/${open.assessment_id}/score`, {
    method: 'PUT', token, body: { raw_score: 1 }
  });
  assert.equal(first.status, 200);
  const second = await call(`/api/student/assessments/${open.assessment_id}/score`, {
    method: 'PUT', token, body: { raw_score: open.max_score }
  });
  assert.equal(second.status, 200);
  const item = second.data.subject.components
    .flatMap((c) => c.assessments)
    .find((a) => a.assessment_id === open.assessment_id);
  assert.equal(item.raw_score, open.max_score);
  assert.equal(item.score_locked, false);
});

test('invalid component category gets a plain 400, not a database error', async () => {
  const token = await login('instructor@gradepulse.edu.ph');
  const dash = await call('/api/instructor/dashboard', { token });
  const comp = dash.data.subjects[0].grading_components[0];
  const r = await call(`/api/instructor/components/${comp.component_id}`, {
    method: 'PUT',
    token,
    body: { name: comp.name, category: 'bogus', weight_percent: comp.weight_percent }
  });
  assert.equal(r.status, 400);
  assert.doesNotMatch(r.data.error, /constraint|relation|violates/i);
});

test('server errors do not reveal internal details', async () => {
  const { errorHandler } = await import('../src/app.js');
  const sent = {};
  const res = {
    status(code) { sent.status = code; return this; },
    json(body) { sent.body = body; return this; }
  };
  const originalLog = console.error;
  console.error = () => {};
  try {
    errorHandler(new Error('relation "secret_table" does not exist'), {}, res, () => {});
  } finally {
    console.error = originalLog;
  }
  assert.equal(sent.status, 500);
  assert.doesNotMatch(sent.body.error, /secret_table/);

  // Bad JSON from the browser still gets a clear 400
  const badJson = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{not json'
  });
  assert.equal(badJson.status, 400);
});

test('grading weights cannot go over 100%', async () => {
  const token = await login('instructor@gradepulse.edu.ph');
  const dash = await call('/api/instructor/dashboard', { token });
  const subj = dash.data.subjects.find((s) => s.code === 'ITE183');
  const total = subj.grading_components.reduce((a, c) => a + c.weight_percent, 0);
  assert.equal(total, 100);

  const add = await call(`/api/instructor/subjects/${subj.subject_id}/components`, {
    method: 'POST',
    token,
    body: { name: 'Extra', category: 'other', weight_percent: 5 }
  });
  assert.equal(add.status, 400);
  assert.match(add.data.error, /over 100%/);

  // Editing a component may keep or lower its own weight, but not push the total over 100%
  const comp = subj.grading_components[0];
  const same = await call(`/api/instructor/components/${comp.component_id}`, {
    method: 'PUT',
    token,
    body: { name: comp.name, category: comp.category, weight_percent: comp.weight_percent }
  });
  assert.equal(same.status, 200);
  const bigger = await call(`/api/instructor/components/${comp.component_id}`, {
    method: 'PUT',
    token,
    body: { name: comp.name, category: comp.category, weight_percent: comp.weight_percent + 1 }
  });
  assert.equal(bigger.status, 400);
});

test('JWT secret is required in production', async () => {
  const { getJwtSecret } = await import('../src/middleware/auth.js');
  const saved = { env: process.env.NODE_ENV, secret: process.env.JWT_SECRET };
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.JWT_SECRET;
    assert.throws(() => getJwtSecret(), /JWT_SECRET/);
    process.env.JWT_SECRET = 'a-real-secret';
    assert.equal(getJwtSecret(), 'a-real-secret');
  } finally {
    process.env.NODE_ENV = saved.env;
    if (saved.secret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = saved.secret;
  }
});

test('repeated failed sign-ins are slowed down, per email', async () => {
  const target = 'atrisk@gradepulse.edu.ph';
  const statuses = [];
  for (let i = 0; i < 11; i += 1) {
    const r = await call('/api/auth/login', {
      method: 'POST',
      body: { email: target, password: 'wrong-password' }
    });
    statuses.push(r.status);
  }
  assert.deepEqual(statuses.slice(0, 10), Array(10).fill(401));
  assert.equal(statuses[10], 429);

  // Other accounts from the same address are unaffected
  const other = await call('/api/auth/login', {
    method: 'POST',
    body: { email: 'bianca.lim@gradepulse.edu.ph', password: 'Password123!' }
  });
  assert.equal(other.status, 200);
});
