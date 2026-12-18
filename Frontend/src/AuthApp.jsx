import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, Check, Clock3, LogOut, ShieldCheck } from 'lucide-react';
import { ManagerWorkspace } from './App.jsx';
import { ApiError, apiRequest, getData } from './api.js';

function messageFor(error) {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.';
  return error.requestId ? `${error.message} (Reference: ${error.requestId})` : error.message;
}

function formatDate(value, options = { month: 'short', day: 'numeric', year: 'numeric' }) {
  return new Intl.DateTimeFormat('en', { ...options, timeZone: 'UTC' }).format(new Date(value));
}

function statusLabel(status) {
  return {
    PENDING: 'Pending',
    APPROVED: 'Approved',
    REJECTED: 'Declined',
    CANCELLED: 'Cancelled',
  }[status] || status;
}

export default function AuthApp() {
  const [user, setUser] = useState(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionError, setSessionError] = useState('');

  useEffect(() => {
    let active = true;
    getData('/auth/me')
      .then((currentUser) => {
        if (active) setUser(currentUser);
      })
      .catch((error) => {
        if (!active) return;
        setUser(null);
        if (error.status !== 401) setSessionError(messageFor(error));
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => { active = false; };
  }, []);

  const signIn = async (credentials) => {
    const response = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });
    setUser(response.data);
    setSessionError('');
  };

  const changePassword = async (passwords) => {
    const response = await apiRequest('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(passwords),
    });
    setUser(response.data);
  };

  const signOut = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
      setUser(null);
      setSessionError('');
    } catch (error) {
      if (error.status === 401) {
        setUser(null);
        setSessionError('');
      } else {
        setSessionError(messageFor(error));
      }
    }
  };

  if (checkingSession) return <div className="auth-loading">Checking your sign-in…</div>;
  if (!user) return <LoginPage initialError={sessionError} onSignIn={signIn} />;
  if (user.mustChangePassword) {
    return <ChangePasswordPage user={user} onSubmit={changePassword} onSignOut={signOut} />;
  }
  if (user.role === 'EMPLOYEE') return <EmployeePortal user={user} onSignOut={signOut} />;
  return <ManagerWorkspace user={user} onSignOut={signOut} />;
}

function AuthCard({ eyebrow, title, description, children }) {
  return (
    <main className="auth-screen">
      <section className="auth-card">
        <div className="auth-card-mark"><ShieldCheck size={20} /></div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{description}</p>
        {children}
      </section>
    </main>
  );
}

