import { query } from '../db/index.js';
import {
  computeSubjectStanding,
  computeTermGPA,
  UNIVERSITY_GRADING_SCALE,
  TARGET_GRADE_OPTIONS
} from './gradeEngine.js';

/**
 * Fetches full standing for a single enrollment and synchronizes its early-warning alert row in `alerts`.
 */
export async function evaluateAndSyncEnrollment(enrollmentId, { syncAlerts = true } = {}) {
  const enrRes = await query(
    `SELECT e.enrollment_id, e.student_id, e.subject_id,
            u.name AS student_name, u.email AS student_email, u.id_number AS student_id_number,
            s.code AS subject_code, s.title AS subject_title, s.term, s.units, s.instructor_id,
            inst.name AS instructor_name,
            tg.target_grade
       FROM enrollments e
       JOIN users u ON u.user_id = e.student_id
       JOIN subjects s ON s.subject_id = e.subject_id
       LEFT JOIN users inst ON inst.user_id = s.instructor_id
       LEFT JOIN target_grades tg ON tg.enrollment_id = e.enrollment_id
      WHERE e.enrollment_id = $1`,
    [enrollmentId]
  );

  if (enrRes.rows.length === 0) return null;
  const enr = enrRes.rows[0];

  const [compRes, assessRes, scoreRes] = await Promise.all([
    query(
      `SELECT component_id, subject_id, name, category, weight_percent
         FROM grading_components
        WHERE subject_id = $1
        ORDER BY component_id ASC`,
      [enr.subject_id]
    ),
    query(
      `SELECT a.assessment_id, a.component_id, a.title, a.max_score, a.due_date,
              a.student_owner_id, a.created_by, a.created_at
         FROM assessments a
         JOIN grading_components gc ON gc.component_id = a.component_id
        WHERE gc.subject_id = $1
          AND (a.student_owner_id IS NULL OR a.student_owner_id = $2)
        ORDER BY COALESCE(a.due_date, CURRENT_DATE) ASC, a.assessment_id ASC`,
      [enr.subject_id, enr.student_id]
    ),
    query(
      `SELECT sc.score_id, sc.assessment_id, sc.student_id, sc.raw_score, sc.status, sc.updated_at, sc.recorded_by
         FROM scores sc
         JOIN assessments a ON a.assessment_id = sc.assessment_id
         JOIN grading_components gc ON gc.component_id = a.component_id
        WHERE gc.subject_id = $1 AND sc.student_id = $2`,
      [enr.subject_id, enr.student_id]
    )
  ]);

  const standing = computeSubjectStanding({
    components: compRes.rows,
    assessments: assessRes.rows,
    scores: scoreRes.rows,
    targetGrade: enr.target_grade !== null ? Number(enr.target_grade) : null
  });

  if (syncAlerts) {
    await syncAlertRecord(enr.enrollment_id, standing.risk);
  }

  const activeAlertsRes = await query(
    `SELECT alert_id, enrollment_id, risk_level, reason, is_resolved, created_at
       FROM alerts
      WHERE enrollment_id = $1 AND is_resolved = FALSE
      ORDER BY created_at DESC
      LIMIT 1`,
    [enr.enrollment_id]
  );

  return {
    enrollment_id: Number(enr.enrollment_id),
    student_id: Number(enr.student_id),
    student_name: enr.student_name,
    student_email: enr.student_email,
    student_id_number: enr.student_id_number,
    subject_id: Number(enr.subject_id),
    subject_code: enr.subject_code,
    subject_title: enr.subject_title,
    term: enr.term,
    units: Number(enr.units || 3),
    instructor_id: enr.instructor_id ? Number(enr.instructor_id) : null,
    instructor_name: enr.instructor_name || 'Unassigned',
    saved_target_grade: enr.target_grade !== null ? Number(enr.target_grade) : null,
    active_alert: activeAlertsRes.rows[0] || null,
    ...standing
  };
}

/**
 * Synchronizes the PostgreSQL `alerts` table with the latest deterministic risk evaluation.
 */
export async function syncAlertRecord(enrollmentId, risk) {
  const existingRes = await query(
    `SELECT alert_id, risk_level, reason
       FROM alerts
      WHERE enrollment_id = $1 AND is_resolved = FALSE
      ORDER BY created_at DESC`,
    [enrollmentId]
  );

  if (risk.risk_level === 'none') {
    if (existingRes.rows.length > 0) {
      await query(
        `UPDATE alerts SET is_resolved = TRUE WHERE enrollment_id = $1 AND is_resolved = FALSE`,
        [enrollmentId]
      );
    }
    return;
  }

  const latest = existingRes.rows[0];
  if (latest && latest.risk_level === risk.risk_level && latest.reason === risk.reason_text) {
    // Keep single active alert clean if duplicate unresolved rows existed
    if (existingRes.rows.length > 1) {
      await query(
        `UPDATE alerts SET is_resolved = TRUE
          WHERE enrollment_id = $1 AND is_resolved = FALSE AND alert_id <> $2`,
        [enrollmentId, latest.alert_id]
      );
    }
    return;
  }

  // Resolve outdated alert rows and insert updated alert snapshot
  if (existingRes.rows.length > 0) {
    await query(
      `UPDATE alerts SET is_resolved = TRUE WHERE enrollment_id = $1 AND is_resolved = FALSE`,
      [enrollmentId]
    );
  }

  await query(
    `INSERT INTO alerts (enrollment_id, risk_level, reason, is_resolved)
     VALUES ($1, $2, $3, FALSE)`,
    [enrollmentId, risk.risk_level, risk.reason_text]
  );
}

