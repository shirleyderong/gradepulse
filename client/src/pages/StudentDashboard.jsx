import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Plus,
  Save,
  Sliders,
  Target,
  Trash2,
  TrendingUp,
  XCircle,
  Lock
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { percentageToGrade, formatGradeValue } from '../lib/grading.js';
import RiskBadge from '../components/RiskBadge.jsx';
import GradeBadge from '../components/GradeBadge.jsx';
import GradeTrendChart from '../components/GradeTrendChart.jsx';

const DRAFT_STORAGE_KEY = 'gradepulse_score_drafts';

function loadScoreDrafts() {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT_STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

export default function StudentDashboard() {
  const [dashboard, setDashboard] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [selectedTerm, setSelectedTerm] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState(null);
  const [activeTab, setActiveTab] = useState('assessments'); // 'assessments' | 'planner' | 'trend'
  const [scoreDrafts, setScoreDrafts] = useState(loadScoreDrafts);
  const [savingId, setSavingId] = useState(null);
  const [feedback, setFeedback] = useState(null); // { type: 'success'|'error', text }
  const [loading, setLoading] = useState(true);

  // Enroll modal/drawer state
  const [showEnrollPanel, setShowEnrollPanel] = useState(false);

  // Add personal assessment form state
  const [showAddAssess, setShowAddAssess] = useState(false);
  const [newAssess, setNewAssess] = useState({
    component_id: '',
    title: '',
    max_score: '20',
    due_date: '',
    raw_score: ''
  });

  // Target grade planner & What-If simulator state
  const [targetInput, setTargetInput] = useState('1.75');
  const [whatIfScores, setWhatIfScores] = useState({});

  const fetchDashboard = useCallback(async (termOverride = selectedTerm) => {
    try {
      const termQuery = termOverride ? `?term=${encodeURIComponent(termOverride)}` : '';
      const [dashData, catData] = await Promise.all([
        apiRequest(`/student/dashboard${termQuery}`),
        apiRequest('/student/catalog')
      ]);
      setDashboard(dashData);
      setCatalog(catData.subjects || []);
      if (dashData.subjects?.length > 0) {
        setSelectedSubjectId((prev) => {
          const exists = dashData.subjects.some((s) => s.subject_id === prev);
          return exists ? prev : dashData.subjects[0].subject_id;
        });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, [selectedTerm]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  // Persist unsaved score drafts in sessionStorage so scores are never lost
  useEffect(() => {
    try {
      sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(scoreDrafts));
    } catch {
      // ignore storage quota errors
    }
  }, [scoreDrafts]);

  const selectedSubject = useMemo(() => {
    if (!dashboard?.subjects) return null;
    return dashboard.subjects.find((s) => s.subject_id === selectedSubjectId) || dashboard.subjects[0] || null;
  }, [dashboard, selectedSubjectId]);

  useEffect(() => {
    if (!selectedSubject) return;
    const saved = selectedSubject.saved_target_grade ?? selectedSubject.target_plan?.target_grade ?? 1.75;
    setTargetInput(Number(saved).toFixed(2));
    if (selectedSubject.components?.length > 0) {
      setNewAssess((prev) => ({
        ...prev,
        component_id: String(selectedSubject.components[0].component_id)
      }));
    }

    // Initialize What-If simulator sliders with required score (or 80% default)
    const initialWhatIf = {};
    for (const reqItem of selectedSubject.target_plan?.required_assessments || []) {
      const suggested =
        reqItem.needed_raw_score !== null
          ? reqItem.needed_raw_score
          : Math.round(reqItem.max_score * 0.8 * 10) / 10;
      initialWhatIf[reqItem.assessment_id] = suggested;
    }
    setWhatIfScores(initialWhatIf);
  }, [
    selectedSubject?.subject_id,
    selectedSubject?.saved_target_grade,
    selectedSubject?.completed_assessments_count
  ]);

  const replaceSubjectInState = (updatedSubject) => {
    setDashboard((prev) => {
      if (!prev) return prev;
      const nextSubjects = prev.subjects.map((s) =>
        s.enrollment_id === updatedSubject.enrollment_id ? updatedSubject : s
      );
      // Recompute Term GPA & counts locally and refresh silently
      let weighted = 0;
      let units = 0;
      for (const s of nextSubjects) {
        if (s.running_grade !== null) {
          weighted += Number(s.units || 3) * Number(s.running_grade);
          units += Number(s.units || 3);
        }
      }
      return {
        ...prev,
        term_gpa: units > 0 ? Math.round((weighted / units) * 100) / 100 : null,
        at_risk_count: nextSubjects.filter(
          (s) => s.risk.risk_level === 'high' || s.risk.risk_level === 'medium'
        ).length,
        watch_count: nextSubjects.filter((s) => s.risk.risk_level === 'low').length,
        total_missed_submissions: nextSubjects.reduce(
          (sum, s) => sum + s.missed_submissions_count,
          0
        ),
        subjects: nextSubjects
      };
    });
  };

  const handleScoreChange = (assessmentId, val) => {
    setScoreDrafts((prev) => ({ ...prev, [assessmentId]: val }));
  };

  const handleSaveScore = async (assessment, customStatus = 'submitted') => {
    setSavingId(assessment.assessment_id);
    setFeedback(null);
    try {
      const draftVal = scoreDrafts[assessment.assessment_id];
      const rawValue =
        draftVal !== undefined
          ? draftVal
          : assessment.raw_score !== null
            ? String(assessment.raw_score)
            : '';

      let body;
      if (customStatus === 'missing') {
        body = { status: 'missing', raw_score: 0 };
      } else if (customStatus === 'pending' || String(rawValue).trim() === '') {
        body = { status: 'pending', raw_score: null };
      } else {
        body = { status: 'submitted', raw_score: Number(rawValue) };
      }

      const res = await apiRequest(`/student/assessments/${assessment.assessment_id}/score`, {
        method: 'PUT',
        body
      });
      replaceSubjectInState(res.subject);
      setScoreDrafts((prev) => {
        const copy = { ...prev };
        delete copy[assessment.assessment_id];
        return copy;
      });
      setFeedback({ type: 'success', text: `${assessment.title}: ${res.message}` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSavingId(null);
    }
  };

  const handleAddPersonalAssessment = async (e) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await apiRequest('/student/assessments', {
        method: 'POST',
        body: {
          component_id: Number(newAssess.component_id),
          title: newAssess.title,
          max_score: Number(newAssess.max_score),
          due_date: newAssess.due_date || null,
          raw_score: newAssess.raw_score !== '' ? Number(newAssess.raw_score) : null
        }
      });
      replaceSubjectInState(res.subject);
      setNewAssess((prev) => ({ ...prev, title: '', raw_score: '' }));
      setShowAddAssess(false);
      setFeedback({ type: 'success', text: res.message });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleDeletePersonalAssessment = async (assessmentId) => {
    setFeedback(null);
    try {
      const res = await apiRequest(`/student/assessments/${assessmentId}`, {
        method: 'DELETE'
      });
      replaceSubjectInState(res.subject);
      setFeedback({ type: 'success', text: res.message });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleSaveTargetGrade = async (e) => {
    e.preventDefault();
    if (!selectedSubject) return;
    setFeedback(null);
    try {
      const res = await apiRequest(
        `/student/enrollments/${selectedSubject.enrollment_id}/target-grade`,
        {
          method: 'PUT',
          body: { target_grade: Number(targetInput) }
        }
      );
      replaceSubjectInState(res.subject);
      setFeedback({ type: 'success', text: res.message });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleEnrollSubject = async (subjectId) => {
    setFeedback(null);
    try {
      await apiRequest('/student/enroll', {
        method: 'POST',
        body: { subject_id: subjectId }
      });
      await fetchDashboard();
      setSelectedSubjectId(subjectId);
      setShowEnrollPanel(false);
      setFeedback({ type: 'success', text: 'Successfully enrolled in subject.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  // Live What-If final percentage & grade projection
  const whatIfProjection = useMemo(() => {
    if (!selectedSubject) return null;
    const comps = selectedSubject.components || [];
    const totalW = comps.reduce((s, c) => s + Number(c.weight_percent || 0), 0) || 100;

    let projectedTotal = 0;
    let openWeight = 0;
    for (const comp of comps) {
      const normW = (Number(comp.weight_percent) / totalW) * 100;
      const activeItems = comp.assessments.filter((a) => a.status !== 'excused');
      if (activeItems.length === 0) {
        openWeight += normW;
        projectedTotal += normW * 0.85;
        continue;
      }
      let earned = 0;
      let max = 0;
      for (const a of activeItems) {
        max += Number(a.max_score);
        if (a.is_graded) {
          earned += Number(a.raw_score || 0);
        } else {
          const sim = whatIfScores[a.assessment_id];
          earned += sim !== undefined ? Number(sim) : 0;
        }
      }
      if (max > 0) {
        projectedTotal += normW * (earned / max);
      }
    }

    const finalPercent = Math.round(projectedTotal * 100) / 100;
    const tier = percentageToGrade(finalPercent);
    return {
      finalPercent,
      grade: tier ? tier.grade : 5.0,
      label: tier ? tier.label : 'Failing',
      openWeight
    };
  }, [selectedSubject, whatIfScores]);

  if (loading) {
    return (
      <div role="status" className="card p-8 text-center text-lg font-semibold text-stone-700">
        Loading your academic standing and assessments…
      </div>
    );
  }

  const unEnrolledSubjects = catalog.filter((s) => !s.is_enrolled);
  const flaggedSubjects = (dashboard?.subjects || []).filter((s) => s.risk.risk_level !== 'none');
  const termGpaTier =
    dashboard?.term_gpa !== null && dashboard?.term_gpa !== undefined
      ? dashboard.term_gpa <= 1.5
        ? 'Excellent / Very Good'
        : dashboard.term_gpa <= 2.25
          ? 'Good Standing'
          : dashboard.term_gpa <= 3.0
            ? 'Passing Standing'
            : 'At Risk / Needs Recovery'
      : 'No grades yet';

  return (
    <div className="space-y-6">
      {/* Live Feedback Banner */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`flex items-center justify-between gap-3 rounded-lg border-2 p-4 text-base font-semibold ${
            feedback.type === 'error'
              ? 'border-red-400 bg-red-50 text-red-950'
              : 'border-emerald-400 bg-emerald-50 text-emerald-950'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="btn-secondary !px-3 text-sm"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      <section aria-label="Term academic summary" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card border-t-4 border-t-maroon-700 p-5">
          <p className="text-sm font-bold uppercase tracking-wide text-stone-600">
            Running Term GPA (1.0–5.0)
          </p>
          <p className="mt-2 text-3xl font-bold text-stone-950">
            {formatGradeValue(dashboard?.term_gpa)}
          </p>
          <p className="mt-1 text-base font-medium text-stone-700">{termGpaTier}</p>
        </div>

        <div className="card border-t-4 border-t-maroon-700 p-5">
          <p className="text-sm font-bold uppercase tracking-wide text-stone-600">
            Enrolled Subjects
          </p>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <p className="text-3xl font-bold text-stone-950">
              {dashboard?.total_subjects || 0}
            </p>
            <span className="text-base font-semibold text-stone-700">
              {dashboard?.total_units || 0} units
            </span>
          </div>
          {unEnrolledSubjects.length > 0 && (
            <button
              type="button"
              onClick={() => setShowEnrollPanel((v) => !v)}
              className="mt-2 text-sm font-bold text-maroon-800 underline hover:text-maroon-950"
            >
              {showEnrollPanel ? 'Hide Subject Catalog' : `+ Enroll in Subject (${unEnrolledSubjects.length})`}
            </button>
          )}
        </div>

        <div className="card border-t-4 border-t-maroon-700 p-5">
          <p className="text-sm font-bold uppercase tracking-wide text-stone-600">
            Early-Warning Alerts
          </p>
          <p className="mt-2 text-3xl font-bold text-stone-950">
            {dashboard?.at_risk_count || 0}
          </p>
          <p className="mt-1 text-base text-stone-700">
            {dashboard?.at_risk_count > 0
              ? `${dashboard.at_risk_count} at-risk, ${dashboard.watch_count || 0} on watch`
              : `${dashboard?.watch_count || 0} watch notices · All passing`}
          </p>
        </div>

        <div className="card border-t-4 border-t-maroon-700 p-5">
          <p className="text-sm font-bold uppercase tracking-wide text-stone-600">
            Missed / Overdue Items
          </p>
          <p className="mt-2 text-3xl font-bold text-stone-950">
            {dashboard?.total_missed_submissions || 0}
          </p>
          <p className="mt-1 text-base text-stone-700">
            {dashboard?.total_missed_submissions > 0
              ? 'Record overdue scores or consult instructor'
              : 'All past due assessments recorded'}
          </p>
        </div>
      </section>

      {/* Enroll in Subject Drawer */}
      {showEnrollPanel && unEnrolledSubjects.length > 0 && (
        <section aria-labelledby="catalog-heading" className="card border-maroon-200 bg-maroon-50/40 p-5">
          <h2 id="catalog-heading" className="text-lg font-bold text-stone-950">
            Available Term Subjects
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {unEnrolledSubjects.map((s) => (
              <div
                key={s.subject_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white p-4"
              >
                <div>
                  <p className="font-bold text-stone-950">
                    {s.code} — {s.title}
                  </p>
                  <p className="text-sm text-stone-700">
                    {s.term} · {s.units} units · {s.instructor_name || 'TBA'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleEnrollSubject(Number(s.subject_id))}
                  className="btn-primary"
                >
                  Enroll
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Proactive Early-Warning Alerts Banner */}
      {flaggedSubjects.length > 0 && (
        <section
          aria-labelledby="early-warnings-heading"
          className="rounded-lg border-2 border-amber-400 bg-amber-50/80 p-5"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-6 w-6 text-amber-900" aria-hidden="true" />
            <h2 id="early-warnings-heading" className="text-lg font-bold text-stone-950">
              Early-Warning Action Prompts ({flaggedSubjects.length})
            </h2>
          </div>
          <div className="mt-3 space-y-3">
            {flaggedSubjects.map((subj) => (
              <div
                key={subj.enrollment_id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-amber-300 bg-white p-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-base font-bold text-stone-950">
                      {subj.subject_code}: {subj.subject_title}
                    </span>
                    <RiskBadge level={subj.risk.risk_level} label={subj.risk.badge_label} />
                  </div>
                  <p className="text-base text-stone-800">{subj.risk.reason_text}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSubjectId(subj.subject_id);
                    setActiveTab('planner');
                  }}
                  className="btn-primary"
                >
                  <Target className="h-4 w-4" aria-hidden="true" />
                  <span>Open Target Planner</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Subject Cards Grid */}
      <section aria-labelledby="subjects-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="subjects-heading" className="text-xl font-bold text-maroon-900 font-serif">
              Your Enrolled Subjects
            </h2>
            <p className="text-sm font-medium text-stone-700">
              Select a subject card to record scores, plan your target grade, or inspect grade trends.
            </p>
          </div>
          {(dashboard?.available_terms?.length || 0) > 1 && (
            <div className="flex items-center gap-2">
              <label htmlFor="student-term-filter" className="text-sm font-bold text-stone-800">
                Term:
              </label>
              <select
                id="student-term-filter"
                value={selectedTerm}
                onChange={(e) => setSelectedTerm(e.target.value)}
                className="input-field !w-auto font-semibold"
              >
                <option value="">All Terms</option>
                {dashboard.available_terms.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {(!dashboard?.subjects || dashboard.subjects.length === 0) ? (
          <div className="card mt-3 p-8 text-center">
            <BookOpen className="mx-auto h-10 w-10 text-maroon-700" aria-hidden="true" />
            <h3 className="mt-3 text-lg font-bold text-stone-950">No subjects enrolled yet</h3>
            <p className="mt-1 text-base text-stone-700">
              Enroll in one of the available term subjects to begin tracking your assessments.
            </p>
            {unEnrolledSubjects.length > 0 && (
              <button
                type="button"
                onClick={() => setShowEnrollPanel(true)}
                className="btn-primary mt-4"
              >
                Browse Subject Catalog
              </button>
            )}
          </div>
        ) : (
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            {dashboard.subjects.map((subj) => {
              const isSelected = selectedSubject?.subject_id === subj.subject_id;
              return (
                <button
                  key={subj.enrollment_id}
                  type="button"
                  onClick={() => setSelectedSubjectId(subj.subject_id)}
                  aria-pressed={isSelected}
                  className={`flex flex-col justify-between rounded-lg border-2 p-5 text-left transition ${
                    isSelected
                      ? 'border-maroon-700 bg-white ring-1 ring-maroon-700'
                      : 'border-stone-200 bg-white hover:border-maroon-400'
                  }`}
                >
                  <div className="w-full">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <span className="inline-block rounded-md bg-stone-100 px-2.5 py-0.5 text-sm font-bold text-stone-900">
                          {subj.subject_code}
                        </span>
                        <h3 className="mt-1 text-lg font-bold text-stone-950">
                          {subj.subject_title}
                        </h3>
                        <p className="text-sm text-stone-700">
                          {subj.instructor_name} · {subj.units} units
                        </p>
                      </div>
                      <RiskBadge level={subj.risk.risk_level} label={subj.risk.badge_label} />
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-3">
                      <div>
                        <span className="block text-xs font-bold uppercase tracking-wider text-stone-600">
                          Running Standing
                        </span>
                        <div className="mt-1">
                          <GradeBadge
                            grade={subj.running_grade}
                            percent={subj.running_percent}
                            label={subj.running_label}
                          />
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="block text-xs font-bold uppercase tracking-wider text-stone-600">
                          Target Goal
                        </span>
                        <span className="mt-1 inline-block text-base font-bold text-maroon-900">
                          {subj.saved_target_grade
                            ? `Grade ${subj.saved_target_grade.toFixed(2)}`
                            : 'Not set'}
                        </span>
                        <span className="block text-xs text-stone-600">
                          {subj.completed_assessments_count} recorded · {subj.remaining_assessments_count} remaining
                        </span>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Selected Subject Workspace */}
      {selectedSubject && (
        <section
          aria-labelledby="workspace-heading"
          className="rounded-lg border border-stone-200 bg-white p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 pb-5">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="rounded-lg bg-maroon-700 px-3 py-1 text-sm font-bold text-white">
                  {selectedSubject.subject_code}
                </span>
                <h2 id="workspace-heading" className="text-2xl font-bold text-maroon-900 font-serif">
                  {selectedSubject.subject_title}
                </h2>
              </div>
              <p className="mt-1 text-base text-stone-700">
                {selectedSubject.term} · Instructor: <strong>{selectedSubject.instructor_name}</strong> · Active Graded Weight:{' '}
                <strong>{selectedSubject.active_weight_percent}%</strong> of 100%
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <GradeBadge
                size="lg"
                grade={selectedSubject.running_grade}
                percent={selectedSubject.running_percent}
                label={selectedSubject.running_label}
              />
            </div>
          </div>

          {/* Workspace Navigation Tabs */}
          <div
            role="tablist"
            aria-label="Subject tracking views"
            className="mt-5 flex flex-wrap gap-2 border-b border-stone-200 pb-4"
          >
            <button
              id="tab-assessments"
              type="button"
              role="tab"
              aria-selected={activeTab === 'assessments'}
              aria-controls="panel-assessments"
              onClick={() => setActiveTab('assessments')}
              className={activeTab === 'assessments' ? 'btn-primary' : 'btn-secondary'}
            >
              <ClipboardList className="h-4 w-4" aria-hidden="true" />
              <span>Assessments &amp; Scores</span>
            </button>
            <button
              id="tab-planner"
              type="button"
              role="tab"
              aria-selected={activeTab === 'planner'}
              aria-controls="panel-planner"
              onClick={() => setActiveTab('planner')}
              className={activeTab === 'planner' ? 'btn-primary' : 'btn-secondary'}
            >
              <Target className="h-4 w-4" aria-hidden="true" />
              <span>Target Grade Planner</span>
            </button>
            <button
              id="tab-trend"
              type="button"
              role="tab"
              aria-selected={activeTab === 'trend'}
              aria-controls="panel-trend"
              onClick={() => setActiveTab('trend')}
              className={activeTab === 'trend' ? 'btn-primary' : 'btn-secondary'}
            >
              <TrendingUp className="h-4 w-4" aria-hidden="true" />
              <span>Grade Trend Chart</span>
            </button>
          </div>

          {/* TAB 1: Assessments & Score Tracker */}
          {activeTab === 'assessments' && (
            <div
              id="panel-assessments"
              role="tabpanel"
              aria-labelledby="tab-assessments"
              className="mt-6 space-y-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-base text-stone-700">
                  Enter or update your quiz, laboratory, project, and exam scores below. Standing recalculates automatically.
                </p>
                <button
                  type="button"
                  onClick={() => setShowAddAssess((v) => !v)}
                  className="btn-secondary"
                >
                  <Plus className="h-4 w-4 text-maroon-700" aria-hidden="true" />
                  <span>{showAddAssess ? 'Cancel' : 'Add Personal Assessment'}</span>
                </button>
              </div>

              {showAddAssess && (
                <form
                  onSubmit={handleAddPersonalAssessment}
                  className="rounded-lg border-2 border-maroon-200 bg-maroon-50/50 p-5"
                >
                  <h3 className="text-lg font-bold text-stone-950">
                    Add Personal Self-Tracked Assessment
                  </h3>
                  <p className="mt-1 text-sm text-stone-700">
                    Log an additional quiz, lab, project, or exam item under one of this subject&apos;s weighted components.
                  </p>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                    <div>
                      <label htmlFor="new-comp" className="block text-sm font-bold text-stone-900">
                        Component
                      </label>
                      <select
                        id="new-comp"
                        value={newAssess.component_id}
                        onChange={(e) =>
                          setNewAssess((p) => ({ ...p, component_id: e.target.value }))
                        }
                        className="input-field mt-1"
                        required
                      >
                        {selectedSubject.components.map((c) => (
                          <option key={c.component_id} value={c.component_id}>
                            {c.name} ({c.weight_percent}%)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2 lg:col-span-1">
                      <label htmlFor="new-title" className="block text-sm font-bold text-stone-900">
                        Assessment Title
                      </label>
                      <input
                        id="new-title"
                        type="text"
                        required
                        placeholder="e.g., Surprise Quiz 4"
                        value={newAssess.title}
                        onChange={(e) => setNewAssess((p) => ({ ...p, title: e.target.value }))}
                        className="input-field mt-1"
                      />
                    </div>
                    <div>
                      <label htmlFor="new-max" className="block text-sm font-bold text-stone-900">
                        Max Score
                      </label>
                      <input
                        id="new-max"
                        type="number"
                        min="1"
                        step="0.5"
                        required
                        value={newAssess.max_score}
                        onChange={(e) => setNewAssess((p) => ({ ...p, max_score: e.target.value }))}
                        className="input-field mt-1"
                      />
                    </div>
                    <div>
                      <label htmlFor="new-raw" className="block text-sm font-bold text-stone-900">
                        Your Score (optional)
                      </label>
                      <input
                        id="new-raw"
                        type="number"
                        min="0"
                        step="0.5"
                        placeholder="Leave blank if upcoming"
                        value={newAssess.raw_score}
                        onChange={(e) => setNewAssess((p) => ({ ...p, raw_score: e.target.value }))}
                        className="input-field mt-1"
                      />
                    </div>
                    <div>
                      <label htmlFor="new-due" className="block text-sm font-bold text-stone-900">
                        Due Date
                      </label>
                      <input
                        id="new-due"
                        type="date"
                        value={newAssess.due_date}
                        onChange={(e) => setNewAssess((p) => ({ ...p, due_date: e.target.value }))}
                        className="input-field mt-1"
                      />
                    </div>
                  </div>
                  <div className="mt-4 flex justify-end gap-2">
                    <button type="submit" className="btn-primary">
                      Save Assessment
                    </button>
                  </div>
                </form>
              )}

              {selectedSubject.components.map((comp) => (
                <div
                  key={comp.component_id}
                  className="overflow-hidden rounded-lg border border-stone-200 bg-white"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 bg-stone-50 px-4 py-3.5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-bold text-stone-950">{comp.name}</h3>
                        <span className="rounded-md bg-gold-100 px-2.5 py-0.5 text-sm font-bold text-maroon-900">
                          Weight: {comp.weight_percent}%
                        </span>
                      </div>
                      <p className="text-sm text-stone-700">
                        Earned {comp.earned_points} / {comp.graded_max_points} graded pts (
                        {comp.graded_count} recorded, {comp.remaining_count} remaining)
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-sm font-bold text-stone-600">Component Average: </span>
                      <span className="text-lg font-bold text-stone-950">
                        {comp.running_percent !== null ? `${comp.running_percent.toFixed(1)}%` : '—'}
                      </span>
                    </div>
                  </div>

                  {comp.assessments.length === 0 ? (
                    <p className="p-4 text-base text-stone-600">
                      No assessments listed in this component yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-stone-200">
                      {comp.assessments.map((a) => {
                        const inputValue =
                          scoreDrafts[a.assessment_id] !== undefined
                            ? scoreDrafts[a.assessment_id]
                            : a.status === 'submitted' && a.raw_score !== null
                              ? String(a.raw_score)
                              : '';

                        const isBusy = savingId === a.assessment_id;

                        return (
                          <div
                            key={a.assessment_id}
                            className="flex flex-wrap items-center justify-between gap-4 p-4 hover:bg-stone-50/70"
                          >
                            <div className="min-w-[220px] flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-base font-bold text-stone-950">
                                  {a.title}
                                </span>
                                {a.student_owner_id && (
                                  <span className="rounded bg-stone-200 px-2 py-0.5 text-xs font-bold text-stone-800">
                                    Personal Item
                                  </span>
                                )}
                                {a.score_locked && (
                                  <span className="inline-flex items-center gap-1 rounded bg-stone-200 px-2 py-0.5 text-xs font-bold text-stone-800">
                                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                                    Recorded by Instructor
                                  </span>
                                )}
                                {a.status === 'missing' && (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-red-400 bg-red-50 px-2.5 py-0.5 text-xs font-bold text-red-950">
                                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                    Missed Submission (0/{a.max_score})
                                  </span>
                                )}
                                {a.is_overdue_unrecorded && (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-950">
                                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                    Overdue — Record Score
                                  </span>
                                )}
                                {a.status === 'submitted' && (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-950">
                                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    {a.percent_score}%
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 text-sm text-stone-700">
                                Max Score: <strong>{a.max_score}</strong>
                                {a.due_date ? ` · Due: ${a.due_date}` : ''}
                              </p>
                            </div>

                            {a.score_locked ? (
                              <p className="text-sm font-semibold text-stone-700">
                                Official score: <strong>{a.status === 'missing' ? 0 : a.raw_score}</strong> / {a.max_score}
                                <span className="block text-xs font-normal text-stone-600">
                                  Ask your instructor if this looks wrong.
                                </span>
                              </p>
                            ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              <div className="flex items-center gap-1.5">
                                <label htmlFor={`score-${a.assessment_id}`} className="sr-only">
                                  Score for {a.title} out of {a.max_score}
                                </label>
                                <input
                                  id={`score-${a.assessment_id}`}
                                  type="number"
                                  min="0"
                                  max={a.max_score}
                                  step="0.5"
                                  value={inputValue}
                                  onChange={(e) =>
                                    handleScoreChange(a.assessment_id, e.target.value)
                                  }
                                  placeholder="Score"
                                  className="input-field !w-24 text-right font-bold"
                                />
                                <span className="text-base font-semibold text-stone-700">
                                  / {a.max_score}
                                </span>
                              </div>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleSaveScore(a, 'submitted')}
                                className="btn-primary !px-3.5"
                              >
                                <Save className="h-4 w-4" aria-hidden="true" />
                                <span>Save</span>
                              </button>

                              {a.status !== 'missing' ? (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleSaveScore(a, 'missing')}
                                  className="btn-danger !px-3 text-sm"
                                  title="Mark this assessment as a missed submission (0 points)"
                                >
                                  Mark Missed
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleSaveScore(a, 'pending')}
                                  className="btn-secondary !px-3 text-sm"
                                >
                                  Reset
                                </button>
                              )}

                              {a.student_owner_id && (
                                <button
                                  type="button"
                                  onClick={() => handleDeletePersonalAssessment(a.assessment_id)}
                                  className="btn-secondary !px-2.5 text-red-800 hover:bg-red-50"
                                  aria-label={`Delete personal assessment ${a.title}`}
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* TAB 2: Target Grade Planner & What-If Simulator */}
          {activeTab === 'planner' && (
            <div
              id="panel-planner"
              role="tabpanel"
              aria-labelledby="tab-planner"
              className="mt-6 space-y-6"
            >
              <div className="grid gap-6 lg:grid-cols-12">
                {/* Target Grade Form */}
                <form
                  onSubmit={handleSaveTargetGrade}
                  className="rounded-lg border border-stone-200 bg-stone-50 p-5 lg:col-span-5"
                >
                  <h3 className="text-lg font-bold text-stone-950">
                    Set Your Target Subject Grade
                  </h3>
                  <p className="mt-1 text-base text-stone-700">
                    Choose your goal on the university 1.00–3.00 passing scale to calculate the exact scores you need in remaining assessments.
                  </p>

                  <div className="mt-4">
                    <label
                      htmlFor="target-grade-select"
                      className="block text-base font-bold text-stone-900"
                    >
                      Target Numerical Grade
                    </label>
                    <select
                      id="target-grade-select"
                      value={targetInput}
                      onChange={(e) => setTargetInput(e.target.value)}
                      className="input-field mt-1.5 font-bold"
                    >
                      {(dashboard?.target_grade_options || []).map((opt) => (
                        <option key={opt.grade} value={opt.grade.toFixed(2)}>
                          {opt.grade.toFixed(2)} — {opt.label} (Requires ≥ {opt.minPercent}%)
                        </option>
                      ))}
                    </select>
                  </div>

                  <button type="submit" className="btn-primary mt-4 w-full">
                    <Target className="h-4 w-4" aria-hidden="true" />
                    <span>Calculate &amp; Save Target Grade</span>
                  </button>

                  <dl className="mt-5 space-y-2 border-t border-stone-200 pt-4 text-base">
                    <div className="flex justify-between">
                      <dt className="text-stone-700">Locked Final Contribution:</dt>
                      <dd className="font-bold text-stone-950">
                        {selectedSubject.target_plan.locked_percent}%
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-stone-700">Remaining Open Weight:</dt>
                      <dd className="font-bold text-stone-950">
                        {selectedSubject.target_plan.remaining_weight_percent}%
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-stone-700">Best Achievable Standing:</dt>
                      <dd className="font-bold text-maroon-900">
                        {selectedSubject.target_plan.best_possible_grade?.toFixed(2)} (
                        {selectedSubject.target_plan.max_possible_percent}%)
                      </dd>
                    </div>
                  </dl>
                </form>

                {/* Required Scores Output */}
                <div className="space-y-4 lg:col-span-7">
                  <div
                    className={`rounded-lg border-2 p-5 ${
                      selectedSubject.target_plan.status === 'unreachable'
                        ? 'border-red-400 bg-red-50 text-red-950'
                        : selectedSubject.target_plan.status === 'secured'
                          ? 'border-emerald-400 bg-emerald-50 text-emerald-950'
                          : 'border-maroon-300 bg-maroon-50/70 text-stone-950'
                    }`}
                  >
                    <p className="text-sm font-bold uppercase tracking-wider">
                      Target Grade {selectedSubject.target_plan.target_grade.toFixed(2)} Feasibility
                    </p>
                    <p className="mt-1 text-2xl font-bold">
                      {selectedSubject.target_plan.status === 'secured'
                        ? 'Target Already Secured!'
                        : selectedSubject.target_plan.status === 'unreachable'
                          ? `Out of Reach (${selectedSubject.target_plan.required_average_percent}% needed)`
                          : `Need ${selectedSubject.target_plan.required_average_percent}% Average on Remaining Items`}
                    </p>
                    <p className="mt-2 text-base">{selectedSubject.target_plan.message}</p>
                  </div>

                  <div className="rounded-lg border border-stone-200 bg-white p-5">
                    <h4 className="text-lg font-bold text-stone-950">
                      Scores Needed in Remaining Assessments
                    </h4>
                    {selectedSubject.target_plan.required_assessments.length === 0 ? (
                      <p className="mt-2 text-base text-stone-700">
                        There are no remaining ungraded assessments in this subject.
                      </p>
                    ) : (
                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full border-collapse text-left text-base">
                          <thead>
                            <tr className="border-b-2 border-stone-200 bg-stone-50">
                              <th scope="col" className="px-3 py-2.5 font-bold">
                                Assessment
                              </th>
                              <th scope="col" className="px-3 py-2.5 font-bold">
                                Component
                              </th>
                              <th scope="col" className="px-3 py-2.5 font-bold">
                                Minimum Needed Score
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stone-200">
                            {selectedSubject.target_plan.required_assessments.map((req) => (
                              <tr key={req.assessment_id}>
                                <td className="px-3 py-2.5 font-semibold text-stone-950">
                                  {req.title}
                                  {req.due_date && (
                                    <span className="block text-xs font-normal text-stone-600">
                                      Due {req.due_date}
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-stone-700">
                                  {req.component_name}
                                </td>
                                <td className="px-3 py-2.5 font-bold text-maroon-900">
                                  {req.needed_raw_score !== null
                                    ? `${req.needed_raw_score} / ${req.max_score} (${req.needed_percent}%)`
                                    : `Exceeds max (${req.max_score})`}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Interactive What-If Score Simulator */}
              {selectedSubject.target_plan.required_assessments.length > 0 && whatIfProjection && (
                <div className="rounded-lg border border-stone-200 bg-stone-50 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4">
                    <div className="flex items-center gap-2.5">
                      <Sliders className="h-5 w-5 text-maroon-700" aria-hidden="true" />
                      <div>
                        <h4 className="text-lg font-bold text-stone-950">
                          Interactive &ldquo;What-If&rdquo; Score Simulator
                        </h4>
                        <p className="text-sm text-stone-700">
                          Adjust hypothetical scores on remaining assessments to see your projected final grade.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-stone-700">Projected Final:</span>
                      <GradeBadge
                        size="lg"
                        grade={whatIfProjection.grade}
                        percent={whatIfProjection.finalPercent}
                        label={whatIfProjection.label}
                      />
                    </div>
                  </div>

                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    {selectedSubject.target_plan.required_assessments.map((item) => {
                      const val =
                        whatIfScores[item.assessment_id] !== undefined
                          ? whatIfScores[item.assessment_id]
                          : 0;
                      return (
                        <div
                          key={item.assessment_id}
                          className="rounded-lg border border-stone-200 bg-white p-4"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor={`whatif-${item.assessment_id}`}
                              className="font-bold text-stone-900"
                            >
                              {item.title}
                            </label>
                            <span className="font-bold text-maroon-900">
                              {val} / {item.max_score}
                            </span>
                          </div>
                          <input
                            id={`whatif-${item.assessment_id}`}
                            type="range"
                            min="0"
                            max={item.max_score}
                            step="0.5"
                            value={val}
                            onChange={(e) =>
                              setWhatIfScores((prev) => ({
                                ...prev,
                                [item.assessment_id]: Number(e.target.value)
                              }))
                            }
                            className="mt-3 h-3 w-full cursor-pointer accent-maroon-700"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Grade Trend Chart */}
          {activeTab === 'trend' && (
            <div
              id="panel-trend"
              role="tabpanel"
              aria-labelledby="tab-trend"
              className="mt-6 space-y-5"
            >
              <div>
                <h3 className="text-lg font-bold text-stone-950">
                  Chronological Running Standing Trend
                </h3>
                <p className="text-base text-stone-700">
                  Tracks how each recorded assessment shifted your cumulative weighted standing relative to the 60% (3.00) passing mark.
                </p>
              </div>
              <GradeTrendChart
                trend={selectedSubject.trend}
                summary={selectedSubject.trend_summary}
                title={`Running grade trend chart for ${selectedSubject.subject_code}`}
              />
            </div>
          )}
        </section>
      )}
    </div>
  );
}
