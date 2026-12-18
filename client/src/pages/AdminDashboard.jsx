import React, { useEffect, useState, useCallback } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Edit3,
  Link2,
  Plus,
  Save,
  Trash2,
  UserPlus,
  Users,
  X
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import RiskBadge from '../components/RiskBadge.jsx';

export default function AdminDashboard() {
  const { user: currentUser } = useAuth();
  const [data, setData] = useState(null);
  const [activeTab, setActiveTab] = useState('users'); // 'users' | 'subjects' | 'enrollments' | 'alerts'
  const [roleFilter, setRoleFilter] = useState('all');
  const [feedback, setFeedback] = useState(null);
  const [loading, setLoading] = useState(true);

  const [editingUserId, setEditingUserId] = useState(null);
  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    password: 'Password123!',
    role: 'student',
    id_number: ''
  });

  const [editingSubjectId, setEditingSubjectId] = useState(null);
  const [subjectForm, setSubjectForm] = useState({
    code: '',
    title: '',
    term: '1st Semester AY 2026-2027',
    units: '3',
    instructor_id: '',
    create_default_components: true
  });

  const [enrollForm, setEnrollForm] = useState({
    student_id: '',
    subject_id: ''
  });

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiRequest('/admin/overview');
      setData(res);
      const firstStudent = res.users?.find((u) => u.role === 'student');
      const firstInstructor = res.users?.find((u) => u.role === 'instructor');
      const firstSubject = res.subjects?.[0];

      setSubjectForm((prev) => ({
        ...prev,
        instructor_id: prev.instructor_id || (firstInstructor ? String(firstInstructor.user_id) : '')
      }));
      setEnrollForm((prev) => ({
        student_id: prev.student_id || (firstStudent ? String(firstStudent.user_id) : ''),
        subject_id: prev.subject_id || (firstSubject ? String(firstSubject.subject_id) : '')
      }));
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const resetUserForm = () => {
    setEditingUserId(null);
    setUserForm({
      name: '',
      email: '',
      password: 'Password123!',
      role: 'student',
      id_number: ''
    });
  };

  const startEditUser = (u) => {
    setEditingUserId(u.user_id);
    setUserForm({
      name: u.name,
      email: u.email,
      password: '',
      role: u.role,
      id_number: u.id_number || ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    setFeedback(null);
    try {
      if (editingUserId) {
        await apiRequest(`/admin/users/${editingUserId}`, {
          method: 'PUT',
          body: userForm
        });
        resetUserForm();
        await loadOverview();
        setFeedback({ type: 'success', text: 'User account updated.' });
      } else {
        await apiRequest('/admin/users', { method: 'POST', body: userForm });
        resetUserForm();
        await loadOverview();
        setFeedback({ type: 'success', text: 'User account created successfully.' });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleDeleteUser = async (u) => {
    if (!window.confirm(`Remove user account "${u.name}" (${u.email})?`)) return;
    setFeedback(null);
    try {
      await apiRequest(`/admin/users/${u.user_id}`, { method: 'DELETE' });
      if (editingUserId === u.user_id) resetUserForm();
      await loadOverview();
      setFeedback({ type: 'success', text: 'User account deleted.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const resetSubjectForm = () => {
    const firstInstructor = data?.users?.find((u) => u.role === 'instructor');
    setEditingSubjectId(null);
    setSubjectForm({
      code: '',
      title: '',
      term: '1st Semester AY 2026-2027',
      units: '3',
      instructor_id: firstInstructor ? String(firstInstructor.user_id) : '',
      create_default_components: true
    });
  };

  const startEditSubject = (s) => {
    setEditingSubjectId(s.subject_id);
    setSubjectForm({
      code: s.code,
      title: s.title,
      term: s.term,
      units: String(s.units || 3),
      instructor_id: s.instructor_id ? String(s.instructor_id) : '',
      create_default_components: false
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveSubject = async (e) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const payload = {
        ...subjectForm,
        units: Number(subjectForm.units),
        instructor_id: subjectForm.instructor_id ? Number(subjectForm.instructor_id) : null
      };
      if (editingSubjectId) {
        await apiRequest(`/admin/subjects/${editingSubjectId}`, {
          method: 'PUT',
          body: payload
        });
        resetSubjectForm();
        await loadOverview();
        setFeedback({ type: 'success', text: 'Subject details updated.' });
      } else {
        await apiRequest('/admin/subjects', {
          method: 'POST',
          body: payload
        });
        setSubjectForm((prev) => ({ ...prev, code: '', title: '' }));
        await loadOverview();
        setFeedback({
          type: 'success',
          text: 'Subject created with 100% default grading components.'
        });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleDeleteSubject = async (s) => {
    if (
      !window.confirm(
        `Delete subject "${s.code} — ${s.title}"? All enrollments, assessments, and scores under it will be removed.`
      )
    ) {
      return;
    }
    setFeedback(null);
    try {
      await apiRequest(`/admin/subjects/${s.subject_id}`, { method: 'DELETE' });
      if (editingSubjectId === s.subject_id) resetSubjectForm();
      await loadOverview();
      setFeedback({ type: 'success', text: 'Subject deleted.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleCreateEnrollment = async (e) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest('/admin/enrollments', {
        method: 'POST',
        body: {
          student_id: Number(enrollForm.student_id),
          subject_id: Number(enrollForm.subject_id)
        }
      });
      await loadOverview();
      setFeedback({ type: 'success', text: 'Student enrolled in subject.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleDeleteEnrollment = async (enr) => {
    if (
      !window.confirm(`Unenroll ${enr.student_name} from ${enr.subject_code}?`)
    ) {
      return;
    }
    setFeedback(null);
    try {
      await apiRequest(`/admin/enrollments/${enr.enrollment_id}`, { method: 'DELETE' });
      await loadOverview();
      setFeedback({ type: 'success', text: 'Enrollment removed.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  if (loading) {
    return (
      <div role="status" className="card p-8 text-center text-lg font-semibold text-stone-700">
        Loading department administration portal…
      </div>
    );
  }

  const instructors = (data?.users || []).filter((u) => u.role === 'instructor');
  const students = (data?.users || []).filter((u) => u.role === 'student');
  const filteredUsers =
    roleFilter === 'all'
      ? data?.users || []
      : (data?.users || []).filter((u) => u.role === roleFilter);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-maroon-900 font-serif">
          Department Administrator Dashboard
        </h1>
        <p className="text-base text-stone-700">
          Manage student, instructor, and staff accounts, academic terms, subjects, and enrollments.
        </p>
      </div>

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

      {/* System Summary KPIs */}
      <section aria-label="System metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card border-t-4 border-t-maroon-700 p-5">
          <p className="text-sm font-bold uppercase tracking-wide text-stone-600">Total Accounts</p>
          <p className="mt-2 text-3xl font-bold text-stone-950">
            {data?.counts?.total_users || 0}
          </p>
          <p className="mt-1 text-sm text-stone-700">
            {data?.counts?.students || 0} students · {data?.counts?.instructors || 0} instructors ·{' '}
            {data?.counts?.admins || 0} admins
          </p>
        </div>

        <div className="card border-t-4 border-t-maroon-700 p-5">
          <p className="text-sm font-bold uppercase tracking-wide text-stone-600">
            Subjects &amp; Terms
          </p>
          <p className="mt-2 text-3xl font-bold text-stone-950">
            {data?.counts?.subjects || 0}
          </p>
          <p className="mt-1 text-sm text-stone-700">
            Across {data?.counts?.terms || 0} active academic term(s)
          </p>
        </div>

        <div className="card border-t-4 border-t-maroon-700 p-5">
          <p className="text-sm font-bold uppercase tracking-wide text-stone-600">
            Subject Enrollments
          </p>
          <p className="mt-2 text-3xl font-bold text-stone-950">
            {data?.counts?.enrollments || 0}
          </p>
          <p className="mt-1 text-sm text-stone-700">Active student-subject links</p>
        </div>

        <div className="card border-t-4 border-t-gold-400 p-5">
          <p className="text-sm font-bold uppercase tracking-wide text-amber-900">
            Active Early Warnings
          </p>
          <p className="mt-2 text-3xl font-bold text-amber-900">
            {data?.counts?.active_alerts || 0}
          </p>
          <p className="mt-1 text-sm text-stone-700">
            {data?.counts?.high_risk_alerts || 0} high risk · {data?.counts?.medium_risk_alerts || 0}{' '}
            moderate
          </p>
        </div>
      </section>

      {/* Admin Tabs */}
      <div className="card p-5 sm:p-6">
        <div
          role="tablist"
          aria-label="Administration sections"
          className="flex flex-wrap gap-2 border-b border-stone-200 pb-4"
        >
          <button
            id="adm-tab-users"
            type="button"
            role="tab"
            aria-selected={activeTab === 'users'}
            aria-controls="adm-panel-users"
            onClick={() => setActiveTab('users')}
            className={activeTab === 'users' ? 'btn-primary' : 'btn-secondary'}
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>Accounts ({data?.users?.length || 0})</span>
          </button>
          <button
            id="adm-tab-subjects"
            type="button"
            role="tab"
            aria-selected={activeTab === 'subjects'}
            aria-controls="adm-panel-subjects"
            onClick={() => setActiveTab('subjects')}
            className={activeTab === 'subjects' ? 'btn-primary' : 'btn-secondary'}
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            <span>Subjects &amp; Terms ({data?.subjects?.length || 0})</span>
          </button>
          <button
            id="adm-tab-enrollments"
            type="button"
            role="tab"
            aria-selected={activeTab === 'enrollments'}
            aria-controls="adm-panel-enrollments"
            onClick={() => setActiveTab('enrollments')}
            className={activeTab === 'enrollments' ? 'btn-primary' : 'btn-secondary'}
          >
            <Link2 className="h-4 w-4" aria-hidden="true" />
            <span>Enrollments ({data?.enrollments?.length || 0})</span>
          </button>
          <button
            id="adm-tab-alerts"
            type="button"
            role="tab"
            aria-selected={activeTab === 'alerts'}
            aria-controls="adm-panel-alerts"
            onClick={() => setActiveTab('alerts')}
            className={activeTab === 'alerts' ? 'btn-primary' : 'btn-secondary'}
          >
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <span>System Alerts ({data?.alerts?.length || 0})</span>
          </button>
        </div>

        {/* TAB 1: Accounts */}
        {activeTab === 'users' && (
          <div
            id="adm-panel-users"
            role="tabpanel"
            aria-labelledby="adm-tab-users"
            className="mt-6 space-y-6"
          >
            <form
              onSubmit={handleSaveUser}
              className="rounded-lg border border-stone-200 bg-stone-50 p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-stone-950">
                  {editingUserId ? 'Edit User Account' : 'Create Role-Based Account'}
                </h2>
                {editingUserId && (
                  <button
                    type="button"
                    onClick={resetUserForm}
                    className="btn-secondary !px-3 text-sm"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    <span>Cancel Edit</span>
                  </button>
                )}
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label htmlFor="u-name" className="block text-sm font-bold text-stone-900">
                    Full Name
                  </label>
                  <input
                    id="u-name"
                    type="text"
                    required
                    value={userForm.name}
                    onChange={(e) => setUserForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Full name"
                    className="input-field mt-1"
                  />
                </div>
                <div>
                  <label htmlFor="u-email" className="block text-sm font-bold text-stone-900">
                    Email
                  </label>
                  <input
                    id="u-email"
                    type="email"
                    required
                    value={userForm.email}
                    onChange={(e) => setUserForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="user@gradepulse.edu.ph"
                    className="input-field mt-1"
                  />
                </div>
                <div>
                  <label htmlFor="u-role" className="block text-sm font-bold text-stone-900">
                    Role
                  </label>
                  <select
                    id="u-role"
                    value={userForm.role}
                    disabled={editingUserId === Number(currentUser?.user_id)}
                    onChange={(e) => setUserForm((p) => ({ ...p, role: e.target.value }))}
                    className="input-field mt-1 font-semibold"
                  >
                    <option value="student">Student</option>
                    <option value="instructor">Instructor / Adviser</option>
                    <option value="admin">Administrator</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="u-id" className="block text-sm font-bold text-stone-900">
                    ID Number
                  </label>
                  <input
                    id="u-id"
                    type="text"
                    value={userForm.id_number}
                    onChange={(e) => setUserForm((p) => ({ ...p, id_number: e.target.value }))}
                    placeholder="e.g., 2023-4500"
                    className="input-field mt-1"
                  />
                </div>
                <div>
                  <label htmlFor="u-pass" className="block text-sm font-bold text-stone-900">
                    {editingUserId ? 'New Password (optional)' : 'Initial Password'}
                  </label>
                  <input
                    id="u-pass"
                    type="text"
                    required={!editingUserId}
                    placeholder={editingUserId ? 'Leave blank to keep' : ''}
                    value={userForm.password}
                    onChange={(e) => setUserForm((p) => ({ ...p, password: e.target.value }))}
                    className="input-field mt-1"
                  />
                </div>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className="btn-primary">
                  {editingUserId ? (
                    <>
                      <Save className="h-4 w-4" aria-hidden="true" />
                      <span>Save Changes</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                      <span>Create Account</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-stone-950">
                Directory ({filteredUsers.length})
              </h3>
              <div className="flex items-center gap-2">
                <label htmlFor="role-filter" className="text-sm font-bold text-stone-800">
                  Role:
                </label>
                <select
                  id="role-filter"
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="input-field !w-auto"
                >
                  <option value="all">All Roles</option>
                  <option value="student">Students</option>
                  <option value="instructor">Instructors / Advisers</option>
                  <option value="admin">Administrators</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-base">
                <thead>
                  <tr className="border-b-2 border-stone-200 bg-stone-50">
                    <th scope="col" className="px-3 py-3 font-bold">
                      Name
                    </th>
                    <th scope="col" className="px-3 py-3 font-bold">
                      ID Number
                    </th>
                    <th scope="col" className="px-3 py-3 font-bold">
                      Email
                    </th>
                    <th scope="col" className="px-3 py-3 font-bold">
                      Role
                    </th>
                    <th scope="col" className="px-3 py-3 font-bold">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {filteredUsers.map((u) => {
                    const isSelf = Number(u.user_id) === Number(currentUser?.user_id);
                    return (
                      <tr key={u.user_id} className="hover:bg-stone-50">
                        <td className="px-3 py-3 font-bold text-stone-950">
                          {u.name}{' '}
                          {isSelf && (
                            <span className="ml-1 rounded bg-gold-100 px-2 py-0.5 text-xs font-bold text-maroon-900">
                              You
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-stone-700">{u.id_number || '—'}</td>
                        <td className="px-3 py-3 text-stone-800">{u.email}</td>
                        <td className="px-3 py-3">
                          <span className="rounded-md border border-stone-300 bg-stone-100 px-2.5 py-0.5 text-sm font-bold uppercase text-stone-900">
                            {u.role}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => startEditUser(u)}
                              className="btn-secondary !px-3 text-sm"
                              aria-label={`Edit user ${u.name}`}
                            >
                              <Edit3 className="h-4 w-4" aria-hidden="true" />
                              <span>Edit</span>
                            </button>
                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => handleDeleteUser(u)}
                                className="btn-danger !px-3 text-sm"
                                aria-label={`Delete user ${u.name}`}
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                                <span>Remove</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: Subjects & Terms */}
        {activeTab === 'subjects' && (
          <div
            id="adm-panel-subjects"
            role="tabpanel"
            aria-labelledby="adm-tab-subjects"
            className="mt-6 space-y-6"
          >
            <form
              onSubmit={handleSaveSubject}
              className="rounded-lg border border-stone-200 bg-stone-50 p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-stone-950">
                  {editingSubjectId ? 'Edit Subject & Assignment' : 'Add Subject & Academic Term'}
                </h2>
                {editingSubjectId && (
                  <button
                    type="button"
                    onClick={resetSubjectForm}
                    className="btn-secondary !px-3 text-sm"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    <span>Cancel Edit</span>
                  </button>
                )}
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label htmlFor="s-code" className="block text-sm font-bold text-stone-900">
                    Subject Code
                  </label>
                  <input
                    id="s-code"
                    type="text"
                    required
                    placeholder="e.g., ITD110"
                    value={subjectForm.code}
                    onChange={(e) => setSubjectForm((p) => ({ ...p, code: e.target.value }))}
                    className="input-field mt-1"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-1">
                  <label htmlFor="s-title" className="block text-sm font-bold text-stone-900">
                    Descriptive Title
                  </label>
                  <input
                    id="s-title"
                    type="text"
                    required
                    placeholder="e.g., NoSQL Databases"
                    value={subjectForm.title}
                    onChange={(e) => setSubjectForm((p) => ({ ...p, title: e.target.value }))}
                    className="input-field mt-1"
                  />
                </div>
                <div>
                  <label htmlFor="s-term" className="block text-sm font-bold text-stone-900">
                    Academic Term
                  </label>
                  <input
                    id="s-term"
                    type="text"
                    required
                    value={subjectForm.term}
                    onChange={(e) => setSubjectForm((p) => ({ ...p, term: e.target.value }))}
                    className="input-field mt-1"
                  />
                </div>
                <div>
                  <label htmlFor="s-units" className="block text-sm font-bold text-stone-900">
                    Units
                  </label>
                  <input
                    id="s-units"
                    type="number"
                    min="1"
                    max="6"
                    required
                    value={subjectForm.units}
                    onChange={(e) => setSubjectForm((p) => ({ ...p, units: e.target.value }))}
                    className="input-field mt-1"
                  />
                </div>
                <div>
                  <label htmlFor="s-inst" className="block text-sm font-bold text-stone-900">
                    Assigned Instructor
                  </label>
                  <select
                    id="s-inst"
                    value={subjectForm.instructor_id}
                    onChange={(e) =>
                      setSubjectForm((p) => ({ ...p, instructor_id: e.target.value }))
                    }
                    className="input-field mt-1"
                  >
                    <option value="">Unassigned</option>
                    {instructors.map((inst) => (
                      <option key={inst.user_id} value={inst.user_id}>
                        {inst.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className="btn-primary">
                  {editingSubjectId ? (
                    <>
                      <Save className="h-4 w-4" aria-hidden="true" />
                      <span>Save Subject</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>Create Subject</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-base">
                <thead>
                  <tr className="border-b-2 border-stone-200 bg-stone-50">
                    <th scope="col" className="px-3 py-3 font-bold">
                      Code
                    </th>
                    <th scope="col" className="px-3 py-3 font-bold">
                      Title
                    </th>
                    <th scope="col" className="px-3 py-3 font-bold">
                      Academic Term
                    </th>
                    <th scope="col" className="px-3 py-3 font-bold">
                      Instructor
                    </th>
                    <th scope="col" className="px-3 py-3 font-bold">
                      Enrolled
                    </th>
                    <th scope="col" className="px-3 py-3 font-bold">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {(data?.subjects || []).map((s) => (
                    <tr key={s.subject_id} className="hover:bg-stone-50">
                      <td className="px-3 py-3 font-bold text-maroon-950">{s.code}</td>
                      <td className="px-3 py-3 font-semibold text-stone-900">
                        {s.title}
                        <span className="block text-xs font-normal text-stone-600">
                          {s.units} units · Criteria weight: {s.total_weight}%
                        </span>
                      </td>
                      <td className="px-3 py-3 text-stone-700">{s.term}</td>
                      <td className="px-3 py-3 text-stone-800">{s.instructor_name || 'TBA'}</td>
                      <td className="px-3 py-3 font-bold text-stone-900">{s.enrolled_count}</td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => startEditSubject(s)}
                            className="btn-secondary !px-3 text-sm"
                            aria-label={`Edit subject ${s.code}`}
                          >
                            <Edit3 className="h-4 w-4" aria-hidden="true" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSubject(s)}
                            className="btn-danger !px-3 text-sm"
                            aria-label={`Delete subject ${s.code}`}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: Enrollments */}
        {activeTab === 'enrollments' && (
          <div
            id="adm-panel-enrollments"
            role="tabpanel"
            aria-labelledby="adm-tab-enrollments"
            className="mt-6 space-y-6"
          >
            <form
              onSubmit={handleCreateEnrollment}
              className="rounded-lg border border-stone-200 bg-stone-50 p-5"
            >
              <h2 className="text-lg font-bold text-stone-950">Enroll Student in Subject</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="e-stu" className="block text-sm font-bold text-stone-900">
                    Student
                  </label>
                  <select
                    id="e-stu"
                    value={enrollForm.student_id}
                    onChange={(e) =>
                      setEnrollForm((p) => ({ ...p, student_id: e.target.value }))
                    }
                    className="input-field mt-1"
                  >
                    {students.map((st) => (
                      <option key={st.user_id} value={st.user_id}>
                        {st.name} ({st.id_number || st.email})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="e-sub" className="block text-sm font-bold text-stone-900">
                    Subject
                  </label>
                  <select
                    id="e-sub"
                    value={enrollForm.subject_id}
                    onChange={(e) =>
                      setEnrollForm((p) => ({ ...p, subject_id: e.target.value }))
                    }
                    className="input-field mt-1"
                  >
                    {(data?.subjects || []).map((s) => (
                      <option key={s.subject_id} value={s.subject_id}>
                        {s.code} — {s.title} ({s.term})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end">
                  <button type="submit" className="btn-primary w-full">
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Enroll Student</span>
                  </button>
                </div>
              </div>
            </form>

            <div className="overflow-x-auto">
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
                      Term
                    </th>
                    <th scope="col" className="px-3 py-3 font-bold">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {(data?.enrollments || []).map((e) => (
                    <tr key={e.enrollment_id} className="hover:bg-stone-50">
                      <td className="px-3 py-3 font-bold text-stone-950">
                        {e.student_name}{' '}
                        <span className="text-sm font-normal text-stone-600">
                          ({e.student_id_number || e.student_email})
                        </span>
                      </td>
                      <td className="px-3 py-3 font-semibold text-stone-900">
                        {e.subject_code} — {e.subject_title}
                      </td>
                      <td className="px-3 py-3 text-stone-700">{e.term}</td>
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => handleDeleteEnrollment(e)}
                          className="btn-danger !px-3 text-sm"
                        >
                          Unenroll
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: Active Rule-Generated System Alerts */}
        {activeTab === 'alerts' && (
          <div
            id="adm-panel-alerts"
            role="tabpanel"
            aria-labelledby="adm-tab-alerts"
            className="mt-6 overflow-x-auto"
          >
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
                    Risk Level
                  </th>
                  <th scope="col" className="px-3 py-3 font-bold">
                    Rule Reason
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {(data?.alerts || []).map((al) => (
                  <tr key={al.alert_id} className="hover:bg-stone-50">
                    <td className="px-3 py-3 font-bold text-stone-950">
                      {al.student_name}
                      <span className="block text-xs font-normal text-stone-600">
                        {al.student_id_number}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-bold text-stone-900">
                      {al.subject_code}
                      <span className="block text-xs font-normal text-stone-600">{al.term}</span>
                    </td>
                    <td className="px-3 py-3">
                      <RiskBadge level={al.risk_level} />
                    </td>
                    <td className="px-3 py-3 text-sm text-stone-800">{al.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
