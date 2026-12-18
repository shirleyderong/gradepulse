import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { evaluateAndSyncEnrollment } from '../services/academicService.js';

const router = Router();

router.use(requireAuth, requireRole('admin'));

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * GET /api/admin/overview
 * Returns department-wide summary of users, subjects, terms, enrollments, and early-warning alerts.
 */
router.get('/overview', async (_req, res, next) => {
  try {
    const [usersRes, subjectsRes, enrollmentsRes, alertsRes] = await Promise.all([
      query(
        `SELECT user_id, name, email, role, id_number, created_at
           FROM users
          ORDER BY role ASC, name ASC`
      ),
      query(
        `SELECT s.subject_id, s.code, s.title, s.term, s.units, s.instructor_id,
                u.name AS instructor_name,
                (SELECT COUNT(*) FROM enrollments e WHERE e.subject_id = s.subject_id) AS enrolled_count,
                (SELECT COALESCE(SUM(weight_percent), 0) FROM grading_components gc WHERE gc.subject_id = s.subject_id) AS total_weight
           FROM subjects s
           LEFT JOIN users u ON u.user_id = s.instructor_id
          ORDER BY s.term DESC, s.code ASC`
      ),
      query(
        `SELECT e.enrollment_id, e.student_id, e.subject_id, e.enrolled_at,
                u.name AS student_name, u.email AS student_email, u.id_number AS student_id_number,
                s.code AS subject_code, s.title AS subject_title, s.term
           FROM enrollments e
           JOIN users u ON u.user_id = e.student_id
           JOIN subjects s ON s.subject_id = e.subject_id
          ORDER BY s.term DESC, s.code ASC, u.name ASC`
      ),
      query(
        `SELECT al.alert_id, al.enrollment_id, al.risk_level, al.reason, al.created_at,
                u.name AS student_name, u.id_number AS student_id_number,
                s.code AS subject_code, s.title AS subject_title, s.term
           FROM alerts al
           JOIN enrollments e ON e.enrollment_id = al.enrollment_id
           JOIN users u ON u.user_id = e.student_id
           JOIN subjects s ON s.subject_id = e.subject_id
          WHERE al.is_resolved = FALSE
          ORDER BY CASE al.risk_level WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
                   al.created_at DESC`
      )
    ]);

    const users = usersRes.rows.map((u) => ({ ...u, user_id: Number(u.user_id) }));
    const subjects = subjectsRes.rows.map((s) => ({
      ...s,
      subject_id: Number(s.subject_id),
      units: Number(s.units || 3),
      instructor_id: s.instructor_id ? Number(s.instructor_id) : null,
      enrolled_count: Number(s.enrolled_count || 0),
      total_weight: Number(s.total_weight || 0)
    }));
    const enrollments = enrollmentsRes.rows.map((e) => ({
      ...e,
      enrollment_id: Number(e.enrollment_id),
      student_id: Number(e.student_id),
      subject_id: Number(e.subject_id)
    }));
    const alerts = alertsRes.rows.map((a) => ({
      ...a,
      alert_id: Number(a.alert_id),
      enrollment_id: Number(a.enrollment_id)
    }));

    const terms = [...new Set(subjects.map((s) => s.term))];

    return res.json({
      counts: {
        total_users: users.length,
        students: users.filter((u) => u.role === 'student').length,
        instructors: users.filter((u) => u.role === 'instructor').length,
        admins: users.filter((u) => u.role === 'admin').length,
        subjects: subjects.length,
        terms: terms.length,
        enrollments: enrollments.length,
        active_alerts: alerts.length,
        high_risk_alerts: alerts.filter((a) => a.risk_level === 'high').length,
        medium_risk_alerts: alerts.filter((a) => a.risk_level === 'medium').length
      },
      terms,
      users,
      subjects,
      enrollments,
      alerts
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/admin/users
 * Creates a new student, instructor/adviser, or admin account.
 */
router.post('/users', async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const role = String(req.body?.role || 'student').trim();
    const idNumber = String(req.body?.id_number || '').trim() || null;

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }
    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!['student', 'instructor', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Role must be student, instructor, or admin.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const dup = await query(`SELECT user_id FROM users WHERE LOWER(email) = $1`, [email]);
    if (dup.rows.length > 0) {
      return res.status(409).json({ error: 'A user with this email already exists.' });
    }

    const hash = await bcrypt.hash(password, 10);
    const ins = await query(
      `INSERT INTO users (name, email, password_hash, role, id_number)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING user_id, name, email, role, id_number, created_at`,
      [name, email, hash, role, idNumber]
    );

    return res.status(201).json({ user: ins.rows[0] });
  } catch (err) {
    return next(err);
  }
});

/**
 * PUT /api/admin/users/:userId
 * Updates an account's name, email, role, ID number, and optionally resets password.
 */
router.put('/users/:userId', async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const role = String(req.body?.role || '').trim();
    const idNumber = String(req.body?.id_number || '').trim() || null;
    const newPassword = String(req.body?.password || '').trim();

    if (!name || !email || !['student', 'instructor', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Valid name, email, and role are required.' });
    }
    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (userId === Number(req.user.user_id) && role !== 'admin') {
      return res.status(400).json({
        error: 'You cannot remove administrator permissions from your own signed-in account.'
      });
    }

    const dup = await query(
      `SELECT user_id FROM users WHERE LOWER(email) = $1 AND user_id <> $2`,
      [email, userId]
    );
    if (dup.rows.length > 0) {
      return res.status(409).json({ error: 'Another account already uses this email address.' });
    }

    if (newPassword) {
      if (newPassword.length < 6) {
        return res.status(400).json({ error: 'New password must be at least 6 characters.' });
      }
      const hash = await bcrypt.hash(newPassword, 10);
      const upd = await query(
        `UPDATE users
            SET name = $1, email = $2, role = $3, id_number = $4, password_hash = $5
          WHERE user_id = $6
          RETURNING user_id, name, email, role, id_number`,
        [name, email, role, idNumber, hash, userId]
      );
      if (upd.rows.length === 0) return res.status(404).json({ error: 'User not found.' });
      return res.json({ user: upd.rows[0] });
    }

    const upd = await query(
      `UPDATE users
          SET name = $1, email = $2, role = $3, id_number = $4
        WHERE user_id = $5
        RETURNING user_id, name, email, role, id_number`,
      [name, email, role, idNumber, userId]
    );
    if (upd.rows.length === 0) return res.status(404).json({ error: 'User not found.' });
    return res.json({ user: upd.rows[0] });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/admin/users/:userId
 */
router.delete('/users/:userId', async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    if (userId === Number(req.user.user_id)) {
      return res.status(400).json({ error: 'You cannot delete your own signed-in administrator account.' });
    }
    const del = await query(`DELETE FROM users WHERE user_id = $1 RETURNING user_id`, [userId]);
    if (del.rows.length === 0) return res.status(404).json({ error: 'User not found.' });
    return res.json({ message: 'User account removed.' });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/admin/subjects
 * Creates a subject for an academic term and optionally initializes standard grading components (100% total).
 */
router.post('/subjects', async (req, res, next) => {
  try {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const title = String(req.body?.title || '').trim();
    const term = String(req.body?.term || '').trim();
    const units = Number(req.body?.units ?? 3);
    const instructorId = req.body?.instructor_id ? Number(req.body.instructor_id) : null;
    const createDefaultComponents = req.body?.create_default_components !== false;

    if (!code || !title || !term) {
      return res.status(400).json({ error: 'Subject code, title, and academic term are required.' });
    }
    if (!Number.isInteger(units) || units < 1 || units > 6) {
      return res.status(400).json({ error: 'Subject units must be a whole number between 1 and 6.' });
    }

    if (instructorId) {
      const instCheck = await query(
        `SELECT user_id FROM users WHERE user_id = $1 AND role IN ('instructor', 'admin')`,
        [instructorId]
      );
      if (instCheck.rows.length === 0) {
        return res.status(400).json({ error: 'Selected instructor account was not found.' });
      }
    }

    const dup = await query(`SELECT subject_id FROM subjects WHERE code = $1 AND term = $2`, [
      code,
      term
    ]);
    if (dup.rows.length > 0) {
      return res.status(409).json({
        error: `Subject ${code} already exists in ${term}.`
      });
    }

    const ins = await query(
      `INSERT INTO subjects (code, title, term, units, instructor_id)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING subject_id, code, title, term, units, instructor_id`,
      [code, title, term, units, instructorId]
    );
    const subject = ins.rows[0];

    if (createDefaultComponents) {
      const defaults = [
        ['Quizzes', 'quiz', 25],
        ['Laboratory Exercises', 'laboratory', 25],
        ['Course Project', 'project', 20],
        ['Major Examinations', 'exam', 30]
      ];
      for (const [cName, cCat, cWeight] of defaults) {
        await query(
          `INSERT INTO grading_components (subject_id, name, category, weight_percent)
           VALUES ($1, $2, $3, $4)`,
          [subject.subject_id, cName, cCat, cWeight]
        );
      }
    }

    return res.status(201).json({ subject });
  } catch (err) {
    return next(err);
  }
});

/**
 * PUT /api/admin/subjects/:subjectId
 */
router.put('/subjects/:subjectId', async (req, res, next) => {
  try {
    const subjectId = Number(req.params.subjectId);
    const code = String(req.body?.code || '').trim().toUpperCase();
    const title = String(req.body?.title || '').trim();
    const term = String(req.body?.term || '').trim();
    const units = Number(req.body?.units ?? 3);
    const instructorId = req.body?.instructor_id ? Number(req.body.instructor_id) : null;

    if (!code || !title || !term) {
      return res.status(400).json({ error: 'Subject code, title, and term are required.' });
    }
    if (!Number.isInteger(units) || units < 1 || units > 6) {
      return res.status(400).json({ error: 'Subject units must be a whole number between 1 and 6.' });
    }

    const dup = await query(
      `SELECT subject_id FROM subjects WHERE code = $1 AND term = $2 AND subject_id <> $3`,
      [code, term, subjectId]
    );
    if (dup.rows.length > 0) {
      return res.status(409).json({
        error: `Another subject with code ${code} already exists in ${term}.`
      });
    }

    const upd = await query(
      `UPDATE subjects
          SET code = $1, title = $2, term = $3, units = $4, instructor_id = $5
        WHERE subject_id = $6
        RETURNING subject_id, code, title, term, units, instructor_id`,
      [code, title, term, units, instructorId, subjectId]
    );
    if (upd.rows.length === 0) return res.status(404).json({ error: 'Subject not found.' });
    return res.json({ subject: upd.rows[0] });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/admin/subjects/:subjectId
 */
router.delete('/subjects/:subjectId', async (req, res, next) => {
  try {
    const subjectId = Number(req.params.subjectId);
    const del = await query(`DELETE FROM subjects WHERE subject_id = $1 RETURNING subject_id`, [
      subjectId
    ]);
    if (del.rows.length === 0) return res.status(404).json({ error: 'Subject not found.' });
    return res.json({ message: 'Subject deleted.' });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/admin/enrollments
 * Links a student to a subject and runs initial early-warning standing evaluation.
 */
router.post('/enrollments', async (req, res, next) => {
  try {
    const studentId = Number(req.body?.student_id);
    const subjectId = Number(req.body?.subject_id);
    if (!studentId || !subjectId) {
      return res.status(400).json({ error: 'Please select both a student and a subject.' });
    }

    const [stuCheck, subjCheck] = await Promise.all([
      query(`SELECT user_id FROM users WHERE user_id = $1 AND role = 'student'`, [studentId]),
      query(`SELECT subject_id FROM subjects WHERE subject_id = $1`, [subjectId])
    ]);
    if (stuCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Selected student account was not found.' });
    }
    if (subjCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Selected subject was not found.' });
    }

    const existing = await query(
      `SELECT enrollment_id FROM enrollments WHERE student_id = $1 AND subject_id = $2`,
      [studentId, subjectId]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'Student is already enrolled in this subject.' });
    }

    const ins = await query(
      `INSERT INTO enrollments (student_id, subject_id)
       VALUES ($1, $2)
       RETURNING enrollment_id`,
      [studentId, subjectId]
    );

    const evaluated = await evaluateAndSyncEnrollment(ins.rows[0].enrollment_id, {
      syncAlerts: true
    });
    return res.status(201).json({ enrollment: evaluated });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/admin/enrollments/:enrollmentId
 */
router.delete('/enrollments/:enrollmentId', async (req, res, next) => {
  try {
    const enrollmentId = Number(req.params.enrollmentId);
    const del = await query(
      `DELETE FROM enrollments WHERE enrollment_id = $1 RETURNING enrollment_id`,
      [enrollmentId]
    );
    if (del.rows.length === 0) return res.status(404).json({ error: 'Enrollment not found.' });
    return res.json({ message: 'Student unenrolled from subject.' });
  } catch (err) {
    return next(err);
  }
});

export default router;
