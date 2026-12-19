import { Router } from 'express';
import { query } from '../db/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  evaluateAndSyncEnrollment,
  getInstructorDashboard,
  syncSubjectEnrollmentsAlerts
} from '../services/academicService.js';

const router = Router();

const VALID_CATEGORIES = ['quiz', 'exam', 'project', 'laboratory', 'other'];

/**
 * Returns an error message if adding `newWeight` would push the subject's grading weights past 100%.
 * Pass `excludeComponentId` when editing, so the component's current weight is not counted twice.
 */
async function checkWeightTotal(subjectId, newWeight, excludeComponentId = null) {
  const res = await query(
    `SELECT COALESCE(SUM(weight_percent), 0) AS total
       FROM grading_components
      WHERE subject_id = $1 AND ($2::int IS NULL OR component_id <> $2::int)`,
    [subjectId, excludeComponentId]
  );
  const otherTotal = Number(res.rows[0]?.total || 0);
  const newTotal = Math.round((otherTotal + newWeight) * 100) / 100;
  if (newTotal > 100) {
    const room = Math.max(0, Math.round((100 - otherTotal) * 100) / 100);
    return `Grading weights would total ${newTotal}%, which is over 100%. The most this component can be is ${room}%. Lower another component first if you need more.`;
  }
  return null;
}

router.use(requireAuth, requireRole('instructor', 'admin'));

async function assertCanManageSubject(user, subjectId) {
  const subjRes = await query(
    `SELECT subject_id, instructor_id FROM subjects WHERE subject_id = $1`,
    [subjectId]
  );
  if (subjRes.rows.length === 0) {
    return { ok: false, status: 404, error: 'Subject not found.' };
  }
  const subj = subjRes.rows[0];
  if (user.role !== 'admin' && Number(subj.instructor_id) !== Number(user.user_id)) {
    return {
      ok: false,
      status: 403,
      error: 'Only the assigned subject instructor or an administrator can modify this subject.'
    };
  }
  return { ok: true, subject: subj };
}

/**
 * GET /api/instructor/dashboard
 * Query: ?mode=adviser to inspect department-wide advising across all subjects; defaults to assigned subjects.
 */