/**
 * Re-synchronizes alerts for every enrollment in a given subject (e.g. after component/assessment edits).
 */
export async function syncSubjectEnrollmentsAlerts(subjectId) {
  const enrRes = await query(
    `SELECT enrollment_id FROM enrollments WHERE subject_id = $1`,
    [subjectId]
  );
  for (const row of enrRes.rows) {
    await evaluateAndSyncEnrollment(row.enrollment_id, { syncAlerts: true });
  }
}

/**
 * Builds complete Student Dashboard payload: enrolled subjects, standings, Term GPA, alerts, and scale info.
 */
export async function getStudentDashboard(studentId, termFilter = null) {
  const params = [studentId];
  let termClause = '';
  if (termFilter) {
    params.push(termFilter);
    termClause = `AND s.term = $2`;
  }

  const enrRes = await query(
    `SELECT e.enrollment_id
       FROM enrollments e
       JOIN subjects s ON s.subject_id = e.subject_id
      WHERE e.student_id = $1 ${termClause}
      ORDER BY s.code ASC`,
    params
  );

  const enrollments = [];
  for (const row of enrRes.rows) {
    const evaluated = await evaluateAndSyncEnrollment(row.enrollment_id, { syncAlerts: true });
    if (evaluated) enrollments.push(evaluated);
  }

  const termGpa = computeTermGPA(enrollments);
  const atRiskSubjects = enrollments.filter((e) => e.risk.risk_level === 'high' || e.risk.risk_level === 'medium');
  const watchSubjects = enrollments.filter((e) => e.risk.risk_level === 'low');
  const totalMissed = enrollments.reduce((sum, e) => sum + e.missed_submissions_count, 0);
  const totalUnits = enrollments.reduce((sum, e) => sum + Number(e.units || 3), 0);

  const termsRes = await query(
    `SELECT DISTINCT s.term
       FROM enrollments e
       JOIN subjects s ON s.subject_id = e.subject_id
      WHERE e.student_id = $1
      ORDER BY s.term DESC`,
    [studentId]
  );

  return {
    term_gpa: termGpa,
    total_subjects: enrollments.length,
    total_units: totalUnits,
    at_risk_count: atRiskSubjects.length,
    watch_count: watchSubjects.length,
    total_missed_submissions: totalMissed,
    available_terms: termsRes.rows.map((r) => r.term),
    grading_scale: UNIVERSITY_GRADING_SCALE,
    target_grade_options: TARGET_GRADE_OPTIONS,
    subjects: enrollments
  };
}

/**
 * Builds complete Instructor & Academic Adviser Dashboard payload:
 * - Subjects taught (or all subjects in Department Advising mode)
 * - Class performance summaries, grade distribution, at-risk early-warning roster, and per-student trends.
 */
