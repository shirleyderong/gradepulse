import bcrypt from 'bcryptjs';
import { query, execSql } from './index.js';
import { evaluateAndSyncEnrollment } from '../services/academicService.js';

function offsetDateISO(daysFromToday) {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return d.toISOString().slice(0, 10);
}

/**
 * Seeds realistic academic data for GradePulse across students, instructors/advisers, and administrators.
 */
export async function seedDatabase({ forceReset = false } = {}) {
  if (forceReset) {
    await execSql(`
      TRUNCATE TABLE alerts, target_grades, scores, assessments, grading_components, enrollments, subjects, users
      RESTART IDENTITY CASCADE;
    `);
  }

  const existing = await query(`SELECT COUNT(*) AS count FROM users`);
  if (Number(existing.rows[0]?.count || 0) > 0 && !forceReset) {
    return { seeded: false };
  }

  const passwordHash = await bcrypt.hash('Password123!', 10);

  // 1. Insert Users
  const usersToCreate = [
    {
      key: 'admin',
      name: 'Maria Lourdes Santos',
      email: 'admin@gradepulse.edu.ph',
      role: 'admin',
      id_number: 'ADM-001'
    },
    {
      key: 'inst_reyes',
      name: 'Prof. Elena Reyes',
      email: 'instructor@gradepulse.edu.ph',
      role: 'instructor',
      id_number: 'INST-104'
    },
    {
      key: 'inst_cruz',
      name: 'Prof. Daniel Cruz',
      email: 'prof.cruz@gradepulse.edu.ph',
      role: 'instructor',
      id_number: 'INST-109'
    },
    {
      key: 'alex',
      name: 'Alex Rivera',
      email: 'student@gradepulse.edu.ph',
      role: 'student',
      id_number: '2023-4102'
    },
    {
      key: 'marco',
      name: 'Marco Villanueva',
      email: 'atrisk@gradepulse.edu.ph',
      role: 'student',
      id_number: '2023-4188'
    },
    {
      key: 'bianca',
      name: 'Bianca Lim',
      email: 'bianca.lim@gradepulse.edu.ph',
      role: 'student',
      id_number: '2023-3915'
    },
    {
      key: 'kc',
      name: 'Kc Jane Abirin',
      email: 'kc.abirin@gradepulse.edu.ph',
      role: 'student',
      id_number: '2023-3771'
    },
    {
      key: 'shirley',
      name: 'Shirley Mae S. Derong',
      email: 'shirley.derong@gradepulse.edu.ph',
      role: 'student',
      id_number: '2023-0866'
    },
    {
      key: 'manuel',
      name: 'Manuel John R. Mabalod',
      email: 'manuel.mabalod@gradepulse.edu.ph',
      role: 'student',
      id_number: '2023-1271'
    },
    {
      key: 'christian',
      name: 'Christian A. Abao',
      email: 'christian.abao@gradepulse.edu.ph',
      role: 'student',
      id_number: '2023-3762'
    }
  ];

  const userIds = {};
  for (const u of usersToCreate) {
    const res = await query(
      `INSERT INTO users (name, email, password_hash, role, id_number)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING user_id`,
      [u.name, u.email, passwordHash, u.role, u.id_number]
    );
    userIds[u.key] = Number(res.rows[0].user_id);
  }

  const term = '1st Semester AY 2026-2027';

  // 2. Insert Subjects, Grading Components, and Assessments
  const subjectDefinitions = [
    {
      key: 'ccc151',
      code: 'CCC151',
      title: 'Information Management and Database Systems',
      units: 3,
      instructor: userIds.inst_reyes,
      components: [
        {
          key: 'quiz',
          name: 'Quizzes',
          category: 'quiz',
          weight: 20,
          assessments: [
            { key: 'q1', title: 'Quiz 1: ER Modeling & Relational Keys', max: 20, offset: -42 },
            { key: 'q2', title: 'Quiz 2: Normalization (1NF to BCNF)', max: 25, offset: -24 },
            { key: 'q3', title: 'Quiz 3: Transactions & Indexing', max: 25, offset: 9 }
          ]
        },
        {
          key: 'lab',
          name: 'Laboratory Exercises',
          category: 'laboratory',
          weight: 25,
          assessments: [
            { key: 'l1', title: 'Lab 1: PostgreSQL DDL & Constraints', max: 50, offset: -36 },
            { key: 'l2', title: 'Lab 2: Multi-Table SQL Joins & Views', max: 50, offset: -18 },
            { key: 'l3', title: 'Lab 3: Stored Procedures & Triggers', max: 50, offset: 12 }
          ]
        },
        {
          key: 'proj',
          name: 'Database Capstone Project',
          category: 'project',
          weight: 25,
          assessments: [
            { key: 'p1', title: 'Milestone 1: Schema & ERD Proposal', max: 50, offset: -28 },
            { key: 'p2', title: 'Final Database Web Application', max: 100, offset: 18 }
          ]
        },
        {
          key: 'exam',
          name: 'Major Examinations',
          category: 'exam',
          weight: 30,
          assessments: [
            { key: 'e1', title: 'Midterm Examination', max: 100, offset: -12 },
            { key: 'e2', title: 'Final Departmental Examination', max: 100, offset: 24 }
          ]
        }
      ]
    },
    {
      key: 'ite183',
      code: 'ITE183',
      title: 'Web Systems and Technologies',
      units: 3,
      instructor: userIds.inst_reyes,
      components: [
        {
          key: 'quiz',
          name: 'Quizzes',
          category: 'quiz',
          weight: 20,
          assessments: [
            { key: 'q1', title: 'Quiz 1: Semantic HTML & WCAG Accessibility', max: 20, offset: -40 },
            { key: 'q2', title: 'Quiz 2: REST APIs, JWT & CORS', max: 20, offset: -19 },
            { key: 'q3', title: 'Quiz 3: Deployment & Web Security', max: 20, offset: 10 }
          ]
        },
        {
          key: 'lab',
          name: 'Laboratory Activities',
          category: 'laboratory',
          weight: 30,
          assessments: [
            { key: 'l1', title: 'Lab 1: Responsive Tailwind Layout', max: 50, offset: -33 },
            { key: 'l2', title: 'Lab 2: React State & Chart.js Analytics', max: 50, offset: -21 },
            { key: 'l3', title: 'Lab 3: Express + JWT Protected Routes', max: 50, offset: -8 }
          ]
        },
        {
          key: 'proj',
          name: 'Full-Stack Web Project',
          category: 'project',
          weight: 25,
          assessments: [
            { key: 'p1', title: 'UI/UX Wireframe & API Contract', max: 40, offset: -26 },
            { key: 'p2', title: 'Final Deployed Web System', max: 100, offset: 20 }
          ]
        },
        {
          key: 'exam',
          name: 'Examinations',
          category: 'exam',
          weight: 25,
          assessments: [
            { key: 'e1', title: 'Midterm Practical & Written Exam', max: 100, offset: -14 },
            { key: 'e2', title: 'Final Comprehensive Exam', max: 100, offset: 25 }
          ]
        }
      ]
    },
    {
      key: 'csc145',
      code: 'CSC145',
      title: 'Software Engineering',
      units: 3,
      instructor: userIds.inst_cruz,
      components: [
        {
          key: 'quiz',
          name: 'Quizzes',
          category: 'quiz',
          weight: 20,
          assessments: [
            { key: 'q1', title: 'Quiz 1: Agile & Requirements Engineering', max: 30, offset: -38 },
            { key: 'q2', title: 'Quiz 2: UML, Architecture & Design Patterns', max: 30, offset: -16 },
            { key: 'q3', title: 'Quiz 3: Software QA & Verification', max: 30, offset: 8 }
          ]
        },
        {
          key: 'lab',
          name: 'Sprint Lab Deliverables',
          category: 'laboratory',
          weight: 20,
          assessments: [
            { key: 'l1', title: 'Sprint 1: User Stories & Backlog', max: 40, offset: -30 },
            { key: 'l2', title: 'Sprint 2: CI Workflow & Unit Tests', max: 40, offset: -10 }
          ]
        },
        {
          key: 'proj',
          name: 'Team Software Project',
          category: 'project',
          weight: 30,
          assessments: [
            { key: 'p1', title: 'SRS Document & Prototype Review', max: 50, offset: -22 },
            { key: 'p2', title: 'Final Release & Defense', max: 100, offset: 19 }
          ]
        },
        {
          key: 'exam',
          name: 'Major Examinations',
          category: 'exam',
          weight: 30,
          assessments: [
            { key: 'e1', title: 'Midterm Examination', max: 100, offset: -11 },
            { key: 'e2', title: 'Final Examination', max: 100, offset: 23 }
          ]
        }
      ]
    },
    {
      key: 'mat102',
      code: 'MAT102',
      title: 'Discrete Structures and Logic',
      units: 3,
      instructor: userIds.inst_cruz,
      components: [
        {
          key: 'quiz',
          name: 'Problem Set Quizzes',
          category: 'quiz',
          weight: 30,
          assessments: [
            { key: 'q1', title: 'Quiz 1: Propositional & Predicate Logic', max: 25, offset: -39 },
            { key: 'q2', title: 'Quiz 2: Proof Techniques & Induction', max: 25, offset: -20 },
            { key: 'q3', title: 'Quiz 3: Combinatorics & Recurrence', max: 25, offset: -3 },
            { key: 'q4', title: 'Quiz 4: Graph Theory & Trees', max: 25, offset: 14 }
          ]
        },
        {
          key: 'lab',
          name: 'Computational Problem Labs',
          category: 'laboratory',
          weight: 20,
          assessments: [
            { key: 'l1', title: 'Lab 1: Set Operations & Relations in Code', max: 40, offset: -27 },
            { key: 'l2', title: 'Lab 2: Shortest Path Graph Algorithms', max: 40, offset: 11 }
          ]
        },
        {
          key: 'exam',
          name: 'Major Examinations',
          category: 'exam',
          weight: 50,
          assessments: [
            { key: 'e1', title: 'Midterm Examination', max: 100, offset: -13 },
            { key: 'e2', title: 'Final Examination', max: 100, offset: 22 }
          ]
        }
      ]
    }
  ];

  const subjectMap = {};
  for (const subj of subjectDefinitions) {
    const sRes = await query(
      `INSERT INTO subjects (code, title, term, units, instructor_id)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING subject_id`,
      [subj.code, subj.title, term, subj.units, subj.instructor]
    );
    const subjectId = Number(sRes.rows[0].subject_id);
    const assessIds = {};

    for (const comp of subj.components) {
      const cRes = await query(
        `INSERT INTO grading_components (subject_id, name, category, weight_percent)
         VALUES ($1, $2, $3, $4)
         RETURNING component_id`,
        [subjectId, comp.name, comp.category, comp.weight]
      );
      const compId = Number(cRes.rows[0].component_id);

      for (const a of comp.assessments) {
        const aRes = await query(
          `INSERT INTO assessments (component_id, title, max_score, due_date, student_owner_id, created_by)
           VALUES ($1, $2, $3, $4, NULL, $5)
           RETURNING assessment_id`,
          [compId, a.title, a.max, offsetDateISO(a.offset), subj.instructor]
        );
        assessIds[a.key] = Number(aRes.rows[0].assessment_id);
      }
    }

    subjectMap[subj.key] = { subjectId, assessIds };
  }

  // Helper to enroll a student, set optional target grade, and populate scores
  async function enrollAndScore(studentKey, subjectKey, targetGrade, scoreEntries) {
    const studentId = userIds[studentKey];
    const { subjectId, assessIds } = subjectMap[subjectKey];

    const enrRes = await query(
      `INSERT INTO enrollments (student_id, subject_id)
       VALUES ($1, $2)
       RETURNING enrollment_id`,
      [studentId, subjectId]
    );
    const enrollmentId = Number(enrRes.rows[0].enrollment_id);

    if (targetGrade !== null) {
      await query(
        `INSERT INTO target_grades (enrollment_id, target_grade)
         VALUES ($1, $2)`,
        [enrollmentId, targetGrade]
      );
    }

    for (const [aKey, val] of Object.entries(scoreEntries)) {
      const assessmentId = assessIds[aKey];
      if (!assessmentId) continue;
      if (val === 'missing') {
        await query(
          `INSERT INTO scores (assessment_id, student_id, raw_score, status)
           VALUES ($1, $2, 0, 'missing')`,
          [assessmentId, studentId]
        );
      } else if (typeof val === 'number') {
        await query(
          `INSERT INTO scores (assessment_id, student_id, raw_score, status)
           VALUES ($1, $2, $3, 'submitted')`,
          [assessmentId, studentId, val]
        );
      }
    }

    await evaluateAndSyncEnrollment(enrollmentId, { syncAlerts: true });
  }

  // 3. Populate Student Enrollments & Realistic Grade Trajectories

  // Alex Rivera (Primary Demo Student: mixed strong + borderline CSC145 + 1 overdue quiz in MAT102)
  await enrollAndScore('alex', 'ite183', 1.25, {
    q1: 18, q2: 19, l1: 46, l2: 45, l3: 47, p1: 37, e1: 89
  });
  await enrollAndScore('alex', 'ccc151', 1.50, {
    q1: 17, q2: 21, l1: 44, l2: 43, p1: 42, e1: 84
  });
  await enrollAndScore('alex', 'csc145', 2.00, {
    // Starts okay (22/30 = 73%) then drops to ~62.5% (3.00 Borderline Passing -> Early Warning Alert!)
    q1: 22, l1: 29, p1: 31, q2: 18, l2: 24, e1: 59
  });
  await enrollAndScore('alex', 'mat102', 1.75, {
    // Notice q3 (-3 days ago) is intentionally left unrecorded -> Overdue watch alert so student can enter score!
    q1: 20, l1: 32, q2: 19, e1: 77
  });

  // Marco Villanueva (High-Risk Demo Student: failing <60% + repeated missed submissions)
  await enrollAndScore('marco', 'ccc151', 2.75, {
    q1: 13, l1: 32, p1: 28, q2: 11, l2: 'missing', e1: 46
  });
  await enrollAndScore('marco', 'ite183', 2.50, {
    q1: 14, l1: 34, p1: 26, q2: 'missing', l2: 31, e1: 58, l3: 'missing'
  });
  await enrollAndScore('marco', 'csc145', 3.00, {
    q1: 18, l1: 24, p1: 27, q2: 15, e1: 51, l2: 'missing'
  });

  // Bianca Lim (Moderate Risk Demo Student: 2.75 borderline & repeated missed labs)
  await enrollAndScore('bianca', 'ccc151', 2.25, {
    q1: 15, l1: 36, p1: 34, q2: 16, l2: 33, e1: 65
  });
  await enrollAndScore('bianca', 'ite183', 2.00, {
    q1: 17, l1: 41, p1: 34, l2: 'missing', q2: 16, e1: 78, l3: 'missing'
  });
  await enrollAndScore('bianca', 'mat102', 2.25, {
    q1: 18, l1: 28, q2: 16, e1: 67, q3: 16
  });

  // Team Member Accounts (Strong / varied standings for realistic class distribution charts)
  await enrollAndScore('kc', 'ite183', 1.00, {
    q1: 19, q2: 20, l1: 49, l2: 48, l3: 49, p1: 39, e1: 94
  });
  await enrollAndScore('kc', 'ccc151', 1.25, {
    q1: 18, q2: 23, l1: 47, l2: 46, p1: 47, e1: 91
  });

  await enrollAndScore('shirley', 'ccc151', 1.00, {
    q1: 20, q2: 24, l1: 49, l2: 50, p1: 49, e1: 96
  });
  await enrollAndScore('shirley', 'ite183', 1.25, {
    q1: 19, q2: 19, l1: 47, l2: 48, l3: 48, p1: 38, e1: 93
  });

  await enrollAndScore('manuel', 'ite183', 1.25, {
    q1: 18, q2: 19, l1: 48, l2: 47, l3: 49, p1: 38, e1: 92
  });
  await enrollAndScore('manuel', 'csc145', 1.25, {
    q1: 28, l1: 38, p1: 47, q2: 27, e1: 91, l2: 37
  });

  await enrollAndScore('christian', 'ite183', 1.50, {
    q1: 18, q2: 17, l1: 45, l2: 46, l3: 45, p1: 36, e1: 87
  });
  await enrollAndScore('christian', 'csc145', 1.50, {
    q1: 26, l1: 35, p1: 44, q2: 25, e1: 86, l2: 35
  });

  return { seeded: true };
}

export async function seedIfEmpty() {
  return seedDatabase({ forceReset: false });
}
