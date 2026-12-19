import { Router } from 'express';
import { query } from '../db/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  evaluateAndSyncEnrollment,
  getStudentDashboard
} from '../services/academicService.js';

const router = Router();

router.use(requireAuth, requireRole('student'));

const LOCKED_SCORE_MESSAGE =
  'Your instructor has already recorded this score, so it can no longer be changed here. Please contact your instructor if you think it is wrong.';

/** True when a score row was recorded by someone other than the student (the instructor or an admin). */
function isLockedForStudent(scoreRow, studentId) {
  return Boolean(
    scoreRow && scoreRow.recorded_by !== null && scoreRow.recorded_by !== undefined &&
      Number(scoreRow.recorded_by) !== Number(studentId)
  );
}

/**
 * GET /api/student/dashboard
 * Returns all enrolled subjects, running 1.00-5.00 grades, Term GPA, early-warning alerts, and target grade plans.
 */
router.get('/dashboard', async (req, res, next) => {
  try {
    const term = req.query.term ? String(req.query.term) : null;
    const dashboard = await getStudentDashboard(req.user.user_id, term);
    return res.json(dashboard);
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/student/catalog
 * Lists available subjects that the student can enroll in for self-tracking if not yet enrolled.
 */
router.get('/catalog', async (req, res, next) => {
  try {
    const subjectsRes = await query(
      `SELECT s.subject_id, s.code, s.title, s.term, s.units,
              u.name AS instructor_name,
              EXISTS (
                SELECT 1 FROM enrollments e
                 WHERE e.subject_id = s.subject_id AND e.student_id = $1
              ) AS is_enrolled
         FROM subjects s
         LEFT JOIN users u ON u.user_id = s.instructor_id
        ORDER BY s.term DESC, s.code ASC`,
      [req.user.user_id]
    );
    return res.json({ subjects: subjectsRes.rows });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/student/enroll
 * Enrolls the authenticated student into an existing subject.
 */
router.post('/enroll', async (req, res, next) => {
  try {
    const subjectId = Number(req.body?.subject_id);
    if (!subjectId) {
      return res.status(400).json({ error: 'Please select a valid subject to enroll.' });
    }

    const subjCheck = await query(`SELECT subject_id FROM subjects WHERE subject_id = $1`, [subjectId]);
    if (subjCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Subject not found.' });
    }

    const existing = await query(
      `SELECT enrollment_id FROM enrollments WHERE student_id = $1 AND subject_id = $2`,
      [req.user.user_id, subjectId]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'You are already enrolled in this subject.' });
    }

    const ins = await query(
      `INSERT INTO enrollments (student_id, subject_id)
       VALUES ($1, $2)
       RETURNING enrollment_id`,
      [req.user.user_id, subjectId]
    );

    const evaluated = await evaluateAndSyncEnrollment(ins.rows[0].enrollment_id, { syncAlerts: true });
    return res.status(201).json({ enrollment: evaluated });
  } catch (err) {
    return next(err);
  }
});

/**
 * PUT /api/student/assessments/:assessmentId/score
 * Records or updates a student's raw score (or marks missing / resets to pending) on an assessment.
 */
router.put('/assessments/:assessmentId/score', async (req, res, next) => {
  try {
    const assessmentId = Number(req.params.assessmentId);
    const studentId = Number(req.user.user_id);

    const assessRes = await query(
      `SELECT a.assessment_id, a.max_score, a.student_owner_id,
              gc.subject_id, e.enrollment_id
         FROM assessments a
         JOIN grading_components gc ON gc.component_id = a.component_id
         JOIN enrollments e ON e.subject_id = gc.subject_id AND e.student_id = $2
        WHERE a.assessment_id = $1
          AND (a.student_owner_id IS NULL OR a.student_owner_id = $2)`,
      [assessmentId, studentId]
    );

    if (assessRes.rows.length === 0) {
      return res.status(404).json({
        error: 'Assessment not found for your enrolled subjects.'
      });
    }

    const assessment = assessRes.rows[0];
    const maxScore = Number(assessment.max_score);
    const status = req.body?.status || 'submitted';

    // A score recorded by the instructor (or an admin) is official: the student cannot change it.
    const existingScore = await query(
      `SELECT recorded_by FROM scores WHERE assessment_id = $1 AND student_id = $2`,
      [assessmentId, studentId]
    );
    if (isLockedForStudent(existingScore.rows[0], studentId)) {
      return res.status(403).json({ error: LOCKED_SCORE_MESSAGE });
    }

    // Allow clearing a score back to unrecorded/pending
    if (status === 'pending' || (req.body?.raw_score === null && status === 'submitted')) {
      await query(
        `DELETE FROM scores
          WHERE assessment_id = $1 AND student_id = $2
            AND (recorded_by IS NULL OR recorded_by = $2)`,
        [assessmentId, studentId]
      );
      const updatedSubject = await evaluateAndSyncEnrollment(assessment.enrollment_id, { syncAlerts: true });
      return res.json({ message: 'Score cleared.', subject: updatedSubject });
    }

    if (status === 'missing') {
      await query(
        `INSERT INTO scores (assessment_id, student_id, raw_score, status, updated_at, recorded_by)
         VALUES ($1, $2, 0, 'missing', CURRENT_TIMESTAMP, $2)
         ON CONFLICT (assessment_id, student_id)
         DO UPDATE SET raw_score = 0, status = 'missing', updated_at = CURRENT_TIMESTAMP, recorded_by = $2
         WHERE scores.recorded_by IS NULL OR scores.recorded_by = $2`,
        [assessmentId, studentId]
      );
      const updatedSubject = await evaluateAndSyncEnrollment(assessment.enrollment_id, { syncAlerts: true });
      return res.json({ message: 'Marked as missed submission.', subject: updatedSubject });
    }

    const rawScore = Number(req.body?.raw_score);
    if (Number.isNaN(rawScore) || rawScore < 0 || rawScore > maxScore) {
      return res.status(400).json({
        error: `Please enter a score between 0 and ${maxScore}.`
      });
    }

    await query(
      `INSERT INTO scores (assessment_id, student_id, raw_score, status, updated_at, recorded_by)
       VALUES ($1, $2, $3, 'submitted', CURRENT_TIMESTAMP, $2)
       ON CONFLICT (assessment_id, student_id)
       DO UPDATE SET raw_score = EXCLUDED.raw_score, status = 'submitted', updated_at = CURRENT_TIMESTAMP, recorded_by = $2
       WHERE scores.recorded_by IS NULL OR scores.recorded_by = $2`,
      [assessmentId, studentId, rawScore]
    );

    const updatedSubject = await evaluateAndSyncEnrollment(assessment.enrollment_id, { syncAlerts: true });
    return res.json({
      message: 'Score saved and standing updated.',
      subject: updatedSubject
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/student/assessments
 * Allows a student to add a personal tracked quiz, exam, project, or lab assessment under a subject's component
 * (and optionally record its score immediately).
 */
router.post('/assessments', async (req, res, next) => {
  try {
    const studentId = Number(req.user.user_id);
    const componentId = Number(req.body?.component_id);
    const title = String(req.body?.title || '').trim();
    const maxScore = Number(req.body?.max_score);
    const dueDate = req.body?.due_date ? String(req.body.due_date).slice(0, 10) : null;
    const hasRawScore =
      req.body?.raw_score !== undefined && req.body?.raw_score !== null && req.body?.raw_score !== '';

    if (!componentId || !title || Number.isNaN(maxScore) || maxScore <= 0) {
      return res.status(400).json({
        error: 'Please select a grading component, enter an assessment title, and set a max score greater than 0.'
      });
    }

    const compCheck = await query(
      `SELECT gc.component_id, gc.subject_id, e.enrollment_id
         FROM grading_components gc
         JOIN enrollments e ON e.subject_id = gc.subject_id AND e.student_id = $2
        WHERE gc.component_id = $1`,
      [componentId, studentId]
    );

    if (compCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Grading component not found in your enrolled subjects.' });
    }

    if (hasRawScore) {
      const scoreNum = Number(req.body.raw_score);
      if (Number.isNaN(scoreNum) || scoreNum < 0 || scoreNum > maxScore) {
        return res.status(400).json({
          error: `Raw score must be between 0 and ${maxScore}.`
        });
      }
    }

    const createdAssess = await query(
      `INSERT INTO assessments (component_id, title, max_score, due_date, student_owner_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $5)
       RETURNING assessment_id`,
      [componentId, title, maxScore, dueDate, studentId]
    );

    const newAssessmentId = createdAssess.rows[0].assessment_id;
    if (hasRawScore) {
      await query(
        `INSERT INTO scores (assessment_id, student_id, raw_score, status, recorded_by)
         VALUES ($1, $2, $3, 'submitted', $2)`,
        [newAssessmentId, studentId, Number(req.body.raw_score)]
      );
    }

    const updatedSubject = await evaluateAndSyncEnrollment(compCheck.rows[0].enrollment_id, {
      syncAlerts: true
    });

    return res.status(201).json({
      message: 'Assessment added to your subject tracker.',
      subject: updatedSubject
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/student/assessments/:assessmentId
 * Deletes a personal self-tracked assessment created by the student.
 */
router.delete('/assessments/:assessmentId', async (req, res, next) => {
  try {
    const assessmentId = Number(req.params.assessmentId);
    const studentId = Number(req.user.user_id);

    const check = await query(
      `SELECT a.assessment_id, e.enrollment_id
         FROM assessments a
         JOIN grading_components gc ON gc.component_id = a.component_id
         JOIN enrollments e ON e.subject_id = gc.subject_id AND e.student_id = $2
        WHERE a.assessment_id = $1 AND a.student_owner_id = $2`,
      [assessmentId, studentId]
    );

    if (check.rows.length === 0) {
      return res.status(403).json({
        error: 'Only personal self-tracked assessments can be deleted by a student.'
      });
    }

    await query(`DELETE FROM assessments WHERE assessment_id = $1`, [assessmentId]);
    const updatedSubject = await evaluateAndSyncEnrollment(check.rows[0].enrollment_id, {
      syncAlerts: true
    });
    return res.json({ message: 'Assessment removed.', subject: updatedSubject });
  } catch (err) {
    return next(err);
  }
});

/**
 * PUT /api/student/enrollments/:enrollmentId/target-grade
 * Saves the student's target numerical grade (1.00 to 3.00) and recalculates required assessment scores.
 */
router.put('/enrollments/:enrollmentId/target-grade', async (req, res, next) => {
  try {
    const enrollmentId = Number(req.params.enrollmentId);
    const targetGrade = Number(req.body?.target_grade);
    const validTargets = [1.0, 1.25, 1.5, 1.75, 2.0, 2.25, 2.5, 2.75, 3.0];

    if (
      Number.isNaN(targetGrade) ||
      !validTargets.some((g) => Math.abs(g - targetGrade) < 0.001)
    ) {
      return res.status(400).json({
        error:
          'Target grade must be a valid passing university grade tier (1.00, 1.25, 1.50, 1.75, 2.00, 2.25, 2.50, 2.75, or 3.00).'
      });
    }

    const enrCheck = await query(
      `SELECT enrollment_id FROM enrollments WHERE enrollment_id = $1 AND student_id = $2`,
      [enrollmentId, req.user.user_id]
    );

    if (enrCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Enrollment not found.' });
    }

    await query(
      `INSERT INTO target_grades (enrollment_id, target_grade, updated_at)
       VALUES ($1, $2, CURRENT_TIMESTAMP)
       ON CONFLICT (enrollment_id)
       DO UPDATE SET target_grade = EXCLUDED.target_grade, updated_at = CURRENT_TIMESTAMP`,
      [enrollmentId, targetGrade]
    );

    const updatedSubject = await evaluateAndSyncEnrollment(enrollmentId, { syncAlerts: true });
    return res.json({
      message: `Target grade saved as ${targetGrade.toFixed(2)}.`,
      subject: updatedSubject
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
