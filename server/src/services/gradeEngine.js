/**
 * GradePulse Grade Computation, Early-Warning Risk Rules, and Target Grade Planner Engine
 *
 * Implements the University 1.00 to 5.00 numerical grading scale (1.00 = highest, 3.00 = passing, 5.00 = failing),
 * weighted running standing computation, chronological grade trend generation, deterministic early-warning rules,
 * and analytical Target Grade Planner calculations.
 */

export const UNIVERSITY_GRADING_SCALE = [
  { grade: 1.00, minPercent: 96.0, maxPercent: 100.0, label: 'Excellent' },
  { grade: 1.25, minPercent: 92.0, maxPercent: 95.99, label: 'Excellent' },
  { grade: 1.50, minPercent: 88.0, maxPercent: 91.99, label: 'Very Good' },
  { grade: 1.75, minPercent: 84.0, maxPercent: 87.99, label: 'Very Good' },
  { grade: 2.00, minPercent: 80.0, maxPercent: 83.99, label: 'Good' },
  { grade: 2.25, minPercent: 75.0, maxPercent: 79.99, label: 'Good' },
  { grade: 2.50, minPercent: 70.0, maxPercent: 74.99, label: 'Satisfactory' },
  { grade: 2.75, minPercent: 65.0, maxPercent: 69.99, label: 'Fair (Near Borderline)' },
  { grade: 3.00, minPercent: 60.0, maxPercent: 64.99, label: 'Passing (Borderline)' },
  { grade: 5.00, minPercent: 0.0,  maxPercent: 59.99, label: 'Failing' }
];

export const TARGET_GRADE_OPTIONS = UNIVERSITY_GRADING_SCALE.filter((tier) => tier.grade <= 3.00);

export function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

/**
 * Converts a percentage (0-100) into the university's 1.00 to 5.00 numerical scale.
 */
export function percentageToUniversityGrade(percent) {
  if (percent === null || percent === undefined || Number.isNaN(Number(percent))) {
    return null;
  }
  const p = Number(percent);
  for (const tier of UNIVERSITY_GRADING_SCALE) {
    if (p >= tier.minPercent) {
      return { grade: tier.grade, label: tier.label, minPercent: tier.minPercent };
    }
  }
  return { grade: 5.00, label: 'Failing', minPercent: 0 };
}

/**
 * Returns the minimum percentage required to achieve a target numerical grade (e.g. 1.75 -> 84.0%).
 */
export function requiredPercentForGrade(targetGrade) {
  const num = Number(targetGrade);
  const found = UNIVERSITY_GRADING_SCALE.find((t) => Math.abs(t.grade - num) < 0.01);
  return found ? found.minPercent : 60.0;
}