router.get('/dashboard', async (req, res, next) => {
  try {
    const viewAllAdvising = req.query.mode === 'adviser' || req.user.role === 'admin';
    const data = await getInstructorDashboard(req.user.user_id, { viewAllAdvising });
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/instructor/enrollments/:enrollmentId
 * Detailed per-student academic standing and chronological grade trend for adviser review.
 */
router.get('/enrollments/:enrollmentId', async (req, res, next) => {
  try {
    const enrollmentId = Number(req.params.enrollmentId);
    const standing = await evaluateAndSyncEnrollment(enrollmentId, { syncAlerts: true });
    if (!standing) {
      return res.status(404).json({ error: 'Student enrollment record not found.' });
    }
    return res.json({ enrollment: standing });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/instructor/subjects/:subjectId/components
 * Adds a grading component (e.g. Quizzes 25%) to a subject.
 */
router.post('/subjects/:subjectId/components', async (req, res, next) => {
  try {
    const subjectId = Number(req.params.subjectId);
    const check = await assertCanManageSubject(req.user, subjectId);
    if (!check.ok) return res.status(check.status).json({ error: check.error });

    const name = String(req.body?.name || '').trim();
    const category = String(req.body?.category || 'quiz').trim();
    const weightPercent = Number(req.body?.weight_percent);

    if (!name || Number.isNaN(weightPercent) || weightPercent <= 0 || weightPercent > 100) {
      return res.status(400).json({
        error: 'Please enter a component name and a weight between 1% and 100%.'
      });
    }

    const safeCategory = VALID_CATEGORIES.includes(category) ? category : 'other';

    const weightError = await checkWeightTotal(subjectId, weightPercent);
    if (weightError) return res.status(400).json({ error: weightError });

    const created = await query(
      `INSERT INTO grading_components (subject_id, name, category, weight_percent)
       VALUES ($1, $2, $3, $4)
       RETURNING component_id, subject_id, name, category, weight_percent`,
      [subjectId, name, safeCategory, weightPercent]
    );

    await syncSubjectEnrollmentsAlerts(subjectId);
    return res.status(201).json({ component: created.rows[0] });
  } catch (err) {
    return next(err);
  }
});

/**
 * PUT /api/instructor/components/:componentId
 * Updates a grading component's name, category, or weight_percent.
 */
router.put('/components/:componentId', async (req, res, next) => {
  try {
    const componentId = Number(req.params.componentId);
    const compRes = await query(
      `SELECT component_id, subject_id FROM grading_components WHERE component_id = $1`,
      [componentId]
    );
    if (compRes.rows.length === 0) {
      return res.status(404).json({ error: 'Grading component not found.' });
    }

    const subjectId = Number(compRes.rows[0].subject_id);
    const check = await assertCanManageSubject(req.user, subjectId);
    if (!check.ok) return res.status(check.status).json({ error: check.error });

    const name = String(req.body?.name || '').trim();
    const category = String(req.body?.category || 'other').trim();
    const weightPercent = Number(req.body?.weight_percent);

    if (!name || Number.isNaN(weightPercent) || weightPercent <= 0 || weightPercent > 100) {
      return res.status(400).json({
        error: 'Please provide a valid name and weight percentage (1-100).'
      });
    }
    if (!VALID_CATEGORIES.includes(category)) {
      return res.status(400).json({
        error: `Category must be one of: ${VALID_CATEGORIES.join(', ')}.`
      });
    }

    const weightError = await checkWeightTotal(subjectId, weightPercent, componentId);
    if (weightError) return res.status(400).json({ error: weightError });

    const updated = await query(
      `UPDATE grading_components
          SET name = $1, category = $2, weight_percent = $3
        WHERE component_id = $4
        RETURNING component_id, subject_id, name, category, weight_percent`,
      [name, category, weightPercent, componentId]
    );

    await syncSubjectEnrollmentsAlerts(subjectId);
    return res.json({ component: updated.rows[0] });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/instructor/components/:componentId
 */
router.delete('/components/:componentId', async (req, res, next) => {
  try {
    const componentId = Number(req.params.componentId);
    const compRes = await query(
      `SELECT component_id, subject_id FROM grading_components WHERE component_id = $1`,
      [componentId]
    );
    if (compRes.rows.length === 0) {
      return res.status(404).json({ error: 'Grading component not found.' });
    }
    const subjectId = Number(compRes.rows[0].subject_id);
    const check = await assertCanManageSubject(req.user, subjectId);
    if (!check.ok) return res.status(check.status).json({ error: check.error });

    await query(`DELETE FROM grading_components WHERE component_id = $1`, [componentId]);
    await syncSubjectEnrollmentsAlerts(subjectId);
    return res.json({ message: 'Grading component deleted.' });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/instructor/subjects/:subjectId/assessments
 * Publishes an official class-wide assessment under a subject's grading component.
 */
router.post('/subjects/:subjectId/assessments', async (req, res, next) => {
  try {
    const subjectId = Number(req.params.subjectId);
    const check = await assertCanManageSubject(req.user, subjectId);
    if (!check.ok) return res.status(check.status).json({ error: check.error });

    const componentId = Number(req.body?.component_id);
    const title = String(req.body?.title || '').trim();
    const maxScore = Number(req.body?.max_score);
    const dueDate = req.body?.due_date ? String(req.body.due_date).slice(0, 10) : null;

    if (!componentId || !title || Number.isNaN(maxScore) || maxScore <= 0) {
      return res.status(400).json({
        error: 'Please select a grading component, enter a title, and set a positive max score.'
      });
    }

    const compBelongs = await query(
      `SELECT component_id FROM grading_components WHERE component_id = $1 AND subject_id = $2`,
      [componentId, subjectId]
    );
    if (compBelongs.rows.length === 0) {
      return res.status(400).json({ error: 'Selected component does not belong to this subject.' });
    }

    const created = await query(
      `INSERT INTO assessments (component_id, title, max_score, due_date, student_owner_id, created_by)
       VALUES ($1, $2, $3, $4, NULL, $5)
       RETURNING assessment_id, component_id, title, max_score, due_date`,
      [componentId, title, maxScore, dueDate, req.user.user_id]
    );

    await syncSubjectEnrollmentsAlerts(subjectId);
    return res.status(201).json({ assessment: created.rows[0] });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/instructor/assessments/:assessmentId
 */
router.delete('/assessments/:assessmentId', async (req, res, next) => {
  try {
    const assessmentId = Number(req.params.assessmentId);
    const assessRes = await query(
      `SELECT a.assessment_id, gc.subject_id
         FROM assessments a
         JOIN grading_components gc ON gc.component_id = a.component_id
        WHERE a.assessment_id = $1`,
      [assessmentId]
    );
    if (assessRes.rows.length === 0) {
      return res.status(404).json({ error: 'Assessment not found.' });
    }
    const subjectId = Number(assessRes.rows[0].subject_id);
    const check = await assertCanManageSubject(req.user, subjectId);
    if (!check.ok) return res.status(check.status).json({ error: check.error });

    await query(`DELETE FROM assessments WHERE assessment_id = $1`, [assessmentId]);
    await syncSubjectEnrollmentsAlerts(subjectId);
    return res.json({ message: 'Assessment deleted.' });
  } catch (err) {
    return next(err);
  }
});

/**
 * PUT /api/instructor/assessments/:assessmentId/scores/:studentId
 * Allows an instructor to record, update, or flag missing a student's score from the class gradebook.
 */
router.put('/assessments/:assessmentId/scores/:studentId', async (req, res, next) => {
  try {
    const assessmentId = Number(req.params.assessmentId);
    const studentId = Number(req.params.studentId);

    const assessRes = await query(
      `SELECT a.assessment_id, a.max_score, gc.subject_id, e.enrollment_id
         FROM assessments a
         JOIN grading_components gc ON gc.component_id = a.component_id
         JOIN enrollments e ON e.subject_id = gc.subject_id AND e.student_id = $2
        WHERE a.assessment_id = $1`,
      [assessmentId, studentId]
    );
    if (assessRes.rows.length === 0) {
      return res.status(404).json({ error: 'Assessment or enrolled student not found.' });
    }

    const row = assessRes.rows[0];
    const check = await assertCanManageSubject(req.user, Number(row.subject_id));
    if (!check.ok) return res.status(check.status).json({ error: check.error });

    const maxScore = Number(row.max_score);
    const status = req.body?.status || 'submitted';

    if (status === 'pending' || (req.body?.raw_score === null && status === 'submitted')) {
      await query(`DELETE FROM scores WHERE assessment_id = $1 AND student_id = $2`, [
        assessmentId,
        studentId
      ]);
    } else if (status === 'missing') {
      await query(
        `INSERT INTO scores (assessment_id, student_id, raw_score, status, updated_at, recorded_by)
         VALUES ($1, $2, 0, 'missing', CURRENT_TIMESTAMP, $3)
         ON CONFLICT (assessment_id, student_id)
         DO UPDATE SET raw_score = 0, status = 'missing', updated_at = CURRENT_TIMESTAMP, recorded_by = $3`,
        [assessmentId, studentId, req.user.user_id]
      );
    } else {
      const rawScore = Number(req.body?.raw_score);
      if (Number.isNaN(rawScore) || rawScore < 0 || rawScore > maxScore) {
        return res.status(400).json({ error: `Score must be between 0 and ${maxScore}.` });
      }
      await query(
        `INSERT INTO scores (assessment_id, student_id, raw_score, status, updated_at, recorded_by)
         VALUES ($1, $2, $3, 'submitted', CURRENT_TIMESTAMP, $4)
         ON CONFLICT (assessment_id, student_id)
         DO UPDATE SET raw_score = EXCLUDED.raw_score, status = 'submitted', updated_at = CURRENT_TIMESTAMP, recorded_by = $4`,
        [assessmentId, studentId, rawScore, req.user.user_id]
      );
    }

    const updatedEnrollment = await evaluateAndSyncEnrollment(row.enrollment_id, {
      syncAlerts: true
    });
    return res.json({
      message: 'Student score updated.',
      enrollment: updatedEnrollment
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
