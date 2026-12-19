import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';

const DEMO_ACCOUNTS = [
  { role: 'Student', name: 'Alex Rivera', note: 'One subject at risk', email: 'student@gradepulse.edu.ph' },
  { role: 'Student', name: 'Marco Villanueva', note: 'High-risk standing', email: 'atrisk@gradepulse.edu.ph' },
  { role: 'Instructor / Adviser', name: 'Prof. Elena Reyes', note: 'Class dashboard', email: 'instructor@gradepulse.edu.ph' },
  { role: 'Administrator', name: 'Maria Lourdes Santos', note: 'Accounts & subjects', email: 'admin@gradepulse.edu.ph' }
];

const FEATURES = [
  ['All your grades in one place', 'Your current grade in every subject (1.00 to 5.00) and your GPA for the term.'],
  ['Early warnings', 'Get a heads-up when a grade is falling or work is missed, while there is still time.'],
  ['Target grade planner', 'Pick the grade you want and see the scores you need to get there.'],
  ['For instructors and advisers', 'See which students may need help and how each class is doing.']
];

export default function LoginPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [idNumber, setIdNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') await login(email, password);
      else await register({ name, email, password, id_number: idNumber });
    } catch (err) {
      setError(err.message || 'Unable to sign in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const quickSignIn = async (demoEmail) => {
    setError('');
    setSubmitting(true);
    try {
      await login(demoEmail, 'Password123!');
    } catch (err) {
      setError(err.message || 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-12">
      <a href="#auth-form-section" className="skip-link">
        Skip to sign-in form
      </a>

      {/* Brand panel */}
      <section
        aria-labelledby="welcome-heading"
        className="flex flex-col justify-between bg-maroon-900 px-6 py-10 text-white sm:px-12 lg:col-span-7 lg:py-14"
      >
        <div>
          <div className="flex items-center gap-3">
            <svg width="44" height="44" viewBox="0 0 40 40" aria-hidden="true">
              <rect width="40" height="40" rx="6" fill="#fbcc4d" />
              <path
                d="M6 22h6l3-8 5 15 4-12 2 5h8"
                fill="none"
                stroke="#611b29"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="font-serif text-3xl font-bold tracking-tight">GradePulse</span>
          </div>

          <div className="mt-12 h-1 w-16 bg-gold-400" aria-hidden="true" />
          <h1
            id="welcome-heading"
            className="mt-5 max-w-xl font-serif text-3xl font-bold leading-tight sm:text-4xl"
          >
            Know where you stand while there is still time to improve.
          </h1>
          <p className="mt-4 max-w-xl text-lg leading-relaxed text-maroon-100">
            One current view of your quiz, laboratory, project and exam scores, with early warnings for students and advisers.
          </p>

          <dl className="mt-10 grid max-w-2xl gap-x-8 gap-y-6 sm:grid-cols-2">
            {FEATURES.map(([title, text]) => (
              <div key={title} className="border-l-2 border-gold-400 pl-4">
                <dt className="font-semibold text-gold-200">{title}</dt>
                <dd className="mt-1 text-base text-maroon-100">{text}</dd>
              </div>
            ))}
          </dl>
        </div>

        <p className="mt-12 text-sm text-maroon-200">
          Warnings are early reminders, not official grades.
        </p>
      </section>

      {/* Form panel */}
      <section
        id="auth-form-section"
        aria-labelledby="auth-heading"
        className="flex flex-col justify-center bg-white px-6 py-10 sm:px-12 lg:col-span-5"
      >
        <div className="mx-auto w-full max-w-md">
          <h2 id="auth-heading" className="font-serif text-3xl font-bold text-maroon-900">
            {mode === 'login' ? 'Sign in' : 'Create student account'}
          </h2>
          <p className="mt-1 text-base text-stone-600">
            {mode === 'login'
              ? 'Use your university email and password.'
              : 'Register to track your subjects and target grades.'}
          </p>

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-md border-l-4 border-red-700 bg-red-50 p-3.5 text-base font-semibold text-red-900"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
            {mode === 'register' && (
              <>
                <div>
                  <label htmlFor="auth-name" className="block text-base font-semibold text-stone-900">
                    Full name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="input-field mt-1.5"
                    autoComplete="name"
                  />
                </div>
                <div>
                  <label htmlFor="auth-id-num" className="block text-base font-semibold text-stone-900">
                    Student ID <span className="font-normal text-stone-600">(optional)</span>
                  </label>
                  <input
                    id="auth-id-num"
                    type="text"
                    value={idNumber}
                    onChange={(e) => setIdNumber(e.target.value)}
                    className="input-field mt-1.5"
                  />
                </div>
              </>
            )}
            <div>
              <label htmlFor="auth-email" className="block text-base font-semibold text-stone-900">
                University email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field mt-1.5"
                autoComplete="email"
              />
            </div>
            <div>
              <label htmlFor="auth-password" className="block text-base font-semibold text-stone-900">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-field mt-1.5"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              />
            </div>
            <button type="submit" disabled={submitting} className="btn-primary w-full">
              {submitting ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
            </button>
          </form>

          <p className="mt-4 flex flex-wrap items-center gap-1.5 text-base text-stone-700">
            <span>{mode === 'login' ? 'New student?' : 'Already have an account?'}</span>
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login');
                setError('');
              }}
              className="inline-flex min-h-[44px] items-center px-1.5 font-semibold text-maroon-700 underline underline-offset-2 hover:text-maroon-900"
            >
              {mode === 'login' ? 'Create an account' : 'Sign in'}
            </button>
          </p>

          {/* Sample accounts */}
          <div className="mt-8 border-t border-stone-200 pt-6">
            <h3 className="text-sm font-bold uppercase tracking-widest text-maroon-800">
              Sample accounts
            </h3>
            <p className="mt-1 text-sm text-stone-600">
              Select one to sign in instantly (password: Password123!).
            </p>
            <ul className="mt-3 divide-y divide-stone-200 rounded-md border border-stone-200">
              {DEMO_ACCOUNTS.map((a) => (
                <li key={a.email}>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => quickSignIn(a.email)}
                    className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-2 text-left hover:bg-gold-50"
                  >
                    <span>
                      <span className="block text-base font-semibold text-stone-900">{a.name}</span>
                      <span className="block text-sm text-stone-600">{a.note}</span>
                    </span>
                    <span className="shrink-0 rounded-sm bg-maroon-50 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-maroon-800">
                      {a.role}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-2.5 text-xs leading-relaxed text-stone-600">
              Team accounts also seeded: <code className="text-stone-800">kc.abirin@</code>,{' '}
              <code className="text-stone-800">shirley.derong@</code>,{' '}
              <code className="text-stone-800">manuel.mabalod@</code>, and{' '}
              <code className="text-stone-800">christian.abao@gradepulse.edu.ph</code>.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