function toISODateOnly(value) {
  if (!value) return null;
  if (typeof value === 'string') return value.slice(0, 10);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

/**
 * Computes full academic standing, component breakdown, chronological trend,
 * early-warning risk evaluation, and target grade plan for one student enrollment.
 *
 * @param {Object} params
 * @param {Array} params.components - grading_components rows [{ component_id, name, category, weight_percent }]
 * @param {Array} params.assessments - assessments rows visible to student [{ assessment_id, component_id, title, max_score, due_date, created_at }]
 * @param {Array} params.scores - student's score rows [{ score_id, assessment_id, raw_score, status, updated_at }]
 * @param {number|null} params.targetGrade - numerical target grade (1.00 - 3.00) or null
 * @param {string} [params.referenceDate] - YYYY-MM-DD date string for overdue checks (defaults to today)
 */
export function computeSubjectStanding({
  components = [],
  assessments = [],
  scores = [],
  targetGrade = null,
  referenceDate = new Date().toISOString().slice(0, 10)
}) {
  const scoreMap = new Map();
  for (const s of scores) {
    scoreMap.set(Number(s.assessment_id), s);
  }

  const totalConfiguredWeight = components.reduce((acc, c) => acc + Number(c.weight_percent || 0), 0);
  const weightScale = totalConfiguredWeight > 0 ? 100 / totalConfiguredWeight : 1;

  let explicitMissedCount = 0;
  let overdueUnrecordedCount = 0;
  let completedAssessmentsCount = 0;
  let remainingAssessmentsCount = 0;

  const enrichedAssessments = assessments.map((a) => {
    const score = scoreMap.get(Number(a.assessment_id));
    const maxScore = Number(a.max_score);
    const dueDate = toISODateOnly(a.due_date);
    const status = score ? score.status : null;
    const hasSubmittedScore =
      score && status === 'submitted' && score.raw_score !== null && score.raw_score !== undefined;
    const isExplicitMissing = score && status === 'missing';
    const isExcused = score && status === 'excused';
    const isOverdueUnrecorded = !score && Boolean(dueDate && dueDate < referenceDate);

    if (isExplicitMissing) explicitMissedCount += 1;
    if (isOverdueUnrecorded) overdueUnrecordedCount += 1;

    const isGraded = Boolean(hasSubmittedScore || isExplicitMissing);
    if (isGraded) {
      completedAssessmentsCount += 1;
    } else if (!isExcused) {
      remainingAssessmentsCount += 1;
    }

    const effectiveRawScore = hasSubmittedScore
      ? Number(score.raw_score)
      : isExplicitMissing
        ? 0
        : null;

    const percentScore =
      isGraded && maxScore > 0 ? round2((effectiveRawScore / maxScore) * 100) : null;

    return {
      assessment_id: Number(a.assessment_id),
      component_id: Number(a.component_id),
      title: a.title,
      max_score: maxScore,
      due_date: dueDate,
      student_owner_id: a.student_owner_id ? Number(a.student_owner_id) : null,
      created_at: a.created_at || null,
      score_id: score ? Number(score.score_id) : null,
      // Recorded by the instructor/admin (not the student) -> official, read-only for the student
      score_locked: Boolean(
        score &&
          score.recorded_by !== null &&
          score.recorded_by !== undefined &&
          score.student_id !== undefined &&
          Number(score.recorded_by) !== Number(score.student_id)
      ),
      raw_score: hasSubmittedScore ? Number(score.raw_score) : isExplicitMissing ? 0 : null,
      status: status || (isOverdueUnrecorded ? 'overdue' : 'pending'),
      is_graded: isGraded,
      is_overdue_unrecorded: isOverdueUnrecorded,
      is_missed: Boolean(isExplicitMissing || isOverdueUnrecorded),
      percent_score: percentScore
    };
  });

  // Component breakdown
  let activeWeightSum = 0;
  let weightedRunningAccumulator = 0;
  let overallEarnedPointsPercent = 0;

  // Target planner linear model: FinalPercent(p) = lockedContribution + p * remainingSensitivity
  let lockedContribution = 0;
  let remainingSensitivity = 0;

  const componentBreakdown = components.map((comp) => {
    const compId = Number(comp.component_id);
    const rawWeight = Number(comp.weight_percent);
    const normalizedWeight = rawWeight * weightScale;

    const compAssessments = enrichedAssessments.filter((a) => a.component_id === compId);
    const activeAssessments = compAssessments.filter((a) => a.status !== 'excused');
    const gradedAssessments = activeAssessments.filter((a) => a.is_graded);
    const remainingCompAssessments = activeAssessments.filter((a) => !a.is_graded);

    const earnedPoints = gradedAssessments.reduce((sum, a) => sum + Number(a.raw_score || 0), 0);
    const gradedMaxPoints = gradedAssessments.reduce((sum, a) => sum + a.max_score, 0);
    const remainingMaxPoints = remainingCompAssessments.reduce((sum, a) => sum + a.max_score, 0);
    const totalMaxPoints = gradedMaxPoints + remainingMaxPoints;

    let runningComponentPercent = null;
    if (gradedMaxPoints > 0) {
      runningComponentPercent = (earnedPoints / gradedMaxPoints) * 100;
      activeWeightSum += normalizedWeight;
      weightedRunningAccumulator += normalizedWeight * runningComponentPercent;
    }

    if (totalMaxPoints > 0) {
      const lockedComp = normalizedWeight * (earnedPoints / totalMaxPoints);
      const remComp = normalizedWeight * (remainingMaxPoints / totalMaxPoints);
      lockedContribution += lockedComp;
      remainingSensitivity += remComp;
      overallEarnedPointsPercent += lockedComp;
    } else {
      // No assessments posted yet in this component -> its entire weight is still open/remaining
      remainingSensitivity += normalizedWeight;
    }

    return {
      component_id: compId,
      name: comp.name,
      category: comp.category || 'other',
      weight_percent: round2(rawWeight),
      normalized_weight: round2(normalizedWeight),
      earned_points: round2(earnedPoints),
      graded_max_points: round2(gradedMaxPoints),
      remaining_max_points: round2(remainingMaxPoints),
      total_max_points: round2(totalMaxPoints),
      running_percent: runningComponentPercent !== null ? round2(runningComponentPercent) : null,
      graded_count: gradedAssessments.length,
      remaining_count: remainingCompAssessments.length,
      assessments: compAssessments
    };
  });

  const runningPercent =
    activeWeightSum > 0 ? round2(weightedRunningAccumulator / activeWeightSum) : null;
  const gradeInfo = percentageToUniversityGrade(runningPercent);

  // Chronological Grade Trend across graded assessments
  const gradedChronological = enrichedAssessments
    .filter((a) => a.is_graded)
    .sort((a, b) => {
      const da = a.due_date || toISODateOnly(a.created_at) || '9999-12-31';
      const db = b.due_date || toISODateOnly(b.created_at) || '9999-12-31';
      if (da !== db) return da.localeCompare(db);
      return a.assessment_id - b.assessment_id;
    });

  const compWeightMap = new Map(
    components.map((c) => [Number(c.component_id), Number(c.weight_percent) * weightScale])
  );

  const trend = [];
  const cumulativeByComp = new Map();
  for (const item of gradedChronological) {
    const prev = cumulativeByComp.get(item.component_id) || { earned: 0, max: 0 };
    prev.earned += Number(item.raw_score || 0);
    prev.max += item.max_score;
    cumulativeByComp.set(item.component_id, prev);

    let stepWeight = 0;
    let stepWeightedSum = 0;
    for (const [cId, totals] of cumulativeByComp.entries()) {
      if (totals.max > 0) {
        const w = compWeightMap.get(cId) || 0;
        stepWeight += w;
        stepWeightedSum += w * ((totals.earned / totals.max) * 100);
      }
    }
    const stepPercent = stepWeight > 0 ? round2(stepWeightedSum / stepWeight) : 0;
    const stepGrade = percentageToUniversityGrade(stepPercent);
    trend.push({
      assessment_id: item.assessment_id,
      label: item.title,
      date: item.due_date,
      assessment_percent: item.percent_score,
      running_percent: stepPercent,
      running_grade: stepGrade ? stepGrade.grade : null
    });
  }

  // Screen-reader accessible text summary of the grade trend chart
  let trendSummary = 'No graded assessments recorded yet for this subject.';
  if (trend.length === 1) {
    const first = trend[0];
    trendSummary = `Based on 1 recorded assessment (${first.label}), current running standing is ${first.running_percent}% (Grade ${first.running_grade.toFixed(2)}).`;
  } else if (trend.length > 1) {
    const first = trend[0];
    const last = trend[trend.length - 1];
    const diff = round2(last.running_percent - first.running_percent);
    const direction =
      diff > 1.5 ? `improved by ${diff} percentage points`
      : diff < -1.5 ? `declined by ${Math.abs(diff)} percentage points`
      : 'remained steady';
    trendSummary = `Across ${trend.length} recorded assessments from ${first.label} (${first.running_percent}%, Grade ${first.running_grade.toFixed(2)}) to ${last.label} (${last.running_percent}%, Grade ${last.running_grade.toFixed(2)}), running standing ${direction}. The passing cutoff is 60% (Grade 3.00).`;
  }

  // Deterministic Early-Warning Risk Evaluation
  const totalMissedCount = explicitMissedCount + overdueUnrecordedCount;
  const risk = evaluateEarlyWarningRisk({
    runningPercent,
    runningGrade: gradeInfo ? gradeInfo.grade : null,
    totalMissedCount,
    explicitMissedCount,
    overdueUnrecordedCount,
    trend,
    targetGrade
  });

  // Target Grade Planner computation
  const effectiveTarget = targetGrade !== null && targetGrade !== undefined ? Number(targetGrade) : 1.75;
  const targetPlan = computeTargetGradePlan({
    targetGrade: effectiveTarget,
    hasSavedTarget: targetGrade !== null && targetGrade !== undefined,
    lockedContribution,
    remainingSensitivity,
    remainingAssessments: enrichedAssessments.filter((a) => !a.is_graded && a.status !== 'excused'),
    components
  });

  return {
    total_configured_weight: round2(totalConfiguredWeight),
    active_weight_percent: round2(activeWeightSum),
    overall_earned_percent: round2(overallEarnedPointsPercent),
    running_percent: runningPercent,
    running_grade: gradeInfo ? gradeInfo.grade : null,
    running_label: gradeInfo ? gradeInfo.label : 'No Scores Yet',
    completed_assessments_count: completedAssessmentsCount,
    remaining_assessments_count: remainingAssessmentsCount,
    missed_submissions_count: totalMissedCount,
    explicit_missed_count: explicitMissedCount,
    overdue_unrecorded_count: overdueUnrecordedCount,
    risk,
    trend,
    trend_summary: trendSummary,
    target_plan: targetPlan,
    components: componentBreakdown
  };
}

/**
 * Rule-based Early-Warning Alert evaluator.
 */
export function evaluateEarlyWarningRisk({
  runningPercent,
  runningGrade,
  totalMissedCount,
  explicitMissedCount,
  overdueUnrecordedCount,
  trend = [],
  targetGrade = null
}) {
  const reasons = [];
  let level = 'none'; // 'none' | 'low' | 'medium' | 'high'

  const escalate = (candidate) => {
    const rank = { none: 0, low: 1, medium: 2, high: 3 };
    if (rank[candidate] > rank[level]) level = candidate;
  };

  if (runningPercent !== null) {
    if (runningPercent < 60.0) {
      escalate('high');
      reasons.push(
        `Running standing is ${runningPercent.toFixed(1)}% (Grade 5.00 — Failing), below the 60.0% passing mark.`
      );
    } else if (runningPercent < 65.0) {
      escalate('medium');
      reasons.push(
        `Running standing is ${runningPercent.toFixed(1)}% (Grade 3.00 — Borderline Passing), within 5 points of failing.`
      );
    } else if (runningPercent < 70.0) {
      escalate('medium');
      reasons.push(
        `Running standing is ${runningPercent.toFixed(1)}% (Grade 2.75), nearing the 3.00/5.00 failing threshold.`
      );
    }
  }

  if (totalMissedCount >= 3) {
    escalate('high');
    reasons.push(
      `${totalMissedCount} missed or overdue submissions recorded (${explicitMissedCount} missed, ${overdueUnrecordedCount} overdue unrecorded).`
    );
  } else if (totalMissedCount === 2) {
    // Combined borderline grade + repeated missed submissions escalates to high risk
    if (runningPercent !== null && runningPercent < 66.0) {
      escalate('high');
    } else {
      escalate('medium');
    }
    reasons.push(
      `Repeated missed submissions: 2 assessments are missed or overdue (${explicitMissedCount} missed, ${overdueUnrecordedCount} overdue).`
    );
  } else if (totalMissedCount === 1) {
    escalate('low');
    reasons.push('1 assessment submission is missed or overdue.');
  }

  // Recent sharp drop rule
  if (trend.length >= 2) {
    const prev = trend[trend.length - 2].running_percent;
    const curr = trend[trend.length - 1].running_percent;
    const drop = round2(prev - curr);
    if (drop >= 10 && curr < 75) {
      escalate('medium');
      reasons.push(
        `Running average dropped by ${drop.toFixed(1)} percentage points after ${trend[trend.length - 1].label}.`
      );
    }
  }

  // Target gap watch rule
  if (level === 'none' && targetGrade !== null && runningPercent !== null) {
    const needed = requiredPercentForGrade(targetGrade);
    if (runningPercent < needed - 6) {
      escalate('low');
      reasons.push(
        `Current standing (${runningPercent.toFixed(1)}%) is ${(needed - runningPercent).toFixed(1)} points below target grade ${Number(targetGrade).toFixed(2)} (${needed}%).`
      );
    }
  }

  const badgeLabels = {
    high: 'High Risk: Immediate Action',
    medium: 'At Risk: Early Warning',
    low: 'Watch: Needs Attention',
    none: 'On Track'
  };

  return {
    is_at_risk: level === 'high' || level === 'medium',
    risk_level: level,
    badge_label: badgeLabels[level],
    reasons,
    reason_text: reasons.join(' ')
  };
}

/**
 * Analytical Target Grade Planner: computes exact required percentage and per-assessment raw scores
 * needed across all remaining assessments to achieve the student's chosen target grade.
 */
export function computeTargetGradePlan({
  targetGrade,
  hasSavedTarget,
  lockedContribution,
  remainingSensitivity,
  remainingAssessments = [],
  components = []
}) {
  const targetMinPercent = requiredPercentForGrade(targetGrade);
  const maxPossibleFinalPercent = round2(lockedContribution + remainingSensitivity);
  const minPossibleFinalPercent = round2(lockedContribution);
  const bestPossibleGrade = percentageToUniversityGrade(maxPossibleFinalPercent);

  const compMap = new Map(components.map((c) => [Number(c.component_id), c]));

  if (remainingSensitivity <= 0.0001) {
    const achieved = lockedContribution >= targetMinPercent;
    return {
      target_grade: Number(targetGrade),
      has_saved_target: hasSavedTarget,
      target_min_percent: targetMinPercent,
      locked_percent: minPossibleFinalPercent,
      remaining_weight_percent: 0,
      max_possible_percent: maxPossibleFinalPercent,
      best_possible_grade: bestPossibleGrade ? bestPossibleGrade.grade : null,
      required_average_percent: achieved ? 0 : null,
      status: achieved ? 'secured' : 'no_remaining_assessments',
      message: achieved
        ? `All assessments are graded and your final standing (${minPossibleFinalPercent}%) meets Target Grade ${Number(targetGrade).toFixed(2)}.`
        : `All assessments are already graded (${minPossibleFinalPercent}%). No remaining assessments are open to reach ${Number(targetGrade).toFixed(2)} (${targetMinPercent}%).`,
      required_assessments: []
    };
  }

  const rawRequiredFraction = (targetMinPercent - lockedContribution) / remainingSensitivity;
  const requiredPercent = round2(Math.max(0, rawRequiredFraction * 100));

  let status = 'achievable';
  let message = '';

  if (rawRequiredFraction <= 0) {
    status = 'secured';
    message = `You have already locked in ${minPossibleFinalPercent}%, which secures Grade ${Number(targetGrade).toFixed(2)} (${targetMinPercent}% minimum) even with 0 on remaining items.`;
  } else if (rawRequiredFraction > 1) {
    status = 'unreachable';
    message = `Reaching ${Number(targetGrade).toFixed(2)} (${targetMinPercent}%) would require ${round2(rawRequiredFraction * 100)}% on remaining items. Your best achievable standing with 100% on remaining items is ${maxPossibleFinalPercent}% (Grade ${bestPossibleGrade ? bestPossibleGrade.grade.toFixed(2) : '5.00'}).`;
  } else if (requiredPercent >= 90) {
    status = 'challenging';
    message = `To reach Grade ${Number(targetGrade).toFixed(2)} (${targetMinPercent}%), you need an average of ${requiredPercent}% across your remaining assessments.`;
  } else {
    status = 'achievable';
    message = `To reach Grade ${Number(targetGrade).toFixed(2)} (${targetMinPercent}%), aim for at least ${requiredPercent}% across your remaining assessments.`;
  }

  const clampedFraction = Math.min(1, Math.max(0, rawRequiredFraction));
  const requiredAssessments = remainingAssessments.map((a) => {
    const comp = compMap.get(a.component_id);
    const exactScore = round2(clampedFraction * a.max_score);
    return {
      assessment_id: a.assessment_id,
      title: a.title,
      component_name: comp ? comp.name : 'Component',
      due_date: a.due_date,
      max_score: a.max_score,
      needed_raw_score: rawRequiredFraction > 1 ? null : exactScore,
      needed_percent: rawRequiredFraction > 1 ? round2(rawRequiredFraction * 100) : requiredPercent
    };
  });

  return {
    target_grade: Number(targetGrade),
    has_saved_target: hasSavedTarget,
    target_min_percent: targetMinPercent,
    locked_percent: minPossibleFinalPercent,
    remaining_weight_percent: round2(remainingSensitivity),
    max_possible_percent: maxPossibleFinalPercent,
    best_possible_grade: bestPossibleGrade ? bestPossibleGrade.grade : null,
    required_average_percent: round2(Math.max(0, rawRequiredFraction * 100)),
    status,
    message,
    required_assessments: requiredAssessments
  };
}

/**
 * Computes unit-weighted Term GPA on the 1.00 - 5.00 scale across subjects with recorded grades.
 */
export function computeTermGPA(subjectSummaries = []) {
  let weightedSum = 0;
  let totalUnits = 0;
  for (const subj of subjectSummaries) {
    if (subj.running_grade !== null && subj.running_grade !== undefined) {
      const units = Number(subj.units || 3);
      weightedSum += units * Number(subj.running_grade);
      totalUnits += units;
    }
  }
  if (totalUnits === 0) return null;
  return round2(weightedSum / totalUnits);
}
