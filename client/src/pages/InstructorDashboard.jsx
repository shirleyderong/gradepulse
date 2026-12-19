import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Eye,
  Layers,
  Plus,
  Save,
  Trash2,
  TrendingUp,
  Users,
  ArrowDown
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { jumpTo, handleTabKeyDown, formatDate } from '../lib/navigation.js';
import Toast from '../components/Toast.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import RiskBadge from '../components/RiskBadge.jsx';
import GradeBadge from '../components/GradeBadge.jsx';
import GradeTrendChart from '../components/GradeTrendChart.jsx';
import ClassDistributionChart from '../components/ClassDistributionChart.jsx';

const TAB_KEYS = ['roster', 'criteria'];

const STATUS_TEXT = {
  submitted: 'Has a score',
  missing: 'Missed (0 points)',
  overdue: 'Past due, no score',
  pending: 'No score yet',
  excused: 'Excused'
};

export default function InstructorDashboard() {
  const { user } = useAuth();
  const [viewMode, setViewMode] = useState('assigned'); // 'assigned' | 'adviser'
  const [data, setData] = useState(null);
  const [selectedSubjectId, setSelectedSubjectId] = useState(null);
  const [selectedEnrollmentId, setSelectedEnrollmentId] = useState(null);
  const [riskFilter, setRiskFilter] = useState('all'); // 'all' | 'high' | 'medium' | 'low'
  const [activeTab, setActiveTab] = useState('roster'); // 'roster' | 'criteria'
  const [gradebookDrafts, setGradebookDrafts] = useState({});
  const [feedback, setFeedback] = useState(null);
  const [loading, setLoading] = useState(true);

  // Forms for adding component & official class assessment
  const [compForm, setCompForm] = useState({
    name: '',
    category: 'quiz',
    weight_percent: '20'
  });
  const [compWeightDrafts, setCompWeightDrafts] = useState({});
  const [assessForm, setAssessForm] = useState({
    component_id: '',
    title: '',
    max_score: '50',
    due_date: ''
  });

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const queryStr = viewMode === 'adviser' ? '?mode=adviser' : '';
      const res = await apiRequest(`/instructor/dashboard${queryStr}`);
      setData(res);
      if (res.subjects?.length > 0) {
        setSelectedSubjectId((prev) =>
          res.subjects.some((s) => s.subject_id === prev) ? prev : res.subjects[0].subject_id
        );
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, [viewMode]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const selectedSubject = useMemo(() => {
    if (!data?.subjects) return null;
    return data.subjects.find((s) => s.subject_id === selectedSubjectId) || data.subjects[0] || null;
  }, [data, selectedSubjectId]);

  useEffect(() => {
    if (!selectedSubject) return;
    if (selectedSubject.grading_components?.length > 0) {
      setAssessForm((prev) => ({
        ...prev,
        component_id: String(selectedSubject.grading_components[0].component_id)
      }));
    }
    if (selectedSubject.students?.length > 0) {
      setSelectedEnrollmentId((prev) =>
        selectedSubject.students.some((st) => st.enrollment_id === prev)
          ? prev
          : selectedSubject.students[0].enrollment_id
      );
    } else {
      setSelectedEnrollmentId(null);
    }
  }, [selectedSubject?.subject_id]);

  const inspectedStudent = useMemo(() => {
    if (!data?.subjects || !selectedEnrollmentId) return null;
    for (const subj of data.subjects) {
      const found = subj.students.find((st) => st.enrollment_id === selectedEnrollmentId);
      if (found) return found;
    }
    return null;
  }, [data, selectedEnrollmentId]);

  const canManageSelectedSubject =
    selectedSubject &&
    (user?.role === 'admin' || Number(selectedSubject.instructor_id) === Number(user?.user_id));

  const filteredRiskList = useMemo(() => {
    const list = data?.at_risk_list || [];
    if (riskFilter === 'all') return list;
    return list.filter((item) => item.risk.risk_level === riskFilter);
  }, [data, riskFilter]);

  // Opens a student's progress and scores, and takes the user straight there
  const handleInspectStudent = (enrollment) => {
    setSelectedSubjectId(enrollment.subject_id);
    setSelectedEnrollmentId(enrollment.enrollment_id);
    setActiveTab('roster');
    jumpTo('student-detail', { focusId: 'student-detail-heading' });
  };

  const openClass = (subjectId) => {
    setSelectedSubjectId(subjectId);
    jumpTo('class-workspace', { focusId: 'class-heading' });
  };

  const openTab = (tab) => {
    setActiveTab(tab);
    jumpTo('class-tabs', { focusId: `inst-tab-${tab}`, highlight: false });
  };

  const showRiskGroup = (level) => {
    setRiskFilter(level);
    jumpTo('at-risk-section', { focusId: 'at-risk-heading' });
  };

  const handleSaveStudentScore = async (studentId, assessment, customStatus = 'submitted') => {
    setFeedback(null);
    const key = `${studentId}_${assessment.assessment_id}`;
    const draft = gradebookDrafts[key];
    const rawVal =
      draft !== undefined ? draft : assessment.raw_score !== null ? String(assessment.raw_score) : '';

    try {
      let body;
      if (customStatus === 'missing') {
        body = { status: 'missing', raw_score: 0 };
      } else if (String(rawVal).trim() === '') {
        body = { status: 'pending', raw_score: null };
      } else {
        body = { status: 'submitted', raw_score: Number(rawVal) };
      }

      await apiRequest(
        `/instructor/assessments/${assessment.assessment_id}/scores/${studentId}`,
        { method: 'PUT', body }
      );
      await loadDashboard();
      setFeedback({ type: 'success', text: `Score saved for ${assessment.title}.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleAddComponent = async (e) => {
    e.preventDefault();
    if (!selectedSubject) return;
    setFeedback(null);
    try {
      await apiRequest(`/instructor/subjects/${selectedSubject.subject_id}/components`, {
        method: 'POST',
        body: {
          name: compForm.name,
          category: compForm.category,
          weight_percent: Number(compForm.weight_percent)
        }
      });
      setCompForm({ name: '', category: 'quiz', weight_percent: '20' });
      await loadDashboard();
      setFeedback({ type: 'success', text: 'Part of the grade added.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleUpdateComponentWeight = async (comp) => {
    const rawW = compWeightDrafts[comp.component_id];
    const nextWeight = rawW !== undefined ? Number(rawW) : Number(comp.weight_percent);
    setFeedback(null);
    try {
      await apiRequest(`/instructor/components/${comp.component_id}`, {
        method: 'PUT',
        body: {
          name: comp.name,
          category: comp.category,
          weight_percent: nextWeight
        }
      });
      await loadDashboard();
      setFeedback({ type: 'success', text: `${comp.name} is now ${nextWeight}% of the grade.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleDeleteComponent = async (comp) => {
    if (
      !window.confirm(
        `Delete "${comp.name}"? Every quiz, lab or exam under it, and all student scores for them, will be deleted too.`
      )
    ) {
      return;
    }
    setFeedback(null);
    try {
      await apiRequest(`/instructor/components/${comp.component_id}`, { method: 'DELETE' });
      await loadDashboard();
      setFeedback({ type: 'success', text: `${comp.name} deleted.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleAddClassAssessment = async (e) => {
    e.preventDefault();
    if (!selectedSubject) return;
    setFeedback(null);
    try {
      await apiRequest(`/instructor/subjects/${selectedSubject.subject_id}/assessments`, {
        method: 'POST',
        body: {
          component_id: Number(assessForm.component_id),
          title: assessForm.title,
          max_score: Number(assessForm.max_score),
          due_date: assessForm.due_date || null
        }
      });
      setAssessForm((prev) => ({ ...prev, title: '' }));
      await loadDashboard();
      setFeedback({ type: 'success', text: 'Posted to the class. Students can see it now.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleDeleteAssessment = async (assessment) => {
    if (
      !window.confirm(
        `Delete "${assessment.title}" and every student's score for it?`
      )
    ) {
      return;
    }
    setFeedback(null);
    try {
      await apiRequest(`/instructor/assessments/${assessment.assessment_id}`, { method: 'DELETE' });
      await loadDashboard();
      setFeedback({ type: 'success', text: `${assessment.title} deleted.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  if (loading && !data) {
    return (
      <div role="status" className="card p-8 text-center text-lg font-semibold text-stone-700">
        Loading your classes…
      </div>
    );
  }

  const totalConfiguredWeight = (selectedSubject?.grading_components || []).reduce(
    (sum, c) => sum + Number(c.weight_percent || 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* Header & Instructor/Adviser View Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-maroon-900 font-serif">
            Your classes
          </h1>
          <p className="text-base text-stone-700">
            See how your classes are doing, find students who may need help, and enter scores.
          </p>
        </div>

        <div
          role="group"
          aria-label="Which subjects to show"
          className="flex flex-wrap gap-2"
        >
          <button
            type="button"
            onClick={() => setViewMode('assigned')}
            aria-pressed={viewMode === 'assigned'}
            className={viewMode === 'assigned' ? 'btn-primary' : 'btn-secondary'}
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            <span>My classes</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('adviser')}
            aria-pressed={viewMode === 'adviser'}
            className={viewMode === 'adviser' ? 'btn-primary' : 'btn-secondary'}
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>All subjects (adviser view)</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Cards (each risk card opens that group in the list below) */}
      <section aria-label="Summary" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card border-t-4 border-t-maroon-700 p-5">
          <p className="text-sm font-bold uppercase tracking-wide text-stone-600">
            Subjects shown
          </p>
          <p className="mt-2 text-3xl font-bold text-stone-950">
            {data?.total_subjects || 0}
          </p>
          <p className="mt-1 text-base text-stone-700">
            {data?.total_unique_students || 0} students in total
          </p>
        </div>

        {[
          {
            level: 'high',
            title: 'High risk',
            count: data?.high_risk_alerts_count || 0,
            help: 'Failing (below 60%) or 3 or more missed items',
            border: 'border-t-red-700',
            color: 'text-red-900'
          },
          {
            level: 'medium',
            title: 'At risk',
            count: data?.medium_risk_alerts_count || 0,
            help: 'Grade 2.75 to 3.00, or 2 missed items',
            border: 'border-t-gold-400',
            color: 'text-amber-900'
          },
          {
            level: 'low',
            title: 'Needs attention',
            count: data?.watch_alerts_count || 0,
            help: "1 missed item, or below the student's goal",
            border: 'border-t-maroon-700',
            color: 'text-stone-950'
          }
        ].map((card) => (
          <div key={card.level} className={`card border-t-4 ${card.border} p-5`}>
            <p className={`text-sm font-bold uppercase tracking-wide ${card.color}`}>{card.title}</p>
            <p className={`mt-2 text-3xl font-bold ${card.color}`}>{card.count}</p>
            <p className="mt-1 text-base text-stone-700">{card.help}</p>
            {card.count > 0 && (
              <button
                type="button"
                onClick={() => showRiskGroup(card.level)}
                className="mt-1 inline-flex min-h-[44px] items-center gap-1 text-sm font-bold text-maroon-800 underline hover:text-maroon-950"
                aria-label={`Show ${card.title.toLowerCase()} students`}
              >
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
                Show them
              </button>
            )}
          </div>
        ))}
      </section>

      {/* Early-Warning At-Risk Students Table */}
      <section id="at-risk-section" aria-labelledby="at-risk-heading" className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-6 w-6 text-amber-800" aria-hidden="true" />
            <div>
              <h2 id="at-risk-heading" className="text-xl font-bold text-maroon-900 font-serif">
                Students who may need help ({filteredRiskList.length})
              </h2>
              <p className="text-sm text-stone-700">
                Most serious first. These are early reminders to reach out, not final grades.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="risk-filter" className="text-sm font-bold text-stone-800">
              Show:
            </label>
            <select
              id="risk-filter"
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value)}
              className="input-field !w-auto font-semibold"
            >
              <option value="all">Everyone on this list ({data?.at_risk_list?.length || 0})</option>
              <option value="high">High risk only ({data?.high_risk_alerts_count || 0})</option>
              <option value="medium">At risk only ({data?.medium_risk_alerts_count || 0})</option>
              <option value="low">Needs attention only ({data?.watch_alerts_count || 0})</option>
            </select>
          </div>
        </div>

        {filteredRiskList.length === 0 ? (
          <p className="mt-4 text-base text-stone-700">
            No students in this group. Choose &ldquo;Everyone on this list&rdquo; to see all.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-base">
              <thead>
                <tr className="border-b-2 border-stone-200 bg-stone-50">
                  <th scope="col" className="px-3 py-3 font-bold">
                    Student
                  </th>
                  <th scope="col" className="px-3 py-3 font-bold">
                    Subject
                  </th>
                  <th scope="col" className="px-3 py-3 font-bold">
                    Current grade
                  </th>
                  <th scope="col" className="px-3 py-3 font-bold">
                    Status
                  </th>
                  <th scope="col" className="px-3 py-3 font-bold">
                    Why
                  </th>
                  <th scope="col" className="px-3 py-3 font-bold">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {filteredRiskList.map((entry) => (
                  <tr key={entry.enrollment_id} className="hover:bg-stone-50">
                    <td className="px-3 py-3">
                      <span className="font-bold text-stone-950">{entry.student_name}</span>
                      <span className="block text-sm text-stone-600">
                        {entry.student_id_number || entry.student_email}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-bold text-stone-900">
                      {entry.subject_code}
                      <span className="block text-xs font-normal text-stone-600">
                        {entry.subject_title}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <GradeBadge
                        grade={entry.running_grade}
                        percent={entry.running_percent}
                      />
                    </td>
                    <td className="px-3 py-3">
                      <RiskBadge
                        level={entry.risk.risk_level}
                        label={entry.risk.badge_label}
                      />
                    </td>
                    <td className="max-w-md px-3 py-3 text-sm text-stone-800">
                      {entry.risk.reason_text}
                    </td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => handleInspectStudent(entry)}
                        className="btn-secondary !px-3 text-sm"
                        aria-label={`View ${entry.student_name} in ${entry.subject_code}`}
                      >
                        <Eye className="h-4 w-4 text-maroon-700" aria-hidden="true" />
                        <span>View student</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Class Performance Summaries Selector */}
      <section aria-labelledby="classes-heading" className="space-y-4">
        <div>
          <h2 id="classes-heading" className="text-xl font-bold text-maroon-900 font-serif">
            Class overview
          </h2>
          <p className="text-sm text-stone-700">
            Choose a class to see its students, enter scores or change how it is graded.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {(data?.subjects || []).map((subj) => {
            const isSelected = selectedSubject?.subject_id === subj.subject_id;
            return (
              <button
                key={subj.subject_id}
                type="button"
                onClick={() => openClass(subj.subject_id)}
                aria-pressed={isSelected}
                aria-label={`Open ${subj.code} ${subj.title}`}
                className={`rounded-lg border-2 p-5 text-left transition ${
                  isSelected
                    ? 'border-maroon-700 bg-white ring-1 ring-maroon-700'
                    : 'border-stone-200 bg-white hover:border-maroon-400'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="rounded bg-gold-100 px-2.5 py-0.5 text-sm font-bold text-maroon-900">
                      {subj.code}
                    </span>
                    <h3 className="mt-1 text-lg font-bold text-stone-950">{subj.title}</h3>
                    <p className="text-sm text-stone-700">
                      {subj.term} · Instructor: {subj.instructor_name}
                    </p>
                  </div>
                  <span className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-1 text-sm font-bold text-stone-900">
                    {subj.enrolled_count} students
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-stone-100 pt-3 text-sm">
                  <div>
                    <span className="block text-stone-600">Class average</span>
                    <strong className="text-base text-stone-950">
                      {subj.average_grade !== null
                        ? `${subj.average_grade.toFixed(2)} (${subj.average_percent}%)`
                        : '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="block text-stone-600">Passing</span>
                    <strong className="text-base text-emerald-900">
                      {subj.passing_rate !== null ? `${subj.passing_rate}%` : '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="block text-stone-600">May need help</span>
                    <strong className="text-base text-amber-900">
                      {subj.high_risk_count + subj.medium_risk_count} students
                    </strong>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Selected Subject Analytics, Roster Trend Inspector, & Grading Setup */}
      {selectedSubject && (
        <section
          id="class-workspace"
          aria-labelledby="class-heading"
          className="card p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4">
            <div>
              <h2 id="class-heading" className="text-2xl font-bold text-maroon-900 font-serif">
                {selectedSubject.code}: {selectedSubject.title}
              </h2>
              <p className="text-base text-stone-700">
                {selectedSubject.enrolled_count} students · Passing:{' '}
                <strong>
                  {selectedSubject.passing_rate !== null ? `${selectedSubject.passing_rate}%` : '—'}
                </strong>
              </p>
            </div>

            <div
              id="class-tabs"
              className="flex flex-wrap gap-2"
              role="tablist"
              aria-label="What do you want to do in this class?"
            >
              {[
                { key: 'roster', icon: BarChart3, label: 'Students & scores' },
                { key: 'criteria', icon: Layers, label: 'Grading setup' }
              ].map(({ key, icon: Icon, label }) => (
                <button
                  key={key}
                  id={`inst-tab-${key}`}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === key}
                  aria-controls={`inst-panel-${key}`}
                  tabIndex={activeTab === key ? 0 : -1}
                  onClick={() => openTab(key)}
                  onKeyDown={(e) =>
                    handleTabKeyDown(e, TAB_KEYS, key, setActiveTab, (k) => `inst-tab-${k}`)
                  }
                  className={activeTab === key ? 'btn-primary' : 'btn-secondary'}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          {activeTab === 'roster' && (
            <div
              id="inst-panel-roster"
              role="tabpanel"
              aria-labelledby="inst-tab-roster"
              className="mt-6 space-y-8"
            >
              <div>
                <h3 className="text-lg font-bold text-stone-950">
                  How many students are at each grade
                </h3>
                <div className="mt-3">
                  <ClassDistributionChart
                    distribution={selectedSubject.distribution}
                    subjectCode={selectedSubject.code}
                  />
                </div>
              </div>

              {/* Roster + Per-Student Trend Inspector */}
              <div id="student-inspector-panel" className="grid gap-6 lg:grid-cols-12">
                <div className="min-w-0 lg:col-span-5">
                  <h3 className="text-lg font-bold text-stone-950">
                    Students ({selectedSubject.students.length})
                  </h3>
                  <p className="text-sm text-stone-700">
                    Choose a student to see their progress and enter their scores.
                  </p>

                  <div className="mt-3 space-y-2.5">
                    {selectedSubject.students.map((st) => {
                      const active = inspectedStudent?.enrollment_id === st.enrollment_id;
                      return (
                        <button
                          key={st.enrollment_id}
                          type="button"
                          onClick={() => {
                            setSelectedEnrollmentId(st.enrollment_id);
                            jumpTo('student-detail', { focusId: 'student-detail-heading' });
                          }}
                          aria-pressed={active}
                          className={`w-full rounded-lg border-2 p-3.5 text-left transition ${
                            active
                              ? 'border-maroon-700 bg-maroon-50/50'
                              : 'border-stone-200 bg-white hover:border-maroon-300'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="font-bold text-stone-950">{st.student_name}</p>
                              <p className="text-xs text-stone-600">
                                {st.student_id_number || st.student_email}
                              </p>
                            </div>
                            <GradeBadge grade={st.running_grade} percent={st.running_percent} />
                          </div>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <RiskBadge level={st.risk.risk_level} label={st.risk.badge_label} />
                            <span className="text-xs font-semibold text-stone-700">
                              {st.missed_submissions_count} missed or past due
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Selected Student Trend & Gradebook */}
                <div id="student-detail" className="min-w-0 space-y-5 lg:col-span-7">
                  {inspectedStudent ? (
                    <div className="rounded-lg border border-stone-200 bg-stone-50/70 p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 pb-4">
                        <div>
                          <div className="flex items-center gap-2">
                            <TrendingUp className="h-5 w-5 text-maroon-700" aria-hidden="true" />
                            <h3
                              id="student-detail-heading"
                              className="text-xl font-bold text-maroon-900 font-serif"
                            >
                              {inspectedStudent.student_name}
                            </h3>
                          </div>
                          <p className="text-sm text-stone-700">
                            Progress and scores in {inspectedStudent.subject_code} · Student&apos;s goal:{' '}
                            <strong>
                              {inspectedStudent.saved_target_grade
                                ? inspectedStudent.saved_target_grade.toFixed(2)
                                : 'Not set'}
                            </strong>
                          </p>
                        </div>
                        <RiskBadge
                          level={inspectedStudent.risk.risk_level}
                          label={inspectedStudent.risk.badge_label}
                        />
                      </div>

                      {inspectedStudent.risk.reason_text && (
                        <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-950">
                          {inspectedStudent.risk.reason_text}
                        </div>
                      )}

                      <div className="mt-4">
                        <GradeTrendChart
                          trend={inspectedStudent.trend}
                          summary={inspectedStudent.trend_summary}
                          title={`Grade progress chart for ${inspectedStudent.student_name} in ${inspectedStudent.subject_code}`}
                        />
                      </div>

                      {/* Instructor Gradebook Editor */}
                      <div className="mt-5">
                        <h4 className="text-base font-bold text-stone-950">Scores</h4>
                        <p className="text-sm text-stone-700">
                          {canManageSelectedSubject
                            ? 'Type a score and press Save. Scores you save are locked, so the student cannot change them.'
                            : 'View only. Only the instructor of this subject can change scores.'}
                        </p>
                        <div className="mt-2 space-y-2">
                          {inspectedStudent.components.flatMap((c) =>
                            c.assessments
                              .filter((a) => !a.student_owner_id)
                              .map((a) => {
                                const draftKey = `${inspectedStudent.student_id}_${a.assessment_id}`;
                                const val =
                                  gradebookDrafts[draftKey] !== undefined
                                    ? gradebookDrafts[draftKey]
                                    : a.status === 'submitted' && a.raw_score !== null
                                      ? String(a.raw_score)
                                      : '';
                                return (
                                  <div
                                    key={a.assessment_id}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white p-3"
                                  >
                                    <div>
                                      <p className="font-bold text-stone-900">{a.title}</p>
                                      <p className="text-xs text-stone-600">
                                        {c.name} ({c.weight_percent}% of grade) · Out of {a.max_score} ·{' '}
                                        <strong>{STATUS_TEXT[a.status] || a.status}</strong>
                                        {a.status === 'submitted' &&
                                          (a.score_locked ? ' · Saved by instructor' : ' · Entered by student')}
                                      </p>
                                    </div>

                                    {canManageSelectedSubject ? (
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <label htmlFor={`gb-${draftKey}`} className="sr-only">
                                          Score for {inspectedStudent.student_name} on {a.title}
                                        </label>
                                        <input
                                          id={`gb-${draftKey}`}
                                          type="number"
                                          min="0"
                                          max={a.max_score}
                                          step="0.5"
                                          value={val}
                                          onChange={(e) =>
                                            setGradebookDrafts((p) => ({
                                              ...p,
                                              [draftKey]: e.target.value
                                            }))
                                          }
                                          className="input-field !w-20 text-right font-bold"
                                        />
                                        <span className="text-sm font-semibold text-stone-700">
                                          / {a.max_score}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleSaveStudentScore(
                                              inspectedStudent.student_id,
                                              a,
                                              'submitted'
                                            )
                                          }
                                          className="btn-primary !px-3 text-sm"
                                        >
                                          <Save className="h-4 w-4" aria-hidden="true" />
                                          <span>Save</span>
                                          <span className="sr-only"> score for {a.title}</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleSaveStudentScore(
                                              inspectedStudent.student_id,
                                              a,
                                              'missing'
                                            )
                                          }
                                          className="btn-danger !px-2.5 text-xs"
                                          title="The student did not submit this. It counts as 0 points."
                                          aria-label={`Mark ${a.title} as missed, 0 points`}
                                        >
                                          Mark missed
                                        </button>
                                      </div>
                                    ) : (
                                      <span className="font-bold text-stone-900">
                                        {a.raw_score !== null ? `${a.raw_score} / ${a.max_score}` : 'No score yet'}
                                      </span>
                                    )}
                                  </div>
                                );
                              })
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed border-stone-300 p-6 text-stone-700">
                      Choose a student to see their progress and scores.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Manage Grading Criteria & Official Assessments */}
          {activeTab === 'criteria' && (
            <div
              id="inst-panel-criteria"
              role="tabpanel"
              aria-labelledby="inst-tab-criteria"
              className="mt-6 grid gap-6 lg:grid-cols-2"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-stone-950">
                    Parts of the grade
                  </h3>
                  <span
                    className={`rounded-full px-3 py-1 text-sm font-bold ${
                      Math.abs(totalConfiguredWeight - 100) < 0.01
                        ? 'bg-emerald-100 text-emerald-950'
                        : 'bg-amber-100 text-amber-950'
                    }`}
                  >
                    Total: {totalConfiguredWeight}%
                    {Math.abs(totalConfiguredWeight - 100) >= 0.01 ? ' (should be 100%)' : ''}
                  </span>
                </div>
                <p className="text-sm text-stone-700">
                  Each part is a share of the final grade, for example Quizzes 25% and Exams 30%. Together they should add up to 100%.
                </p>

                <div className="space-y-2">
                  {selectedSubject.grading_components.map((c) => {
                    const weightVal =
                      compWeightDrafts[c.component_id] !== undefined
                        ? compWeightDrafts[c.component_id]
                        : String(c.weight_percent);
                    return (
                      <div
                        key={c.component_id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-200 bg-stone-50 p-3.5"
                      >
                        <div>
                          <p className="font-bold text-stone-950">{c.name}</p>
                          <p className="text-xs text-stone-600">
                            Type: <span className="capitalize">{c.category}</span> ·{' '}
                            <strong>{c.weight_percent}% of grade</strong>
                          </p>
                        </div>
                        {canManageSelectedSubject && (
                          <div className="flex items-center gap-2">
                            <label htmlFor={`cw-${c.component_id}`} className="sr-only">
                              Share of grade for {c.name}, in percent
                            </label>
                            <input
                              id={`cw-${c.component_id}`}
                              type="number"
                              min="1"
                              max="100"
                              value={weightVal}
                              onChange={(e) =>
                                setCompWeightDrafts((p) => ({
                                  ...p,
                                  [c.component_id]: e.target.value
                                }))
                              }
                              className="input-field !w-20 text-right font-bold"
                            />
                            <span className="text-sm font-semibold text-stone-700">%</span>
                            <button
                              type="button"
                              onClick={() => handleUpdateComponentWeight(c)}
                              className="btn-secondary !px-3 text-sm"
                              aria-label={`Save share of grade for ${c.name}`}
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteComponent(c)}
                              className="btn-danger !px-3"
                              aria-label={`Delete ${c.name}`}
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {canManageSelectedSubject && (
                  <form
                    onSubmit={handleAddComponent}
                    className="rounded-lg border border-stone-200 bg-white p-4 space-y-3"
                  >
                    <h4 className="font-bold text-stone-950">Add a part of the grade</h4>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label htmlFor="c-name" className="block text-sm font-bold text-stone-800">
                          Name
                        </label>
                        <input
                          id="c-name"
                          type="text"
                          required
                          placeholder="e.g., Quizzes"
                          value={compForm.name}
                          onChange={(e) => setCompForm((p) => ({ ...p, name: e.target.value }))}
                          className="input-field mt-1"
                        />
                      </div>
                      <div>
                        <label htmlFor="c-cat" className="block text-sm font-bold text-stone-800">
                          Type
                        </label>
                        <select
                          id="c-cat"
                          value={compForm.category}
                          onChange={(e) => setCompForm((p) => ({ ...p, category: e.target.value }))}
                          className="input-field mt-1"
                        >
                          <option value="quiz">Quiz</option>
                          <option value="laboratory">Laboratory</option>
                          <option value="project">Project</option>
                          <option value="exam">Exam</option>
                          <option value="other">Other</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="c-w" className="block text-sm font-bold text-stone-800">
                          Share of grade (%)
                        </label>
                        <input
                          id="c-w"
                          type="number"
                          min="1"
                          max="100"
                          required
                          value={compForm.weight_percent}
                          onChange={(e) =>
                            setCompForm((p) => ({ ...p, weight_percent: e.target.value }))
                          }
                          className="input-field mt-1"
                        />
                      </div>
                    </div>
                    <button type="submit" className="btn-primary">
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>Add part</span>
                    </button>
                  </form>
                )}
              </div>

              <div className="space-y-4">
                <h3 className="text-lg font-bold text-stone-950">
                  Quizzes, labs and exams posted ({selectedSubject.class_assessments.length})
                </h3>

                <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                  {selectedSubject.class_assessments.map((a) => (
                    <div
                      key={a.assessment_id}
                      className="flex items-center justify-between rounded-lg border border-stone-200 bg-stone-50 p-3.5"
                    >
                      <div>
                        <p className="font-bold text-stone-950">{a.title}</p>
                        <p className="text-xs text-stone-700">
                          {a.component_name} · Out of {a.max_score}
                          {a.due_date ? ` · Due ${formatDate(a.due_date)}` : ''}
                        </p>
                      </div>
                      {canManageSelectedSubject && (
                        <button
                          type="button"
                          onClick={() => handleDeleteAssessment(a)}
                          className="btn-danger !px-3"
                          aria-label={`Delete ${a.title}`}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {canManageSelectedSubject && selectedSubject.grading_components.length > 0 && (
                  <form
                    onSubmit={handleAddClassAssessment}
                    className="rounded-lg border border-stone-200 bg-white p-4 space-y-3"
                  >
                    <h4 className="font-bold text-stone-950">Post a new quiz, lab or exam</h4>
                    <p className="text-sm text-stone-700">
                      Every student in this class will see it and can enter their score.
                    </p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="ca-comp" className="block text-sm font-bold text-stone-800">
                          Counts under
                        </label>
                        <select
                          id="ca-comp"
                          value={assessForm.component_id}
                          onChange={(e) =>
                            setAssessForm((p) => ({ ...p, component_id: e.target.value }))
                          }
                          className="input-field mt-1"
                        >
                          {selectedSubject.grading_components.map((c) => (
                            <option key={c.component_id} value={c.component_id}>
                              {c.name} ({c.weight_percent}%)
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="ca-title" className="block text-sm font-bold text-stone-800">
                          Name
                        </label>
                        <input
                          id="ca-title"
                          type="text"
                          required
                          placeholder="e.g., Quiz 4: Indexing"
                          value={assessForm.title}
                          onChange={(e) => setAssessForm((p) => ({ ...p, title: e.target.value }))}
                          className="input-field mt-1"
                        />
                      </div>
                      <div>
                        <label htmlFor="ca-max" className="block text-sm font-bold text-stone-800">
                          Highest possible score
                        </label>
                        <input
                          id="ca-max"
                          type="number"
                          min="1"
                          required
                          value={assessForm.max_score}
                          onChange={(e) =>
                            setAssessForm((p) => ({ ...p, max_score: e.target.value }))
                          }
                          className="input-field mt-1"
                        />
                      </div>
                      <div>
                        <label htmlFor="ca-due" className="block text-sm font-bold text-stone-800">
                          Due date
                        </label>
                        <input
                          id="ca-due"
                          type="date"
                          value={assessForm.due_date}
                          onChange={(e) =>
                            setAssessForm((p) => ({ ...p, due_date: e.target.value }))
                          }
                          className="input-field mt-1"
                        />
                      </div>
                    </div>
                    <button type="submit" className="btn-primary">
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>Post to class</span>
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      <Toast feedback={feedback} onClose={() => setFeedback(null)} />
    </div>
  );
}