export async function getInstructorDashboard(instructorId, { viewAllAdvising = false } = {}) {
  const subjRes = viewAllAdvising
    ? await query(
        `SELECT s.subject_id, s.code, s.title, s.term, s.units, s.instructor_id,
                u.name AS instructor_name
           FROM subjects s
           LEFT JOIN users u ON u.user_id = s.instructor_id
          ORDER BY s.term DESC, s.code ASC`
      )
    : await query(
        `SELECT s.subject_id, s.code, s.title, s.term, s.units, s.instructor_id,
                u.name AS instructor_name
           FROM subjects s
           LEFT JOIN users u ON u.user_id = s.instructor_id
          WHERE s.instructor_id = $1
          ORDER BY s.term DESC, s.code ASC`,
        [instructorId]
      );

  const subjectSummaries = [];
  const allAtRiskEnrollments = [];

  for (const subj of subjRes.rows) {
    const enrRes = await query(
      `SELECT enrollment_id FROM enrollments WHERE subject_id = $1 ORDER BY enrollment_id ASC`,
      [subj.subject_id]
    );

    const studentStandings = [];
    for (const row of enrRes.rows) {
      const st = await evaluateAndSyncEnrollment(row.enrollment_id, { syncAlerts: true });
      if (st) {
        studentStandings.push(st);
        if (st.risk.risk_level !== 'none') {
          allAtRiskEnrollments.push(st);
        }
      }
    }

    const gradedStudents = studentStandings.filter((s) => s.running_percent !== null);
    const avgPercent =
      gradedStudents.length > 0
        ? Math.round(
            (gradedStudents.reduce((acc, s) => acc + s.running_percent, 0) / gradedStudents.length) *
              100
          ) / 100
        : null;
    const avgGrade =
      gradedStudents.length > 0
        ? Math.round(
            (gradedStudents.reduce((acc, s) => acc + s.running_grade, 0) / gradedStudents.length) *
              100
          ) / 100
        : null;
    const passingCount = gradedStudents.filter((s) => s.running_grade <= 3.0).length;
    const passingRate =
      gradedStudents.length > 0
        ? Math.round((passingCount / gradedStudents.length) * 1000) / 10
        : null;

    // Grade bucket counts for Chart.js bar chart
    const distribution = {
      '1.00-1.50 (Excellent/Very Good)': gradedStudents.filter((s) => s.running_grade <= 1.5).length,
      '1.75-2.25 (Good)': gradedStudents.filter((s) => s.running_grade >= 1.75 && s.running_grade <= 2.25).length,
      '2.50-2.75 (Satisfactory/Fair)': gradedStudents.filter((s) => s.running_grade >= 2.5 && s.running_grade <= 2.75).length,
      '3.00 (Borderline Passing)': gradedStudents.filter((s) => s.running_grade === 3.0).length,
      '5.00 (Failing)': gradedStudents.filter((s) => s.running_grade === 5.0).length
    };

    const [compRes, classAssessRes] = await Promise.all([
      query(
        `SELECT component_id, subject_id, name, category, weight_percent
           FROM grading_components
          WHERE subject_id = $1
          ORDER BY component_id ASC`,
        [subj.subject_id]
      ),
      query(
        `SELECT a.assessment_id, a.component_id, gc.name AS component_name, gc.category,
                a.title, a.max_score, a.due_date
           FROM assessments a
           JOIN grading_components gc ON gc.component_id = a.component_id
          WHERE gc.subject_id = $1 AND a.student_owner_id IS NULL
          ORDER BY COALESCE(a.due_date, CURRENT_DATE) ASC, a.assessment_id ASC`,
        [subj.subject_id]
      )
    ]);

    subjectSummaries.push({
      subject_id: Number(subj.subject_id),
      code: subj.code,
      title: subj.title,
      term: subj.term,
      units: Number(subj.units || 3),
      instructor_id: subj.instructor_id ? Number(subj.instructor_id) : null,
      instructor_name: subj.instructor_name || 'Unassigned',
      enrolled_count: studentStandings.length,
      average_percent: avgPercent,
      average_grade: avgGrade,
      passing_rate: passingRate,
      high_risk_count: studentStandings.filter((s) => s.risk.risk_level === 'high').length,
      medium_risk_count: studentStandings.filter((s) => s.risk.risk_level === 'medium').length,
      low_risk_count: studentStandings.filter((s) => s.risk.risk_level === 'low').length,
      distribution,
      grading_components: compRes.rows.map((c) => ({
        ...c,
        component_id: Number(c.component_id),
        subject_id: Number(c.subject_id),
        weight_percent: Number(c.weight_percent)
      })),
      class_assessments: classAssessRes.rows.map((a) => ({
        ...a,
        assessment_id: Number(a.assessment_id),
        component_id: Number(a.component_id),
        max_score: Number(a.max_score),
        due_date: a.due_date ? String(a.due_date).slice(0, 10) : null
      })),
      students: studentStandings
    });
  }

  // Sort early-warning list by severity (high -> medium -> low) then lowest percentage
  const severityOrder = { high: 3, medium: 2, low: 1, none: 0 };
  allAtRiskEnrollments.sort((a, b) => {
    const diff = severityOrder[b.risk.risk_level] - severityOrder[a.risk.risk_level];
    if (diff !== 0) return diff;
    return (a.running_percent ?? 100) - (b.running_percent ?? 100);
  });

  const uniqueStudentIds = new Set();
  for (const s of subjectSummaries) {
    for (const st of s.students) uniqueStudentIds.add(st.student_id);
  }

  return {
    view_mode: viewAllAdvising ? 'adviser_all' : 'instructor_assigned',
    total_subjects: subjectSummaries.length,
    total_unique_students: uniqueStudentIds.size,
    high_risk_alerts_count: allAtRiskEnrollments.filter((e) => e.risk.risk_level === 'high').length,
    medium_risk_alerts_count: allAtRiskEnrollments.filter((e) => e.risk.risk_level === 'medium').length,
    watch_alerts_count: allAtRiskEnrollments.filter((e) => e.risk.risk_level === 'low').length,
    at_risk_list: allAtRiskEnrollments,
    grading_scale: UNIVERSITY_GRADING_SCALE,
    subjects: subjectSummaries
  };
}