function LoginPage({ initialError, onSignIn }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSignIn({ email, password });
    } catch (requestError) {
      setError(messageFor(requestError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard
      eyebrow="SMART ROSTER WORKSPACE"
      title="Sign in"
      description="Use the account details provided by your manager."
    >
      <form className="form-stack auth-form" onSubmit={submit}>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <label>Email address<input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        <button className="button button-primary auth-submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </AuthCard>
  );
}

function ChangePasswordPage({ user, onSubmit, onSignOut }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSubmit({ currentPassword, newPassword });
    } catch (requestError) {
      setError(messageFor(requestError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard
      eyebrow="SECURE YOUR ACCOUNT"
      title="Change your password"
      description={`Set a new password before continuing as ${user.email}. Use at least 12 characters.`}
    >
      <form className="form-stack auth-form" onSubmit={submit}>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <label>Temporary or current password<input type="password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label>
        <label>New password<input type="password" autoComplete="new-password" minLength="12" maxLength="128" required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label>
        <button className="button button-primary auth-submit" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</button>
        <button type="button" className="button button-quiet" onClick={onSignOut}>Sign out</button>
      </form>
    </AuthCard>
  );
}

function EmployeePortal({ user, onSignOut }) {
  const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [schedule, setSchedule] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [leaveForm, setLeaveForm] = useState({
    startDate: '',
    endDate: '',
    type: 'PLANNED',
    reason: '',
  });

  const loadPortal = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [assignments, ownLeaves, employeeProfile] = await Promise.all([
        getData(`/employee/schedule?year=${year}&month=${month}`),
        getData('/employee/leaves'),
        getData('/employee/profile'),
      ]);
      setSchedule(assignments);
      setLeaves(ownLeaves);
      setProfile(employeeProfile);
    } catch (requestError) {
      setError(messageFor(requestError));
    } finally {
      setLoading(false);
    }
  }, [year, month]);

  useEffect(() => { loadPortal(); }, [loadPortal]);

  const profileBrands = useMemo(() => {
    const brands = new Map();
    for (const assignment of profile?.assignments || []) {
      if (!brands.has(assignment.brand.id)) {
        brands.set(assignment.brand.id, { ...assignment.brand, processes: [] });
      }
      const brand = brands.get(assignment.brand.id);
      if (!brand.processes.some((process) => process.id === assignment.process.id)) {
        brand.processes.push(assignment.process);
      }
    }
    return [...brands.values()];
  }, [profile]);

  const shiftMonth = (amount) => {
    const next = new Date(Date.UTC(year, month - 1 + amount, 1));
    setYear(next.getUTCFullYear());
    setMonth(next.getUTCMonth() + 1);
  };

  const submitLeave = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await apiRequest('/employee/leaves', {
        method: 'POST',
        body: JSON.stringify(leaveForm),
      });
      setLeaveForm({ startDate: '', endDate: '', type: 'PLANNED', reason: '' });
      setSuccess('Your leave request was submitted for manager review.');
      await loadPortal();
    } catch (requestError) {
      setError(messageFor(requestError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="employee-portal">
      <header className="employee-portal-header">
        <div className="portal-brand"><span className="brand-mark"><CalendarDays size={18} /></span><span><strong>daybook</strong><small>EMPLOYEE PORTAL</small></span></div>
        <div className="portal-user"><span>{user.employee?.firstName} {user.employee?.lastName}</span><button className="button button-secondary button-small" onClick={onSignOut}><LogOut size={14} /> Sign out</button></div>
      </header>
      <div className="employee-portal-content">
        <div className="employee-welcome"><span className="eyebrow">YOUR WORKSPACE</span><h1>Hello, {user.employee?.firstName || 'there'}</h1><p>View your published work schedule and manage your leave requests.</p></div>
        {error && <div className="auth-error portal-message" role="alert">{error}</div>}
        {success && <div className="portal-success" role="status"><Check size={16} />{success}</div>}
        <section className="panel employee-self-profile">
          <div className="panel-heading"><div><h2>My work profile</h2><p>Your team and assigned work information.</p></div></div>
          {loading && !profile
            ? <div className="portal-empty">Loading your profile…</div>
            : profile && (
              <div className="self-profile-grid">
                <div className="self-profile-field"><span>Employee ID</span><strong>{profile.employeeCode}</strong></div>
                <div className="self-profile-field"><span>Pod assigned</span><strong>{profile.pod?.name || 'No pod assigned'}</strong></div>
                <div className="self-profile-field"><span>Weekly offs</span><strong>{profile.weeklyOffs.length ? profile.weeklyOffs.map((day) => weekdays[day]).join(', ') : 'Not set'}</strong></div>
                <div className="self-profile-field self-profile-assignments">
                  <span>Assigned brands and processes</span>
                  {profileBrands.length
                    ? profileBrands.map((brand) => (
                      <div className="self-profile-brand" key={brand.id}>
                        <strong>{brand.name}</strong>
                        <small>{brand.processes.map((process) => process.name).join(', ')}</small>
                      </div>
                    ))
                    : <strong>No brand or process assignments</strong>}
                </div>
              </div>
            )}
        </section>
        <section className="panel employee-schedule-panel">
          <div className="panel-heading">
            <div><h2>My schedule and tasks</h2><p>Only published work assignments are shown.</p></div>
            <div className="portal-month-controls">
              <button className="button button-secondary button-small" onClick={() => shiftMonth(-1)} aria-label="Previous month">Previous</button>
              <strong>{formatDate(new Date(Date.UTC(year, month - 1, 1)), { month: 'long', year: 'numeric' })}</strong>
              <button className="button button-secondary button-small" onClick={() => shiftMonth(1)} aria-label="Next month">Next</button>
            </div>
          </div>
          {loading ? <div className="portal-empty">Loading your schedule…</div> : schedule.length === 0 ? <div className="portal-empty">No published assignments for this month.</div> : (
            <div className="portal-assignment-list">
              {schedule.map((assignment) => (
                <article className="portal-assignment" key={assignment.id}>
                  <span className="portal-date">{formatDate(assignment.date, { month: 'short', day: 'numeric', weekday: 'short' })}</span>
                  <span className="portal-assignment-main"><strong>{assignment.brandProcess.brand.name}</strong><small>{assignment.brandProcess.process.name}</small></span>
                  <span className="portal-task"><Check size={14} /> Scheduled work</span>
                </article>
              ))}
            </div>
          )}
        </section>
        <div className="employee-portal-grid">
          <section className="panel">
            <div className="panel-heading"><div><h2>Request leave</h2><p>Your manager reviews every request.</p></div><Clock3 size={18} /></div>
            <form className="form-stack portal-leave-form" onSubmit={submitLeave}>
              <div className="form-grid"><label>Start date<input type="date" required value={leaveForm.startDate} onChange={(event) => setLeaveForm({ ...leaveForm, startDate: event.target.value })} /></label><label>End date<input type="date" required min={leaveForm.startDate || undefined} value={leaveForm.endDate} onChange={(event) => setLeaveForm({ ...leaveForm, endDate: event.target.value })} /></label></div>
              <label>Leave type<select value={leaveForm.type} onChange={(event) => setLeaveForm({ ...leaveForm, type: event.target.value })}><option value="PLANNED">Planned</option><option value="SICK">Sick</option><option value="OTHER">Other</option></select></label>
              <label>Note <span className="optional-label">Optional</span><textarea rows="3" maxLength="1000" value={leaveForm.reason} onChange={(event) => setLeaveForm({ ...leaveForm, reason: event.target.value })} /></label>
              <button className="button button-primary" disabled={busy}>{busy ? 'Submitting…' : 'Submit request'}</button>
            </form>
          </section>
          <section className="panel">
            <div className="panel-heading"><div><h2>My leave requests</h2><p>Requests and decisions from your manager.</p></div></div>
            {loading ? <div className="portal-empty">Loading your requests…</div> : leaves.length === 0 ? <div className="portal-empty">You have not submitted any leave requests.</div> : (
              <div className="portal-leave-list">
                {leaves.map((leave) => (
                  <article className="portal-leave" key={leave.id}>
                    <span>
                      <strong>{formatDate(leave.startDate)} – {formatDate(leave.endDate)}</strong>
                      <small>{leave.type.toLowerCase()}{leave.reason ? ` · ${leave.reason}` : ''}</small>
                      {leave.cancellationMessage && <small>Manager message: {leave.cancellationMessage}</small>}
                    </span>
                    <span className={`badge ${leave.status === 'APPROVED' ? 'badge-green' : leave.status === 'PENDING' ? 'badge-amber' : 'badge-neutral'}`}><span className="badge-dot" />{statusLabel(leave.status)}</span>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
