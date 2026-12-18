import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock3,
  Command,
  Download,
  Ellipsis,
  Filter,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { ApiError, apiRequest, getData, listQuery } from './api.js';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'roster', label: 'Roster planner', icon: CalendarDays },
  { id: 'team', label: 'Team directory', icon: Users },
  { id: 'availability', label: 'Availability', icon: Clock3 },
  { id: 'configuration', label: 'Configuration', icon: Settings2 },
];

function initials(firstName = '', lastName = '') {
  return `${firstName[0] || ''}${lastName[0] || ''}`.toUpperCase();
}

function fullName(person = {}) {
  return [person.firstName, person.lastName].filter(Boolean).join(' ') || 'Unknown employee';
}

function dateKey(value) {
  return new Date(value).toISOString().slice(0, 10);
}

function formatShortDate(value, options = { month: 'short', day: 'numeric' }) {
  return new Intl.DateTimeFormat('en', { ...options, timeZone: 'UTC' }).format(new Date(value));
}

function formatMonth(year, month) {
  return `${MONTHS[month - 1]} ${year}`;
}

function formatError(error) {
  if (error instanceof ApiError) {
    return error.requestId ? `${error.message} (Reference: ${error.requestId})` : error.message;
  }
  return 'Something went wrong. Please try again.';
}

function ErrorBanner({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div className="toast error-toast" role="alert">
      <CircleAlert size={18} />
      <span>{message}</span>
      <button className="icon-button" aria-label="Dismiss error" onClick={onDismiss}><X size={16} /></button>
    </div>
  );
}

function Loading({ label = 'Loading workspace' }) {
  return (
    <div className="loading-state">
      <LoaderCircle className="spin" size={24} />
      <span>{label}</span>
    </div>
  );
}

function Avatar({ employee, size = 'normal' }) {
  const colors = ['peach', 'lavender', 'mint', 'blue', 'rose'];
  const color = colors[(employee?.firstName || '').charCodeAt(0) % colors.length] || colors[0];
  return <span className={`avatar avatar-${color} avatar-${size}`}>{initials(employee?.firstName, employee?.lastName)}</span>;
}

function StatusBadge({ status }) {
  const values = {
    DRAFT: ['Draft', 'badge-neutral'],
    PUBLISHED: ['Published', 'badge-green'],
    PENDING: ['Pending', 'badge-amber'],
    APPROVED: ['Approved', 'badge-green'],
    REJECTED: ['Declined', 'badge-neutral'],
    CANCELLED: ['Cancelled', 'badge-neutral'],
  };
  const [label, className] = values[status] || [status, 'badge-neutral'];
  return <span className={`badge ${className}`}><span className="badge-dot" />{label}</span>;
}

export function ManagerWorkspace({ user, onSignOut }) {
  const today = new Date();
  const [activePage, setActivePage] = useState('overview');
  const [dashboard, setDashboard] = useState(null);
  const [rosters, setRosters] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [pods, setPods] = useState([]);
  const [brandProcesses, setBrandProcesses] = useState([]);
  const [teamAssignments, setTeamAssignments] = useState([]);
  const [brands, setBrands] = useState([]);
  const [processes, setProcesses] = useState([]);
  const [coverageRequirements, setCoverageRequirements] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [availability, setAvailability] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [selectedRosterId, setSelectedRosterId] = useState('');
  const [selectedRoster, setSelectedRoster] = useState(null);
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [rosterFilter, setRosterFilter] = useState('all');
  const [teamSearch, setTeamSearch] = useState('');
  const [teamStatus, setTeamStatus] = useState('ACTIVE');
  const [teamPod, setTeamPod] = useState('all');
  const [employeeModal, setEmployeeModal] = useState('');
  const [employeeForm, setEmployeeForm] = useState({
    id: '',
    employeeCode: '',
    firstName: '',
    lastName: '',
    email: '',
    timezone: 'Asia/Kolkata',
    podId: '',
  });
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [weeklyOffs, setWeeklyOffs] = useState([]);
  const [preferences, setPreferences] = useState([]);
  const [profileAssignmentId, setProfileAssignmentId] = useState('');
  const [podModal, setPodModal] = useState(false);
  const [podForm, setPodForm] = useState({ id: '', name: '', description: '', leadEmployeeId: '' });
  const [leaveFilter, setLeaveFilter] = useState('PENDING');
  const [loading, setLoading] = useState(true);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [busyAction, setBusyAction] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showEntryForm, setShowEntryForm] = useState(false);
  const [entryForm, setEntryForm] = useState({ date: '', employeeId: '', brandProcessId: '' });
  const [leaveForm, setLeaveForm] = useState({ employeeId: '', startDate: '', endDate: '', type: 'PLANNED', reason: '' });
  const [availabilityForm, setAvailabilityForm] = useState({ employeeId: '', date: '', status: 'UNAVAILABLE', note: '' });
  const [showLeaveForm, setShowLeaveForm] = useState(false);
  const [leaveCancellation, setLeaveCancellation] = useState(null);
  const [showAvailabilityForm, setShowAvailabilityForm] = useState(false);
  const [temporaryCredential, setTemporaryCredential] = useState(null);
  const [configurationForm, setConfigurationForm] = useState('');
  const [brandForm, setBrandForm] = useState({ name: '', description: '' });
  const [processForm, setProcessForm] = useState({ name: '', code: '', description: '' });
  const [brandProcessForm, setBrandProcessForm] = useState({
    brandId: '',
    processId: '',
    calendarType: 'SUNDAYS_AND_HOLIDAYS_OFF',
    worksOnSunday: false,
    worksOnHoliday: false,
  });
  const [coverageForm, setCoverageForm] = useState({
    brandProcessId: '',
    dayOfWeek: '',
    minimumStaff: '1',
    effectiveFrom: '',
    effectiveTo: '',
  });
  const [assignmentForm, setAssignmentForm] = useState({ employeeId: '', brandProcessId: '' });

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [summary, rosterPage, employeePage, podPage, brandProcessPage, leavePage, availabilityPage, brandPage, processPage, coveragePage, assignmentPage, accountPage] = await Promise.all([
        getData('/summary'),
        getData(`/rosters${listQuery()}`),
        getData(`/employees${listQuery()}`),
        getData(`/pods${listQuery()}`),
        getData(`/brand-processes${listQuery()}`),
        getData(`/leaves${listQuery()}`),
        getData(`/availability${listQuery()}`),
        getData(`/brands${listQuery()}`),
        getData(`/processes${listQuery()}`),
        getData(`/coverage-requirements${listQuery()}`),
        getData(`/assignments${listQuery()}`),
        getData('/auth/users'),
      ]);
      setDashboard(summary);
      setRosters(rosterPage);
      setEmployees(employeePage);
      setPods(podPage);
      setBrandProcesses(brandProcessPage);
      setBrands(brandPage);
      setProcesses(processPage);
      setCoverageRequirements(coveragePage);
      setTeamAssignments(assignmentPage);
      setLeaves(leavePage);
      setAvailability(availabilityPage);
      setAccounts(accountPage);
      setSelectedRosterId((current) => current || summary.currentMonthRoster?.id || rosterPage[0]?.id || '');
    } catch (requestError) {
      setError(formatError(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRoster = useCallback(async (rosterId) => {
    if (!rosterId) {
      setSelectedRoster(null);
      return;
    }
    setRosterLoading(true);
    try {
      setSelectedRoster(await getData(`/rosters/${encodeURIComponent(rosterId)}`));
    } catch (requestError) {
      setError(formatError(requestError));
      setSelectedRoster(null);
    } finally {
      setRosterLoading(false);
    }
  }, []);

  useEffect(() => { loadWorkspace(); }, [loadWorkspace]);
  useEffect(() => { loadRoster(selectedRosterId); }, [loadRoster, selectedRosterId]);

  const reload = async (message) => {
    if (message) setSuccess(message);
    await loadWorkspace();
    if (selectedRosterId) await loadRoster(selectedRosterId);
  };

  const manageEmployeeAccount = async (employee) => {
    const account = accounts.find((item) => item.employee?.id === employee.id);
    await runAction(
      `account-${employee.id}`,
      async () => {
        const result = await apiRequest(
          account ? `/auth/users/${encodeURIComponent(account.id)}/reset-password` : '/auth/users',
          {
            method: 'POST',
            ...(account ? {} : { body: JSON.stringify({ employeeId: employee.id }) }),
          },
        );
        setTemporaryCredential({
          email: result.data.user.email,
          password: result.data.temporaryPassword,
        });
      },
      account ? 'Temporary password generated.' : 'Employee login created.',
    );
  };

  const runAction = async (key, action, successMessage) => {
    setBusyAction(key);
    setError('');
    setSuccess('');
    try {
      await action();
      await reload(successMessage);
    } catch (requestError) {
      setError(formatError(requestError));
    } finally {
      setBusyAction('');
    }
  };

  const openCreateEmployee = () => {
    setEmployeeForm({
      id: '',
      employeeCode: '',
      firstName: '',
      lastName: '',
      email: '',
      timezone: 'Asia/Kolkata',
      podId: '',
      status: 'ACTIVE',
    });
    setEmployeeModal('create');
  };

  const openEditEmployee = (employee) => {
    setEmployeeForm({
      id: employee.id,
      employeeCode: employee.employeeCode,
      firstName: employee.firstName,
      lastName: employee.lastName,
      email: employee.email,
      timezone: employee.timezone || 'Asia/Kolkata',
      podId: employee.pod?.id || '',
      status: employee.status,
    });
    setEmployeeModal('edit');
  };

  const openEmployeeProfile = async (employee) => {
    setEmployeeModal('profile');
    setSelectedEmployee(null);
    try {
      const [detail, offs, prefResult] = await Promise.all([
        getData(`/employees/${employee.id}`),
        getData(`/employees/${employee.id}/weekly-offs`),
        getData(`/employees/${employee.id}/preferences`),
      ]);
      setSelectedEmployee(detail);
      setWeeklyOffs(offs.map((item) => item.dayOfWeek));
      setPreferences(prefResult.map((item) => ({
        dayOfWeek: item.dayOfWeek,
        preference: item.preference,
        note: item.note || '',
      })));
      setProfileAssignmentId(detail.assignments?.[0]?.brandProcessId || brandProcesses[0]?.id || '');
    } catch (requestError) {
      setEmployeeModal('');
      setError(formatError(requestError));
    }
  };

  const submitEmployee = async (event) => {
    event.preventDefault();
    const payload = {
      employeeCode: employeeForm.employeeCode,
      firstName: employeeForm.firstName,
      lastName: employeeForm.lastName,
      email: employeeForm.email,
      timezone: employeeForm.timezone,
      podId: employeeForm.podId || null,
      ...(employeeModal === 'edit' ? { status: employeeForm.status } : {}),
    };
    await runAction(
      'employee',
      () => apiRequest(
        employeeModal === 'edit'
          ? `/employees/${employeeForm.id}`
          : '/employees',
        {
          method: employeeModal === 'edit' ? 'PATCH' : 'POST',
          body: JSON.stringify(payload),
        },
      ),
      employeeModal === 'edit' ? 'Employee details updated.' : 'Employee added.',
    );
    setEmployeeModal('');
  };

  const deactivateEmployee = async (employee) => {
    if (!window.confirm(`Deactivate ${fullName(employee)}? This revokes their login and removes them from future scheduling.`)) return;
    await runAction(
      `employee-status-${employee.id}`,
      () => apiRequest(`/employees/${employee.id}`, { method: 'DELETE' }),
      'Employee deactivated.',
    );
    setEmployeeModal('');
  };

  const reactivateEmployee = async (employee) => {
    await runAction(
      `employee-status-${employee.id}`,
      () => apiRequest(`/employees/${employee.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'ACTIVE' }),
      }),
      'Employee reactivated.',
    );
    setEmployeeModal('');
  };

  const saveEmployeeSchedule = async () => {
    await runAction(
      'employee-schedule',
      async () => {
        await apiRequest(`/employees/${selectedEmployee.id}/weekly-offs`, {
          method: 'PUT',
          body: JSON.stringify({ daysOfWeek: weeklyOffs }),
        });
        await apiRequest(`/employees/${selectedEmployee.id}/preferences`, {
          method: 'PUT',
          body: JSON.stringify({ preferences }),
        });
      },
      'Weekly offs and preferences updated.',
    );
  };

  const addProfileAssignment = async () => {
    if (!profileAssignmentId) return;
    await runAction(
      'profile-assignment',
      () => apiRequest('/assignments', {
        method: 'POST',
        body: JSON.stringify({
          employeeId: selectedEmployee.id,
          brandProcessId: profileAssignmentId,
        }),
      }),
      'Brand and process assignment added.',
    );
    await openEmployeeProfile(selectedEmployee);
  };

  const removeProfileAssignment = async (assignment) => {
    await runAction(
      `profile-assignment-${assignment.id}`,
      () => apiRequest(`/assignments/${assignment.id}`, { method: 'DELETE' }),
      'Brand and process assignment removed.',
    );
    await openEmployeeProfile(selectedEmployee);
  };

  const openPodModal = () => {
    setPodForm({ id: '', name: '', description: '', leadEmployeeId: '' });
    setPodModal(true);
  };

  const submitPod = async (event) => {
    event.preventDefault();
    await runAction(
      'pod',
      () => apiRequest(podForm.id ? `/pods/${podForm.id}` : '/pods', {
        method: podForm.id ? 'PATCH' : 'POST',
        body: JSON.stringify({
          name: podForm.name,
          description: podForm.description || null,
          leadEmployeeId: podForm.leadEmployeeId || null,
        }),
      }),
      podForm.id ? 'Pod updated.' : 'Pod added.',
    );
    setPodForm({ id: '', name: '', description: '', leadEmployeeId: '' });
    setPodModal(false);
  };

  const deletePod = async (pod) => {
    if (!window.confirm(`Delete ${pod.name}? Employees will become unassigned.`)) return;
    await runAction(
      `pod-${pod.id}`,
      () => apiRequest(`/pods/${pod.id}`, { method: 'DELETE' }),
      'Pod deleted.',
    );
  };

  const generateRoster = async () => {
    setBusyAction('generate');
    setError('');
    setSuccess('');
    try {
      const result = await apiRequest('/rosters/generate', {
        method: 'POST',
        body: JSON.stringify({ year, month }),
      });
      setRosters((current) => [result.data.roster, ...current]);
      setSelectedRosterId(result.data.roster.id);
      setDashboard((current) => ({
        ...current,
        currentMonthRoster: {
          ...result.data.roster,
          _count: {
            entries: result.data.roster.entries.length,
            conflicts: result.data.roster.conflicts.length,
          },
        },
      }));
      setSuccess(`Draft roster created for ${formatMonth(year, month)}.`);
    } catch (requestError) {
      setError(formatError(requestError));
    } finally {
      setBusyAction('');
    }
  };

  const validateRoster = () => runAction(
    'validate',
    () => apiRequest(`/rosters/${selectedRoster.id}/validate`, { method: 'POST' }),
    'Roster validation is up to date.',
  );

  const publishRoster = () => runAction(
    'publish',
    () => apiRequest(`/rosters/${selectedRoster.id}/publish`, { method: 'POST' }),
    'Roster published successfully.',
  );

  const submitEntry = async (event, confirmConflicts = false) => {
    event?.preventDefault();
    if (!selectedRoster) return;
    setBusyAction('entry');
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/rosters/${selectedRoster.id}/entries`, {
        method: 'POST',
        body: JSON.stringify({ ...entryForm, confirmConflicts }),
      });
      setShowEntryForm(false);
      setEntryForm({ date: '', employeeId: '', brandProcessId: '' });
      await reload('Assignment added to the draft.');
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.code === 'MANUAL_EDIT_HAS_HARD_CONFLICTS') {
        const conflictCount = requestError.details?.newConflicts?.length || 0;
        if (window.confirm(`This assignment introduces ${conflictCount} hard conflict(s). Add it anyway?`)) {
          await submitEntry(null, true);
        }
      } else {
        setError(formatError(requestError));
      }
    } finally {
      setBusyAction('');
    }
  };

  const removeEntry = async (entry) => {
    if (!window.confirm(`Remove ${fullName(entry.employee)} from ${entry.brandProcess.brand.name} on ${formatShortDate(entry.date)}?`)) return;
    const request = (confirmConflicts) => apiRequest(
      `/rosters/${selectedRoster.id}/entries/${entry.id}${confirmConflicts ? '?confirmConflicts=true' : ''}`,
      { method: 'DELETE' },
    );
    setBusyAction(entry.id);
    setError('');
    try {
      await request(false);
      await reload('Assignment removed.');
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.code === 'MANUAL_EDIT_HAS_HARD_CONFLICTS') {
        const conflictCount = requestError.details?.newConflicts?.length || 0;
        if (window.confirm(`Removing this assignment creates or worsens ${conflictCount} hard conflict(s). Remove it anyway?`)) {
          try {
            await request(true);
            await reload('Assignment removed with confirmed conflicts.');
          } catch (confirmedError) {
            setError(formatError(confirmedError));
          }
        }
      } else {
        setError(formatError(requestError));
      }
    } finally {
      setBusyAction('');
    }
  };

  const submitLeave = async (event) => {
    event.preventDefault();
    await runAction('leave', async () => {
      await apiRequest('/leaves', {
        method: 'POST',
        body: JSON.stringify(leaveForm),
      });
      setShowLeaveForm(false);
      setLeaveForm({ employeeId: '', startDate: '', endDate: '', type: 'PLANNED', reason: '' });
    }, 'Leave request submitted.');
  };

  const submitAvailability = async (event) => {
    event.preventDefault();
    await runAction('availability', async () => {
      await apiRequest('/availability', {
        method: 'POST',
        body: JSON.stringify(availabilityForm),
      });
      setShowAvailabilityForm(false);
      setAvailabilityForm({ employeeId: '', date: '', status: 'UNAVAILABLE', note: '' });
    }, 'Availability updated.');
  };

  const submitConfiguration = async (event) => {
    event.preventDefault();
    setBusyAction('configuration');
    setError('');
    setSuccess('');
    try {
      let path;
      let payload;
      if (configurationForm === 'brand') {
        path = '/brands';
        payload = {
          ...brandForm,
          slug: brandForm.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
        };
      } else if (configurationForm === 'process') {
        path = '/processes';
        payload = { ...processForm, code: processForm.code.trim().toUpperCase() };
      } else if (configurationForm === 'brandProcess') {
        path = '/brand-processes';
        payload = brandProcessForm;
      } else if (configurationForm === 'assignment') {
        path = '/assignments';
        payload = assignmentForm;
      } else {
        path = '/coverage-requirements';
        payload = {
          brandProcessId: coverageForm.brandProcessId,
          dayOfWeek: coverageForm.dayOfWeek === '' ? null : Number(coverageForm.dayOfWeek),
          minimumStaff: Number(coverageForm.minimumStaff),
          ...(coverageForm.effectiveFrom ? { effectiveFrom: coverageForm.effectiveFrom } : {}),
          ...(coverageForm.effectiveTo ? { effectiveTo: coverageForm.effectiveTo } : {}),
        };
      }
      const response = await apiRequest(path, { method: 'POST', body: JSON.stringify(payload) });
      if (configurationForm === 'brand') {
        setBrands((current) => [...current, response.data].sort((left, right) => left.name.localeCompare(right.name)));
      } else if (configurationForm === 'process') {
        setProcesses((current) => [...current, response.data].sort((left, right) => left.name.localeCompare(right.name)));
      } else if (configurationForm === 'brandProcess') {
        setBrandProcesses((current) => [...current, response.data.brandProcess || response.data].sort((left, right) =>
          `${left.brand?.name || ''}${left.process?.name || ''}`.localeCompare(`${right.brand?.name || ''}${right.process?.name || ''}`),
        ));
      } else if (configurationForm === 'assignment') {
        const assignment = response.data.assignment || response.data;
        setTeamAssignments((current) => [...current, assignment]);
        setBrandProcesses((current) => current.map((item) => (
          item.id === assignment.brandProcessId
            ? { ...item, _count: { ...item._count, assignments: (item._count?.assignments || 0) + 1 } }
            : item
        )));
      } else if (configurationForm === 'coverage') {
        setCoverageRequirements((current) => [...current, response.data.coverageRequirement || response.data]);
      }
      setSuccess(configurationForm === 'assignment'
        ? 'Team assignment saved. Generate a new roster version to apply it.'
        : 'Configuration saved. Generate a new roster version to apply changes.');
      setConfigurationForm('');
      setBrandForm({ name: '', description: '' });
      setProcessForm({ name: '', code: '', description: '' });
    } catch (requestError) {
      setError(formatError(requestError));
    } finally {
      setBusyAction('');
    }
  };

  const removeTeamAssignment = (assignment) => {
    if (!window.confirm(
      `Remove ${fullName(assignment.employee)} from ${assignment.brandProcess.brand.name} · ${assignment.brandProcess.process.name}? Saved rosters will be revalidated.`,
    )) return;
    return runAction(
      `remove-assignment-${assignment.id}`,
      () => apiRequest(`/assignments/${assignment.id}`, { method: 'DELETE' }),
      'Team assignment removed and saved rosters revalidated.',
    );
  };

  const reviewLeave = (leaveId, status) => runAction(
    `review-${leaveId}`,
    () => apiRequest(`/leaves/${leaveId}/review`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
    `Leave request ${status.toLowerCase()}.`,
  );

  const submitLeaveCancellation = (event) => {
    event.preventDefault();
    const { leave, message } = leaveCancellation;
    return runAction(
      `cancel-leave-${leave.id}`,
      async () => {
        await apiRequest(`/leaves/${leave.id}/cancel`, {
          method: 'PATCH',
          body: JSON.stringify({ message: message.trim() || null }),
        });
        setLeaveCancellation(null);
      },
      'Approved leave cancelled and saved rosters revalidated.',
    );
  };

  const visibleRosters = useMemo(() => rosters.filter((roster) => (
    rosterFilter === 'all' || roster.status === rosterFilter
  )), [rosters, rosterFilter]);
  const filteredEmployees = useMemo(() => {
    const search = teamSearch.trim().toLowerCase();
    return employees.filter((employee) => (
      (teamStatus === 'all' || employee.status === teamStatus)
      && (teamPod === 'all' || (teamPod === 'unassigned' ? !employee.pod : employee.pod?.id === teamPod))
      && (!search || `${fullName(employee)} ${employee.email} ${employee.employeeCode}`.toLowerCase().includes(search))
    ));
  }, [employees, teamSearch, teamStatus, teamPod]);
  const filteredLeaves = useMemo(() => (
    leaveFilter === 'all' ? leaves : leaves.filter((leave) => leave.status === leaveFilter)
  ), [leaves, leaveFilter]);
  const pendingLeaves = leaves.filter((leave) => leave.status === 'PENDING');
  const totalConflicts = selectedRoster?.conflicts?.length || 0;
  const errorsCount = selectedRoster?.conflicts?.filter((conflict) => conflict.severity === 'ERROR').length || 0;

  if (loading && !dashboard) return <Loading />;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup">
          <div className="brand-mark"><Command size={18} strokeWidth={2.5} /></div>
          <div><strong>daybook</strong><span>ROSTER STUDIO</span></div>
        </div>

        <div className="workspace-switcher">
          <span className="workspace-avatar">R</span>
          <span className="workspace-name"><strong>Roster workspace</strong><small>Operations team</small></span>
          <ChevronDown size={16} />
        </div>

        <div className="nav-section-label">WORKSPACE</div>
        <nav className="main-nav" aria-label="Main navigation">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
            <button key={id} className={`nav-item ${activePage === id ? 'active' : ''}`} onClick={() => setActivePage(id)}>
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>
              {id === 'availability' && pendingLeaves.length > 0 && <span className="nav-count">{pendingLeaves.length}</span>}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="help-card">
            <div className="help-icon"><Sparkles size={16} /></div>
            <strong>Smart scheduling</strong>
            <p>Let the planner balance coverage across your team.</p>
            <button onClick={() => setActivePage('roster')}>Explore planner <ArrowRight size={14} /></button>
          </div>
          <button className="nav-item muted-nav" onClick={() => setActivePage('configuration')}><Settings2 size={18} /><span>Workspace settings</span></button>
          <div className="profile-row">
            <span className="profile-avatar">M</span>
            <span className="profile-copy"><strong>{user.email}</strong><small>Manager</small></span>
            <button className="icon-button" aria-label="Sign out" title="Sign out" onClick={onSignOut}><LogOut size={17} /></button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14} /><strong>{NAV_ITEMS.find((item) => item.id === activePage)?.label}</strong></div>
          <div className="topbar-actions">
            <span className="today-label"><span className="live-dot" /> Today, {formatShortDate(today, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
            <button className="icon-button notification-button" aria-label="Notifications" onClick={() => setActivePage('availability')}>
              <Bell size={18} />{pendingLeaves.length > 0 && <i />}
            </button>
            <span className="topbar-divider" />
            <span className="topbar-user">{user.email.slice(0, 2).toUpperCase()}</span>
          </div>
        </header>

        <div className="page-content">
          <ErrorBanner message={error} onDismiss={() => setError('')} />
          {success && <div className="toast success-toast" role="status"><Check size={17} /><span>{success}</span><button className="icon-button" aria-label="Dismiss message" onClick={() => setSuccess('')}><X size={15} /></button></div>}
          {activePage === 'overview' && (
            <OverviewPage
              dashboard={dashboard}
              rosters={rosters}
              roster={selectedRoster}
              leaves={pendingLeaves}
              employees={employees}
              brandProcessCount={brandProcesses.length}
              availability={availability}
              busyAction={busyAction}
              onGenerate={() => setActivePage('roster')}
              onNavigate={setActivePage}
              onSelectRoster={(id) => { setSelectedRosterId(id); setActivePage('roster'); }}
              onReview={reviewLeave}
            />
          )}
          {activePage === 'roster' && (
            <RosterPage
              rosters={visibleRosters}
              allRosters={rosters}
              filter={rosterFilter}
              onFilter={setRosterFilter}
              selectedRosterId={selectedRosterId}
              onSelectRoster={setSelectedRosterId}
              roster={selectedRoster}
              rosterLoading={rosterLoading}
              employees={employees}
              brandProcesses={brandProcesses}
              year={year}
              month={month}
              onYear={setYear}
              onMonth={setMonth}
              busyAction={busyAction}
              errorsCount={errorsCount}
              totalConflicts={totalConflicts}
              onGenerate={generateRoster}
              onValidate={validateRoster}
              onPublish={publishRoster}
              onAddEntry={() => setShowEntryForm(true)}
              onRemoveEntry={removeEntry}
            />
          )}
          {activePage === 'team' && (
            <TeamPage
              employees={filteredEmployees}
              allEmployees={employees}
              pods={pods}
              search={teamSearch}
              onSearch={setTeamSearch}
              statusFilter={teamStatus}
              onStatusFilter={setTeamStatus}
              podFilter={teamPod}
              onPodFilter={setTeamPod}
              activeCount={employees.length}
              brandProcesses={brandProcesses}
              accounts={accounts}
              busyAction={busyAction}
              onManageAccount={manageEmployeeAccount}
              onNavigate={setActivePage}
              onCreateEmployee={openCreateEmployee}
              onOpenProfile={openEmployeeProfile}
              onEditEmployee={openEditEmployee}
              onManagePods={openPodModal}
            />
          )}
          {activePage === 'availability' && (
            <AvailabilityPage
              leaves={filteredLeaves}
              allLeaves={leaves}
              filter={leaveFilter}
              onFilter={setLeaveFilter}
              availability={availability}
              employees={employees}
              busyAction={busyAction}
              onNewLeave={() => setShowLeaveForm(true)}
              onNewAvailability={() => setShowAvailabilityForm(true)}
              onReview={reviewLeave}
              onCancelApproved={(leave) => setLeaveCancellation({ leave, message: '' })}
            />
          )}
          {activePage === 'configuration' && (
            <ConfigurationPage
              brands={brands}
              processes={processes}
              brandProcesses={brandProcesses}
              coverageRequirements={coverageRequirements}
              assignments={teamAssignments}
              employees={employees}
              onCreate={(type) => {
                if (type === 'brandProcess') {
                  setBrandProcessForm((current) => ({ ...current, brandId: brands[0]?.id || '', processId: processes[0]?.id || '' }));
                }
                if (type === 'coverage') {
                  setCoverageForm((current) => ({ ...current, brandProcessId: brandProcesses[0]?.id || '' }));
                }
                if (type === 'assignment') {
                  setAssignmentForm({
                    employeeId: employees[0]?.id || '',
                    brandProcessId: brandProcesses[0]?.id || '',
                  });
                }
                setConfigurationForm(type);
              }}
              onRemoveAssignment={removeTeamAssignment}
              busyAction={busyAction}
            />
          )}
        </div>
      </main>

      {showEntryForm && (
        <Modal title="Add roster assignment" onClose={() => setShowEntryForm(false)}>
          <form className="form-stack" onSubmit={submitEntry}>
            <label>Work date<input type="date" required min={`${selectedRoster?.year}-${String(selectedRoster?.month).padStart(2, '0')}-01`} max={`${selectedRoster?.year}-${String(selectedRoster?.month).padStart(2, '0')}-${new Date(selectedRoster?.year, selectedRoster?.month || 1, 0).getDate()}`} value={entryForm.date} onChange={(event) => setEntryForm({ ...entryForm, date: event.target.value })} /></label>
            <label>Team member<select required value={entryForm.employeeId} onChange={(event) => setEntryForm({ ...entryForm, employeeId: event.target.value })}><option value="">Select an employee</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{fullName(employee)}</option>)}</select></label>
            <label>Brand · process<select required value={entryForm.brandProcessId} onChange={(event) => setEntryForm({ ...entryForm, brandProcessId: event.target.value })}><option value="">Select a workstream</option>{brandProcesses.map((item) => <option key={item.id} value={item.id}>{item.brand.name} · {item.process.name}</option>)}</select></label>
            <div className="form-note"><CircleAlert size={15} /> Assignments are checked against availability and coverage rules.</div>
            <div className="modal-actions"><button type="button" className="button button-quiet" onClick={() => setShowEntryForm(false)}>Cancel</button><button className="button button-primary" disabled={busyAction === 'entry'}>{busyAction === 'entry' ? 'Adding…' : 'Add assignment'}</button></div>
          </form>
        </Modal>
      )}

      {showLeaveForm && (
        <Modal title="Request time off" onClose={() => setShowLeaveForm(false)}>
          <form className="form-stack" onSubmit={submitLeave}>
            <label>Team member<select required value={leaveForm.employeeId} onChange={(event) => setLeaveForm({ ...leaveForm, employeeId: event.target.value })}><option value="">Select an employee</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{fullName(employee)}</option>)}</select></label>
            <div className="form-grid"><label>Start date<input type="date" required value={leaveForm.startDate} onChange={(event) => setLeaveForm({ ...leaveForm, startDate: event.target.value })} /></label><label>End date<input type="date" required min={leaveForm.startDate} value={leaveForm.endDate} onChange={(event) => setLeaveForm({ ...leaveForm, endDate: event.target.value })} /></label></div>
            <label>Leave type<select value={leaveForm.type} onChange={(event) => setLeaveForm({ ...leaveForm, type: event.target.value })}><option value="PLANNED">Planned</option><option value="SICK">Sick</option><option value="OTHER">Other</option></select></label>
            <label>Note <span className="optional-label">Optional</span><textarea rows="3" maxLength="1000" value={leaveForm.reason} onChange={(event) => setLeaveForm({ ...leaveForm, reason: event.target.value })} /></label>
            <div className="modal-actions"><button type="button" className="button button-quiet" onClick={() => setShowLeaveForm(false)}>Cancel</button><button className="button button-primary" disabled={busyAction === 'leave'}>{busyAction === 'leave' ? 'Submitting…' : 'Submit request'}</button></div>
          </form>
        </Modal>
      )}

      {leaveCancellation && (
        <Modal title="Cancel approved leave" onClose={() => setLeaveCancellation(null)}>
          <form className="form-stack" onSubmit={submitLeaveCancellation}>
            <p>
              Cancel {fullName(leaveCancellation.leave.employee)}’s approved leave from{' '}
              {formatShortDate(leaveCancellation.leave.startDate)} to{' '}
              {formatShortDate(leaveCancellation.leave.endDate)}?
            </p>
            <label>
              Message for employee <span className="optional-label">Optional</span>
              <textarea
                rows="3"
                maxLength="1000"
                value={leaveCancellation.message}
                onChange={(event) => setLeaveCancellation({
                  ...leaveCancellation,
                  message: event.target.value,
                })}
              />
            </label>
            <div className="modal-actions">
              <button type="button" className="button button-quiet" onClick={() => setLeaveCancellation(null)}>Keep leave approved</button>
              <button className="button button-primary" disabled={busyAction === `cancel-leave-${leaveCancellation.leave.id}`}>
                {busyAction === `cancel-leave-${leaveCancellation.leave.id}` ? 'Cancelling…' : 'Cancel approved leave'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showAvailabilityForm && (
        <Modal title="Set availability" onClose={() => setShowAvailabilityForm(false)}>
          <form className="form-stack" onSubmit={submitAvailability}>
            <label>Team member<select required value={availabilityForm.employeeId} onChange={(event) => setAvailabilityForm({ ...availabilityForm, employeeId: event.target.value })}><option value="">Select an employee</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{fullName(employee)}</option>)}</select></label>
            <label>Date<input type="date" required value={availabilityForm.date} onChange={(event) => setAvailabilityForm({ ...availabilityForm, date: event.target.value })} /></label>
            <label>Availability<select value={availabilityForm.status} onChange={(event) => setAvailabilityForm({ ...availabilityForm, status: event.target.value })}><option value="UNAVAILABLE">Unavailable</option><option value="COMP_OFF">Compensatory off</option><option value="AVAILABLE">Available</option></select></label>
            <label>Note <span className="optional-label">Optional</span><textarea rows="2" maxLength="500" value={availabilityForm.note} onChange={(event) => setAvailabilityForm({ ...availabilityForm, note: event.target.value })} /></label>
            <div className="modal-actions"><button type="button" className="button button-quiet" onClick={() => setShowAvailabilityForm(false)}>Cancel</button><button className="button button-primary" disabled={busyAction === 'availability'}>{busyAction === 'availability' ? 'Saving…' : 'Save availability'}</button></div>
          </form>
        </Modal>
      )}

      {(employeeModal === 'create' || employeeModal === 'edit') && (
        <Modal title={employeeModal === 'create' ? 'Add employee' : 'Edit employee'} onClose={() => setEmployeeModal('')}>
          <form className="form-stack" onSubmit={submitEmployee}>
            <div className="form-grid">
              <label>First name<input required maxLength="80" value={employeeForm.firstName} onChange={(event) => setEmployeeForm({ ...employeeForm, firstName: event.target.value })} /></label>
              <label>Last name<input required maxLength="80" value={employeeForm.lastName} onChange={(event) => setEmployeeForm({ ...employeeForm, lastName: event.target.value })} /></label>
            </div>
            <div className="form-grid">
              <label>Employee code<input required maxLength="32" value={employeeForm.employeeCode} onChange={(event) => setEmployeeForm({ ...employeeForm, employeeCode: event.target.value })} /></label>
              <label>Timezone<input required maxLength="64" value={employeeForm.timezone} onChange={(event) => setEmployeeForm({ ...employeeForm, timezone: event.target.value })} /></label>
            </div>
            <label>Work email<input type="email" required maxLength="254" value={employeeForm.email} onChange={(event) => setEmployeeForm({ ...employeeForm, email: event.target.value })} /></label>
            <label>Pod<select value={employeeForm.podId} onChange={(event) => setEmployeeForm({ ...employeeForm, podId: event.target.value })}><option value="">Unassigned</option>{pods.map((pod) => <option key={pod.id} value={pod.id}>{pod.name}</option>)}</select></label>
            {employeeModal === 'edit' && (
              <label>Status<select value={employeeForm.status} onChange={(event) => setEmployeeForm({ ...employeeForm, status: event.target.value })}><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select></label>
            )}
            <div className="modal-actions"><button type="button" className="button button-quiet" onClick={() => setEmployeeModal('')}>Cancel</button><button className="button button-primary" disabled={busyAction === 'employee'}>{busyAction === 'employee' ? 'Saving…' : 'Save employee'}</button></div>
          </form>
        </Modal>
      )}

      {employeeModal === 'profile' && (
        <Modal title={selectedEmployee ? `${fullName(selectedEmployee)} profile` : 'Loading employee profile'} onClose={() => setEmployeeModal('')}>
          {!selectedEmployee
            ? <Loading label="Loading employee data" />
            : (
              <div className="employee-profile">
                <div className="profile-summary">
                  <Avatar employee={selectedEmployee} />
                  <div><strong>{fullName(selectedEmployee)}</strong><small>{selectedEmployee.employeeCode} · {selectedEmployee.email}</small></div>
                  <span className={`table-status ${selectedEmployee.status === 'INACTIVE' ? 'table-status-inactive' : ''}`}><i /> {selectedEmployee.status}</span>
                </div>
                <div className="form-grid profile-actions">
                  <button className="button button-secondary" onClick={() => openEditEmployee(selectedEmployee)}>Edit details</button>
                  {selectedEmployee.status === 'ACTIVE'
                    ? <button className="button button-danger" onClick={() => deactivateEmployee(selectedEmployee)}>Deactivate</button>
                    : <button className="button button-primary" onClick={() => reactivateEmployee(selectedEmployee)}>Reactivate</button>}
                </div>

                <div className="profile-section">
                  <h3>Pod and assignment</h3>
                  <p>{selectedEmployee.pod?.name || 'No pod assigned'} · {selectedEmployee.timezone}</p>
                  <div className="profile-assignment-list">
                    {selectedEmployee.assignments?.map((assignment) => (
                      <div className="profile-assignment-row" key={assignment.id}>
                        <span><strong>{assignment.brandProcess.brand.name}</strong><small>{assignment.brandProcess.process.name}</small></span>
                        <button className="icon-button" aria-label="Remove assignment" onClick={() => removeProfileAssignment(assignment)}><X size={14} /></button>
                      </div>
                    ))}
                    {!selectedEmployee.assignments?.length && <span className="muted-text">No brand/process assignments</span>}
                  </div>
                  <div className="form-grid">
                    <select aria-label="Add brand and process" value={profileAssignmentId} onChange={(event) => setProfileAssignmentId(event.target.value)}>
                      <option value="">Select workstream</option>
                      {brandProcesses.map((item) => <option key={item.id} value={item.id}>{item.brand.name} · {item.process.name}</option>)}
                    </select>
                    <button className="button button-secondary" disabled={!profileAssignmentId || busyAction === 'profile-assignment'} onClick={addProfileAssignment}>Add assignment</button>
                  </div>
                </div>

                <div className="profile-section">
                  <h3>Weekly off</h3>
                  <div className="weekday-checks">
                    {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((day, index) => (
                      <label key={day}><input type="checkbox" checked={weeklyOffs.includes(index)} onChange={(event) => setWeeklyOffs((current) => event.target.checked ? [...new Set([...current, index])] : current.filter((dayIndex) => dayIndex !== index))} /> {day}</label>
                    ))}
                  </div>
                </div>

                <div className="profile-section">
                  <h3>Scheduling preferences</h3>
                  {preferences.map((preference, index) => (
                    <div className="form-grid preference-row" key={`${preference.dayOfWeek}-${preference.preference}-${index}`}>
                      <select value={preference.dayOfWeek} onChange={(event) => setPreferences((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, dayOfWeek: Number(event.target.value) } : item))}>
                        {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((day, dayIndex) => <option key={day} value={dayIndex}>{day}</option>)}
                      </select>
                      <select value={preference.preference} onChange={(event) => setPreferences((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, preference: event.target.value } : item))}>
                        <option value="PREFERRED_WEEKLY_OFF">Preferred weekly off</option>
                        <option value="PREFERRED_WORKING_DAY">Preferred working day</option>
                      </select>
                      <button className="icon-button" aria-label="Remove preference" onClick={() => setPreferences((current) => current.filter((_, itemIndex) => itemIndex !== index))}><X size={14} /></button>
                    </div>
                  ))}
                  {preferences.length < 14 && (
                    <button className="button button-secondary button-small" onClick={() => setPreferences((current) => [...current, { dayOfWeek: 1, preference: 'PREFERRED_WORKING_DAY', note: '' }])}><Plus size={14} /> Add preference</button>
                  )}
                </div>

                <div className="modal-actions">
                  <button className="button button-quiet" onClick={() => setEmployeeModal('')}>Close</button>
                  <button className="button button-primary" disabled={busyAction === 'employee-schedule'} onClick={saveEmployeeSchedule}>{busyAction === 'employee-schedule' ? 'Saving…' : 'Save schedule settings'}</button>
                </div>
              </div>
            )}
        </Modal>
      )}

      {podModal && (
        <Modal title="Manage pods" onClose={() => setPodModal(false)}>
          <div className="form-stack">
            <div className="pod-list">
              {pods.map((pod) => (
                <div className="profile-assignment-row" key={pod.id}>
                  <span><strong>{pod.name}</strong><small>{pod.description || 'No description'} · {pod._count?.employees ?? 0} employees</small></span>
                  <div className="pod-actions">
                    <button className="icon-button" aria-label={`Edit ${pod.name}`} onClick={() => setPodForm({ id: pod.id, name: pod.name, description: pod.description || '', leadEmployeeId: pod.leadEmployeeId || '' })}>Edit</button>
                    <button className="icon-button" aria-label={`Delete ${pod.name}`} onClick={() => deletePod(pod)}><X size={14} /></button>
                  </div>
                </div>
              ))}
            </div>
            <form className="form-stack" onSubmit={submitPod}>
              <label>Pod name<input required maxLength="100" value={podForm.name} onChange={(event) => setPodForm({ ...podForm, name: event.target.value })} /></label>
              <label>Description <span className="optional-label">Optional</span><input maxLength="500" value={podForm.description} onChange={(event) => setPodForm({ ...podForm, description: event.target.value })} /></label>
              {podForm.id && (
                <label>Pod lead<select value={podForm.leadEmployeeId} onChange={(event) => setPodForm({ ...podForm, leadEmployeeId: event.target.value })}><option value="">No lead</option>{employees.filter((employee) => employee.pod?.id === podForm.id && employee.status === 'ACTIVE').map((employee) => <option key={employee.id} value={employee.id}>{fullName(employee)}</option>)}</select></label>
              )}
              <div className="modal-actions"><button type="button" className="button button-quiet" onClick={() => setPodForm({ id: '', name: '', description: '', leadEmployeeId: '' })}>Clear</button><button className="button button-primary" disabled={busyAction === 'pod'}>{busyAction === 'pod' ? 'Saving…' : podForm.id ? 'Update pod' : 'Add pod'}</button></div>
            </form>
          </div>
        </Modal>
      )}

      {configurationForm && (
        <Modal
          title={{
            brand: 'Add a brand',
            process: 'Add a process',
            brandProcess: 'Connect a brand and process',
            assignment: 'Assign a team member',
            coverage: 'Add a coverage rule',
          }[configurationForm]}
          onClose={() => setConfigurationForm('')}
        >
          <form className="form-stack" onSubmit={submitConfiguration}>
            {configurationForm === 'brand' && <>
              <label>Brand name<input required minLength="1" maxLength="120" value={brandForm.name} onChange={(event) => setBrandForm({ ...brandForm, name: event.target.value })} /></label>
              <label>Description <span className="optional-label">Optional</span><textarea rows="3" maxLength="1000" value={brandForm.description} onChange={(event) => setBrandForm({ ...brandForm, description: event.target.value })} /></label>
              <span className="form-help">A URL-friendly slug will be generated from the brand name.</span>
            </>}
            {configurationForm === 'process' && <>
              <label>Process name<input required maxLength="120" value={processForm.name} onChange={(event) => setProcessForm({ ...processForm, name: event.target.value })} /></label>
              <label>Process code<input required maxLength="30" value={processForm.code} onChange={(event) => setProcessForm({ ...processForm, code: event.target.value })} /></label>
              <label>Description <span className="optional-label">Optional</span><textarea rows="3" maxLength="1000" value={processForm.description} onChange={(event) => setProcessForm({ ...processForm, description: event.target.value })} /></label>
            </>}
            {configurationForm === 'brandProcess' && <>
              <label>Brand<select required value={brandProcessForm.brandId} onChange={(event) => setBrandProcessForm({ ...brandProcessForm, brandId: event.target.value })}><option value="">Select a brand</option>{brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select></label>
              <label>Process<select required value={brandProcessForm.processId} onChange={(event) => setBrandProcessForm({ ...brandProcessForm, processId: event.target.value })}><option value="">Select a process</option>{processes.map((process) => <option key={process.id} value={process.id}>{process.name}</option>)}</select></label>
              <label>Operating calendar<select value={brandProcessForm.calendarType} onChange={(event) => setBrandProcessForm({ ...brandProcessForm, calendarType: event.target.value })}><option value="SUNDAYS_AND_HOLIDAYS_OFF">Sundays and holidays off</option><option value="EVERY_DAY">Every day</option><option value="EXCEPT_PUBLIC_HOLIDAYS">Except public holidays</option><option value="CUSTOM">Custom calendar</option></select></label>
              <div className="toggle-row"><label><input type="checkbox" checked={brandProcessForm.worksOnSunday} onChange={(event) => setBrandProcessForm({ ...brandProcessForm, worksOnSunday: event.target.checked })} /> Works on Sundays</label><label><input type="checkbox" checked={brandProcessForm.worksOnHoliday} onChange={(event) => setBrandProcessForm({ ...brandProcessForm, worksOnHoliday: event.target.checked })} /> Works on holidays</label></div>
            </>}
            {configurationForm === 'assignment' && <>
              <label>Team member<select required value={assignmentForm.employeeId} onChange={(event) => setAssignmentForm({ ...assignmentForm, employeeId: event.target.value })}><option value="">Select a team member</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{fullName(employee)}</option>)}</select></label>
              <label>Brand · process<select required value={assignmentForm.brandProcessId} onChange={(event) => setAssignmentForm({ ...assignmentForm, brandProcessId: event.target.value })}><option value="">Select a workstream</option>{brandProcesses.map((item) => <option key={item.id} value={item.id}>{item.brand.name} · {item.process.name}</option>)}</select></label>
              <div className="form-note"><CircleAlert size={15} /> Saved rosters remain unchanged. Generate a new roster version to apply the assignment; validation runs before publishing.</div>
            </>}
            {configurationForm === 'coverage' && <>
              <label>Brand · process<select required value={coverageForm.brandProcessId} onChange={(event) => setCoverageForm({ ...coverageForm, brandProcessId: event.target.value })}><option value="">Select a workstream</option>{brandProcesses.map((item) => <option key={item.id} value={item.id}>{item.brand.name} · {item.process.name}</option>)}</select></label>
              <div className="form-grid"><label>Minimum staff<input type="number" min="1" max="100" required value={coverageForm.minimumStaff} onChange={(event) => setCoverageForm({ ...coverageForm, minimumStaff: event.target.value })} /></label><label>Day of week<select value={coverageForm.dayOfWeek} onChange={(event) => setCoverageForm({ ...coverageForm, dayOfWeek: event.target.value })}><option value="">Every day (baseline)</option>{['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((day, index) => <option key={day} value={index}>{day}</option>)}</select></label></div>
              <div className="form-grid"><label>Effective from <span className="optional-label">Optional</span><input type="date" value={coverageForm.effectiveFrom} onChange={(event) => setCoverageForm({ ...coverageForm, effectiveFrom: event.target.value })} /></label><label>Effective to <span className="optional-label">Optional</span><input type="date" min={coverageForm.effectiveFrom || undefined} value={coverageForm.effectiveTo} onChange={(event) => setCoverageForm({ ...coverageForm, effectiveTo: event.target.value })} /></label></div>
            </>}
            <div className="modal-actions"><button type="button" className="button button-quiet" onClick={() => setConfigurationForm('')}>Cancel</button><button className="button button-primary" disabled={busyAction === 'configuration'}>{busyAction === 'configuration' ? 'Saving…' : 'Save configuration'}</button></div>
          </form>
        </Modal>
      )}
      {temporaryCredential && (
        <Modal title="Share the temporary password" onClose={() => setTemporaryCredential(null)}>
          <div className="form-stack">
            <p className="form-help">Send this password to the employee through a separate secure channel. It will only be shown once, and they must change it after signing in.</p>
            <label>Account email<input readOnly value={temporaryCredential.email} /></label>
            <label>Temporary password<input readOnly autoComplete="off" value={temporaryCredential.password} onFocus={(event) => event.target.select()} /></label>
            <div className="modal-actions"><button className="button button-primary" onClick={() => setTemporaryCredential(null)}>Done</button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function PageHeading({ eyebrow, title, description, actions }) {
  return (
    <div className="page-heading">
      <div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>
      {actions && <div className="heading-actions">{actions}</div>}
    </div>
  );
}

function OverviewPage({ dashboard, rosters, roster, leaves, employees, brandProcessCount, availability, busyAction, onGenerate, onNavigate, onSelectRoster, onReview }) {
  const currentRoster = dashboard?.currentMonthRoster;
  const assignmentsByWeekday = WEEKDAYS.map((day, index) => {
    const weekday = (index + 1) % 7;
    return {
      day: day.toUpperCase(),
      count: (roster?.entries || []).filter((entry) => new Date(entry.date).getUTCDay() === weekday).length,
    };
  });
  const maxWeekdayAssignments = Math.max(...assignmentsByWeekday.map((item) => item.count), 1);
  const totalMonthAssignments = roster?.entries?.length || 0;
  return (
    <>
      <PageHeading eyebrow="YOUR WORKSPACE AT A GLANCE" title="Your workspace" description="Here’s what’s happening across your team today." actions={<><button className="button button-secondary" onClick={() => onNavigate('availability')}><CalendarDays size={16} /> View availability</button><button className="button button-primary" onClick={onGenerate}><Sparkles size={16} /> Plan a roster</button></>} />
      <section className="metric-grid">
        <MetricCard label="Active team members" value={dashboard?.employees ?? employees.length} change="Across all pods" icon={Users} tone="violet" />
        <MetricCard label="Brand / process links" value={brandProcessCount} change={`${dashboard?.brands || 0} brands · ${dashboard?.processes || 0} processes`} icon={Command} tone="blue" />
        <MetricCard label="Assignments this month" value={currentRoster?._count?.entries ?? '—'} change={currentRoster ? formatMonth(currentRoster.year, currentRoster.month) : 'No roster generated'} icon={CalendarDays} tone="green" />
        <MetricCard label="Needs your attention" value={leaves.length + (currentRoster?._count?.conflicts || 0)} change={`${leaves.length} leave requests · ${currentRoster?._count?.conflicts || 0} conflicts`} icon={Activity} tone="amber" />
      </section>

      <section className="overview-grid">
        <div className="panel staffing-panel">
          <div className="panel-heading"><div><h2>Assignments by weekday</h2><p>{roster ? `Schedule distribution · ${formatMonth(roster.year, roster.month)}` : 'Generate a roster to see scheduled work'}</p></div>{roster && <StatusBadge status={roster.status} />}</div>
          <div className="chart-summary"><strong>{totalMonthAssignments}</strong><small>assignments in selected roster</small></div>
          <div className="bar-chart" aria-label="Roster assignments grouped by weekday">
            {assignmentsByWeekday.map((item) => <div className="bar-column" key={item.day}><span className="bar-value">{item.count}</span><div className="bar-track"><div className={`bar-fill ${item.count === maxWeekdayAssignments && item.count > 0 ? 'bar-highlight' : ''}`} style={{ height: `${Math.max(4, item.count / maxWeekdayAssignments * 100)}%` }} /></div><strong>{item.day}</strong></div>)}
          </div>
          <div className="chart-legend"><span><i className="legend-dot planned" /> Scheduled assignments</span><span>By weekday across selected roster</span></div>
        </div>

        <div className="panel roster-summary-panel">
          <div className="panel-heading"><div><h2>Current roster</h2><p>{currentRoster ? formatMonth(currentRoster.year, currentRoster.month) : formatMonth(new Date().getFullYear(), new Date().getMonth() + 1)}</p></div><button className="icon-button" aria-label="Roster options"><Ellipsis size={19} /></button></div>
          {currentRoster ? (
            <>
              <div className="roster-status-row"><span className={`status-orb ${currentRoster.status === 'PUBLISHED' ? 'orb-green' : 'orb-amber'}`} /><strong>{currentRoster.status === 'PUBLISHED' ? 'Published and ready' : 'Draft needs review'}</strong><StatusBadge status={currentRoster.status} /></div>
              <div className="roster-progress-label"><span>Saved assignments</span><strong>{currentRoster._count?.entries || 0}</strong></div>
              <div className="roster-breakdown">
                <div><span className="breakdown-icon icon-green"><CheckCheck size={16} /></span><span><strong>{currentRoster._count?.entries || 0}</strong><small>Assignments</small></span></div>
                <div><span className="breakdown-icon icon-amber"><CircleAlert size={16} /></span><span><strong>{currentRoster._count?.conflicts || 0}</strong><small>Conflicts to review</small></span></div>
              </div>
              <button className="text-link full-link" onClick={() => onSelectRoster(currentRoster.id)}>Open roster <ArrowRight size={15} /></button>
            </>
          ) : (
            <div className="empty-roster"><span className="empty-icon"><CalendarDays size={20} /></span><strong>No roster for this month</strong><p>Generate a draft to start planning coverage.</p><button className="button button-primary button-small" onClick={onGenerate}><Sparkles size={15} /> Generate roster</button></div>
          )}
        </div>

        <div className="panel recent-panel">
          <div className="panel-heading"><div><h2>Recent rosters</h2><p>Latest monthly plans</p></div><button className="text-link" onClick={() => onNavigate('roster')}>View all <ArrowRight size={14} /></button></div>
          {rosters.slice(0, 4).length ? <div className="recent-list">{rosters.slice(0, 4).map((roster) => <button className="recent-row" key={roster.id} onClick={() => onSelectRoster(roster.id)}><span className="recent-month-icon"><CalendarDays size={17} /></span><span className="recent-copy"><strong>{formatMonth(roster.year, roster.month)} <small>v{roster.version}</small></strong><small>{roster._count?.entries || 0} assignments · Updated {formatShortDate(roster.updatedAt)}</small></span><StatusBadge status={roster.status} /><ChevronRight size={15} className="recent-chevron" /></button>)}</div> : <EmptyState title="No rosters yet" description="Generate your first monthly plan to see it here." />}
        </div>

        <div className="panel approvals-panel">
          <div className="panel-heading"><div><h2>Leave requests</h2><p>Review and respond to your team</p></div><span className="count-pill">{leaves.length} pending</span></div>
          {leaves.length ? <div className="approval-list">{leaves.slice(0, 3).map((leave) => <div className="approval-row" key={leave.id}><Avatar employee={leave.employee} /><span className="approval-copy"><strong>{fullName(leave.employee)}</strong><small>{leave.type.toLowerCase()} · {formatShortDate(leave.startDate)} – {formatShortDate(leave.endDate)}</small></span><button className="approve-button" aria-label="Approve leave" disabled={busyAction === `review-${leave.id}`} onClick={() => onReview(leave.id, 'APPROVED')}><Check size={15} /></button><button className="decline-button" aria-label="Decline leave" disabled={busyAction === `review-${leave.id}`} onClick={() => onReview(leave.id, 'REJECTED')}><X size={15} /></button></div>)}</div> : <EmptyState title="All caught up" description="There are no pending leave requests." />}
          <button className="text-link full-link" onClick={() => onNavigate('availability')}>Manage requests <ArrowRight size={14} /></button>
        </div>
      </section>
      <div className="bottom-strip"><div className="strip-left"><span className="strip-icon"><Activity size={17} /></span><span><strong>Planning health</strong><small>{availability.length} availability records · {dashboard?.pods || 0} teams configured</small></span></div><button className="text-link" onClick={() => onNavigate('team')}>Review team setup <ArrowRight size={14} /></button></div>
    </>
  );
}

function MetricCard({ label, value, change, icon: Icon, tone }) {
  return <div className="metric-card"><div className="metric-top"><span>{label}</span><span className={`metric-icon metric-${tone}`}><Icon size={17} /></span></div><div className="metric-value">{value}</div><div className="metric-foot"><span>{change}</span></div></div>;
}

function RosterPage({ rosters, allRosters, filter, onFilter, selectedRosterId, onSelectRoster, roster, rosterLoading, employees, brandProcesses, year, month, onYear, onMonth, busyAction, errorsCount, totalConflicts, onGenerate, onValidate, onPublish, onAddEntry, onRemoveEntry }) {
  const [showAllConflictGroups, setShowAllConflictGroups] = useState(false);
  const [expandedConflictGroups, setExpandedConflictGroups] = useState(new Set());
  const [expandedCalendarDates, setExpandedCalendarDates] = useState(new Set());
  const entriesByDate = useMemo(() => {
    const groups = new Map();
    for (const entry of roster?.entries || []) {
      const key = dateKey(entry.date);
      groups.set(key, [...(groups.get(key) || []), entry]);
    }
    return groups;
  }, [roster]);
  const calendarDays = useMemo(() => {
    const first = new Date(Date.UTC(year, month - 1, 1));
    const offset = (first.getUTCDay() + 6) % 7;
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return Array.from({ length: Math.ceil((offset + daysInMonth) / 7) * 7 }, (_, index) => {
      const dayNumber = index - offset + 1;
      if (dayNumber < 1 || dayNumber > daysInMonth) return null;
      const date = new Date(Date.UTC(year, month - 1, dayNumber));
      return { date, key: dateKey(date), dayNumber };
    });
  }, [year, month]);
  const rosterMatchesView = roster && roster.year === year && roster.month === month;
  const rosterOptions = allRosters.filter((item) => item.year === year && item.month === month);
  const conflictsByDate = useMemo(() => {
    const groups = new Map();
    for (const conflict of roster?.conflicts || []) {
      const key = dateKey(conflict.date);
      groups.set(key, [...(groups.get(key) || []), conflict]);
    }
    return groups;
  }, [roster]);
  const conflictGroups = useMemo(() => {
    const groups = new Map();
    for (const conflict of roster?.conflicts || []) {
      const signature = [
        conflict.type,
        conflict.brandId || '',
        conflict.processId || '',
        conflict.employeeId || '',
        conflict.explanation,
        conflict.suggestedAction || '',
      ].join('|');
      const group = groups.get(signature) || { ...conflict, key: signature, dates: new Set(), findings: [] };
      group.dates.add(dateKey(conflict.date));
      group.findings.push(conflict);
      groups.set(signature, group);
    }
    return [...groups.values()]
      .map((group) => ({ ...group, dates: [...group.dates].sort() }))
      .sort((left, right) => (
        right.dates.length - left.dates.length
        || left.type.localeCompare(right.type)
        || (left.brandId || '').localeCompare(right.brandId || '')
      ));
  }, [roster]);
  const affectedDates = new Set(
    (roster?.conflicts || [])
      .filter((conflict) => conflict.severity === 'ERROR')
      .map((conflict) => dateKey(conflict.date)),
  ).size;
  const affectedWorkstreams = new Set(
    (roster?.conflicts || [])
      .filter((conflict) => conflict.severity === 'ERROR' && conflict.brandId && conflict.processId)
      .map((conflict) => `${conflict.brandId}|${conflict.processId}`),
  ).size;
  const displayedConflictGroups = showAllConflictGroups ? conflictGroups : conflictGroups.slice(0, 5);
  const workstreamName = (conflict) => {
    const configured = brandProcesses.find((item) => (
      item.brandId === conflict.brandId && item.processId === conflict.processId
    ));
    if (configured) return `${configured.brand.name} · ${configured.process.name}`;
    if (conflict.employeeId) {
      const employee = employees.find((item) => item.id === conflict.employeeId);
      return employee ? fullName(employee) : 'Team member';
    }
    return 'Roster-wide';
  };
  const conflictTitle = (type) => ({
    INSUFFICIENT_STAFFING: 'Staffing gap',
    COVERAGE_MISSING: 'Coverage rule missing',
    APPROVED_LEAVE: 'Approved leave conflict',
    WEEKLY_OFF: 'Weekly day-off conflict',
    PUBLIC_HOLIDAY: 'Holiday operating conflict',
    NON_OPERATIONAL_DAY: 'Non-operating day conflict',
    UNAVAILABLE: 'Unavailable team member',
    INCOMPATIBLE_ASSIGNMENT: 'Overlapping brand assignments',
    UNCONFIGURED_ASSIGNMENT: 'Unconfigured assignment',
    PREFERENCE_VIOLATION: 'Preference to review',
    FAIRNESS: 'Workload balance',
  }[type] || type.replaceAll('_', ' ').toLowerCase());
  const conflictDescription = (group) => {
    const staffingGap = group.type === 'INSUFFICIENT_STAFFING'
      ? group.explanation.match(/Required (\d+) eligible employee\(s\), but only (\d+) eligible assignment\(s\) are present\./)
      : null;
    if (staffingGap) {
      return `Needs ${staffingGap[1]} eligible team member${staffingGap[1] === '1' ? '' : 's'}; ${staffingGap[2]} are currently available.`;
    }
    return group.explanation;
  };

  const shiftMonth = (amount) => {
    const date = new Date(Date.UTC(year, month - 1 + amount, 1));
    onYear(date.getUTCFullYear());
    onMonth(date.getUTCMonth() + 1);
  };

  return (
    <>
      <PageHeading eyebrow="PLAN WITH CONFIDENCE" title="Roster planner" description="Build balanced schedules, spot coverage gaps, and publish when you’re ready." actions={<button className="button button-secondary" onClick={() => window.print()}><Download size={16} /> Export view</button>} />
      <div className="roster-toolbar panel">
        <div className="month-switcher"><button className="icon-button" aria-label="Previous month" onClick={() => shiftMonth(-1)}><ChevronLeft size={18} /></button><strong>{formatMonth(year, month)}</strong><button className="icon-button" aria-label="Next month" onClick={() => shiftMonth(1)}><ChevronRight size={18} /></button><button className="today-button" onClick={() => { onYear(new Date().getFullYear()); onMonth(new Date().getMonth() + 1); }}>Today</button></div>
        <div className="roster-actions">
          <select aria-label="Roster version" className="roster-select" value={rosterMatchesView ? selectedRosterId : ''} onChange={(event) => onSelectRoster(event.target.value)}><option value="">Select roster version</option>{rosterOptions.map((item) => <option value={item.id} key={item.id}>Version {item.version} · {item.status.toLowerCase()}</option>)}</select>
          <button className="button button-secondary" disabled={!roster || rosterLoading || busyAction === 'validate'} onClick={onValidate}><Activity size={16} />{busyAction === 'validate' ? 'Checking…' : 'Validate'}</button>
          <button className="button button-primary" disabled={busyAction === 'generate'} onClick={onGenerate}><Sparkles size={16} />{busyAction === 'generate' ? 'Generating…' : 'Generate roster'}</button>
        </div>
      </div>

      {roster && rosterMatchesView && (
        <div className="roster-info-strip">
          <div className="roster-info-main"><span className={`status-orb ${roster.status === 'PUBLISHED' ? 'orb-green' : 'orb-amber'}`} /><strong>Version {roster.version}</strong><StatusBadge status={roster.status} /><span className="info-divider" /><span>{roster.entries.length} assignments</span><span className="info-divider" /><span className={errorsCount ? 'text-danger' : 'text-success'}>{errorsCount ? `${errorsCount} blocking issues` : totalConflicts ? `${totalConflicts - errorsCount} items to review` : 'No conflicts found'}</span></div>
          {roster.status === 'DRAFT' && <button className="button button-primary button-small" disabled={errorsCount > 0 || busyAction === 'publish'} title={errorsCount ? 'Resolve hard conflicts before publishing' : 'Publish this roster'} onClick={onPublish}><CheckCheck size={15} />{busyAction === 'publish' ? 'Publishing…' : 'Publish roster'}</button>}
        </div>
      )}

      <section className="roster-layout">
        <div className="panel calendar-panel">
          <div className="calendar-panel-heading"><div><h2>Monthly schedule</h2><p>{rosterMatchesView ? `Version ${roster.version} · ${roster.status.toLowerCase()}` : 'Choose a version or generate a new roster'}</p></div><div className="calendar-heading-actions"><span className="calendar-legend"><i className="legend-dot scheduled-dot" /> Assigned</span><span className="calendar-legend"><i className="legend-dot conflict-dot" /> Conflict</span></div></div>
          <div className="calendar-grid calendar-weekdays">{WEEKDAYS.map((day) => <div key={day}>{day}</div>)}</div>
          {rosterLoading ? <Loading label="Loading roster" /> : (
            <div className="calendar-grid calendar-cells">
              {calendarDays.map((day, index) => {
                if (!day) return <div className="calendar-cell calendar-empty" key={`empty-${index}`} />;
                const dayEntries = rosterMatchesView ? (entriesByDate.get(day.key) || []) : [];
                const conflicts = rosterMatchesView ? (conflictsByDate.get(day.key) || []) : [];
                const isToday = day.key === dateKey(new Date());
                const showAllEntries = expandedCalendarDates.has(day.key);
                const displayedEntries = showAllEntries ? dayEntries : dayEntries.slice(0, 3);
                return (
                  <div className={`calendar-cell ${isToday ? 'is-today' : ''}`} key={day.key}>
                    <div className="calendar-date"><span className={isToday ? 'today-number' : ''}>{day.dayNumber}</span>                    {conflicts.length > 0 && <span className="day-conflict-count" title={`${conflicts.length} issue(s) need attention`}><CircleAlert size={12} />{conflicts.length}</span>}</div>
                    <div className="day-assignment-list">
                      {displayedEntries.map((entry) => <div className="assignment-chip" key={entry.id} title={`${fullName(entry.employee)} · ${entry.brandProcess.brand.name} · ${entry.brandProcess.process.name}`}><span className="assignment-dot" /><span className="assignment-label">{entry.employee.firstName} · {entry.brandProcess.brand.name}</span><span className="assignment-process">{entry.brandProcess.process.code}</span>{roster.status === 'DRAFT' && <button className="assignment-remove" aria-label={`Remove ${fullName(entry.employee)} assignment`} disabled={busyAction === entry.id} onClick={() => onRemoveEntry(entry)}><X size={12} /></button>}</div>)}
                      {dayEntries.length > 3 && <button className="more-assignments" onClick={() => setExpandedCalendarDates((current) => { const next = new Set(current); if (next.has(day.key)) next.delete(day.key); else next.add(day.key); return next; })}>{showAllEntries ? 'Show fewer' : `Show ${dayEntries.length - 3} more`}</button>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {rosterMatchesView && roster.status === 'DRAFT' && <div className="calendar-footer"><span>Need to adjust coverage?</span><button className="text-link" onClick={onAddEntry}><Plus size={14} /> Add assignment</button></div>}
        </div>

        <aside className="roster-side-column">
          <div className="panel conflict-panel">
            <div className="panel-heading"><div><h2>Conflict review</h2><p>Validation findings for this roster</p></div><span className={`conflict-counter ${errorsCount ? 'counter-alert' : ''}`}>{totalConflicts}</span></div>
            {!rosterMatchesView && <EmptyState title="No roster selected" description="Choose a roster version to see its validation report." />}
            {rosterMatchesView && totalConflicts === 0 && <div className="all-clear"><span><CheckCheck size={20} /></span><strong>Looking good</strong><p>No coverage conflicts were found in this version.</p></div>}
            {rosterMatchesView && errorsCount > 0 && <div className="conflict-overview"><strong>{errorsCount} blocking issues</strong><p>Across {affectedDates} dates and {affectedWorkstreams} workstreams. These are uncovered staffing requirements or assignments that break availability rules, so this draft cannot be published.</p><span>Start in <b>Configuration → Team assignments</b> to add eligible people. Then generate a new roster version. If the required team size is wrong, review that workstream’s coverage rule.</span></div>}
            {rosterMatchesView && totalConflicts > 0 && <div className="conflict-list">
              <div className="conflict-list-heading"><strong>Issues grouped by workstream</strong><small>{conflictGroups.length} groups</small></div>
              {displayedConflictGroups.map((group) => {
                const expanded = expandedConflictGroups.has(group.key);
                const groupKey = group.key;
                return <div className={`conflict-group ${group.severity === 'ERROR' ? 'conflict-error' : ''}`} key={groupKey}>
                  <button className="conflict-group-button" aria-expanded={expanded} onClick={() => setExpandedConflictGroups((current) => { const next = new Set(current); if (next.has(groupKey)) next.delete(groupKey); else next.add(groupKey); return next; })}>
                    <span className="conflict-icon">{group.severity === 'ERROR' ? <CircleAlert size={15} /> : <Activity size={15} />}</span>
                    <span className="conflict-group-copy"><strong>{conflictTitle(group.type)}</strong><small>{workstreamName(group)}</small></span>
                    <span className="conflict-group-count">{group.dates.length} {group.dates.length === 1 ? 'day' : 'days'}</span>
                    <ChevronDown size={14} className={expanded ? 'chevron-open' : ''} />
                  </button>
                  {expanded && <div className="conflict-group-detail"><p>{conflictDescription(group)}</p><small>Example dates: {group.dates.slice(0, 4).map((date) => formatShortDate(date, { month: 'short', day: 'numeric' })).join(', ')}{group.dates.length > 4 ? ` and ${group.dates.length - 4} more` : ''}</small>{group.suggestedAction && <div className="conflict-next-step"><strong>Next step</strong><span>{group.type === 'INSUFFICIENT_STAFFING' ? 'Add an eligible person under Configuration → Team assignments, or lower the minimum staffing rule if it is too high. Then generate a new roster version.' : group.suggestedAction}</span></div>}</div>}
                </div>;
              })}
              {conflictGroups.length > 5 && <button className="show-conflicts-button" onClick={() => setShowAllConflictGroups((current) => !current)}>{showAllConflictGroups ? 'Show fewer groups' : `Show all ${conflictGroups.length} groups`}</button>}
            </div>}
            {rosterMatchesView && <button className="button button-secondary button-full" disabled={busyAction === 'validate'} onClick={onValidate}><Activity size={15} /> Re-run validation</button>}
          </div>
          <div className="panel roster-quick-panel"><div className="panel-heading"><div><h2>Quick actions</h2><p>Make a change to this draft</p></div></div><button className="quick-action" onClick={onAddEntry} disabled={!rosterMatchesView || roster?.status !== 'DRAFT'}><span className="quick-icon violet-quick"><Plus size={16} /></span><span><strong>Add an assignment</strong><small>Schedule someone for a workstream</small></span><ArrowRight size={15} /></button><button className="quick-action" onClick={onValidate} disabled={!rosterMatchesView}><span className="quick-icon blue-quick"><Activity size={16} /></span><span><strong>Check coverage</strong><small>Refresh conflict and staffing checks</small></span><ArrowRight size={15} /></button><button className="quick-action" onClick={onPublish} disabled={!rosterMatchesView || roster?.status !== 'DRAFT' || errorsCount > 0}><span className="quick-icon green-quick"><CheckCheck size={16} /></span><span><strong>Publish roster</strong><small>{errorsCount ? 'Resolve hard conflicts first' : 'Share the finalized schedule'}</small></span><ArrowRight size={15} /></button></div>
          {!rosterMatchesView && !rosterLoading && <div className="empty-state panel"><div className="empty-state-icon"><CalendarDays size={18} /></div><strong>Nothing planned yet</strong><p>Generate a roster for {formatMonth(year, month)} to fill in the calendar.</p><button className="text-link" onClick={onGenerate}><Sparkles size={14} /> Generate now</button></div>}
        </aside>
      </section>
      {rosterMatchesView && <section className="panel assignment-table-panel"><div className="panel-heading"><div><h2>Assignment details</h2><p>Every scheduled person and workstream in this roster</p></div><div className="table-actions"><button className="select-button"><Filter size={14} /> All assignments <ChevronDown size={13} /></button><button className="button button-secondary button-small" disabled={!roster || roster.status !== 'DRAFT'} onClick={onAddEntry}><Plus size={15} /> Add assignment</button></div></div><div className="table-scroll"><table><thead><tr><th>TEAM MEMBER</th><th>DATE</th><th>BRAND / PROCESS</th><th>TEAM</th><th>STATUS</th><th /></tr></thead><tbody>{roster.entries.slice(0, 30).map((entry) => <tr key={entry.id}><td><div className="employee-cell"><Avatar employee={entry.employee} size="small" /><span><strong>{fullName(entry.employee)}</strong><small>{entry.employee.employeeCode}</small></span></div></td><td>{formatShortDate(entry.date, { month: 'short', day: 'numeric', year: 'numeric' })}</td><td><strong>{entry.brandProcess.brand.name}</strong><span className="table-subtext">{entry.brandProcess.process.name}</span></td><td>{entry.employee.pod?.name || 'Unassigned'}</td><td><span className="table-status"><i /> Scheduled</span></td><td>{roster.status === 'DRAFT' && <button className="icon-button row-action" aria-label="Remove assignment" onClick={() => onRemoveEntry(entry)}><Ellipsis size={18} /></button>}</td></tr>)}</tbody></table>{roster.entries.length === 0 && <EmptyState title="No assignments" description="Add an assignment or regenerate the draft." />}{roster.entries.length > 30 && <div className="table-overflow-note">Showing the first 30 of {roster.entries.length} assignments. Use Export view to print the full calendar.</div>}</div></section>}
    </>
  );
}

function TeamPage({
  employees,
  allEmployees,
  pods,
  search,
  onSearch,
  statusFilter,
  onStatusFilter,
  podFilter,
  onPodFilter,
  activeCount,
  brandProcesses,
  accounts,
  busyAction,
  onManageAccount,
  onNavigate,
  onCreateEmployee,
  onOpenProfile,
  onEditEmployee,
  onManagePods,
}) {
  const accountByEmployee = new Map(accounts.map((account) => [account.employee?.id, account]));
  return (
    <>
      <PageHeading
        eyebrow="PEOPLE & WORKLOAD"
        title="Your team"
        description="Manage people, pods, logins, workstreams, and personal scheduling rules."
        actions={
          <>
            <button className="button button-secondary" onClick={onManagePods}><Settings2 size={16} /> Manage pods</button>
            <button className="button button-primary" onClick={onCreateEmployee}><Plus size={16} /> Add employee</button>
          </>
        }
      />
      <section className="metric-grid team-metrics">
        <MetricCard label="Active people" value={allEmployees.filter((employee) => employee.status === 'ACTIVE').length} change="Available for scheduling" icon={Users} tone="violet" />
        <MetricCard label="Pods" value={pods.length} change="Teams represented" icon={Command} tone="blue" />
        <MetricCard label="Workstreams" value={brandProcesses.length} change="Brand and process pairs" icon={Activity} tone="green" />
        <MetricCard label="Unassigned" value={allEmployees.filter((employee) => employee.status === 'ACTIVE' && !employee.pod).length} change="Not in a pod" icon={CircleAlert} tone="amber" />
      </section>
      <section className="panel directory-panel">
        <div className="panel-heading directory-heading">
          <div><h2>Team directory</h2><p>{employees.length} matching team members</p></div>
          <div className="directory-tools">
            <label className="search-field"><Search size={16} /><input placeholder="Search people…" value={search} onChange={(event) => onSearch(event.target.value)} /><kbd>⌘ K</kbd></label>
            <select className="select-button team-filter" aria-label="Filter by status" value={statusFilter} onChange={(event) => onStatusFilter(event.target.value)}>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
              <option value="all">All statuses</option>
            </select>
            <select className="select-button team-filter" aria-label="Filter by pod" value={podFilter} onChange={(event) => onPodFilter(event.target.value)}>
              <option value="all">All pods</option>
              <option value="unassigned">Unassigned</option>
              {pods.map((pod) => <option key={pod.id} value={pod.id}>{pod.name}</option>)}
            </select>
          </div>
        </div>
        <div className="table-scroll">
          <table>
            <thead><tr><th>NAME</th><th>TEAM</th><th>WORK EMAIL</th><th>ASSIGNMENTS</th><th>STATUS</th><th>LOGIN</th><th /></tr></thead>
            <tbody>
              {employees.map((employee) => {
                const account = accountByEmployee.get(employee.id);
                return (
                  <tr key={employee.id}>
                    <td><button className="employee-profile-button" onClick={() => onOpenProfile(employee)}><div className="employee-cell"><Avatar employee={employee} size="small" /><span><strong>{fullName(employee)}</strong><small>{employee.employeeCode}</small></span></div></button></td>
                    <td>{employee.pod?.name || <span className="muted-text">No pod assigned</span>}</td>
                    <td>{employee.email}</td>
                    <td><span className="assignment-count">{employee._count?.assignments ?? '—'} workstreams</span></td>
                    <td><span className={`table-status ${employee.status === 'INACTIVE' ? 'table-status-inactive' : ''}`}><i /> {employee.status === 'INACTIVE' ? 'Inactive' : 'Active'}</span></td>
                    <td>
                      {employee.status === 'ACTIVE'
                        ? <button className="button button-secondary button-small" disabled={busyAction === `account-${employee.id}`} onClick={() => onManageAccount(employee)}>{account ? 'Reset password' : 'Create login'}</button>
                        : <span className="muted-text">Unavailable</span>}
                      {account?.mustChangePassword && <span className="table-subtext">Password setup required</span>}
                    </td>
                    <td><button className="icon-button row-action" aria-label={`Edit ${fullName(employee)}`} onClick={() => onEditEmployee(employee)}><Ellipsis size={18} /></button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {employees.length === 0 && <EmptyState title="No team members found" description="Try changing the search or filters." />}
        </div>
      </section>
    </>
  );
}

function AvailabilityPage({ leaves, allLeaves, filter, onFilter, availability, employees, busyAction, onNewLeave, onNewAvailability, onReview, onCancelApproved }) {
  return (
    <>
      <PageHeading eyebrow="PLAN AROUND REAL LIFE" title="Availability" description="Keep leave and day-to-day availability in sync with roster planning." actions={<><button className="button button-secondary" onClick={onNewAvailability}><Clock3 size={16} /> Set availability</button><button className="button button-primary" onClick={onNewLeave}><Plus size={16} /> Request leave</button></>} />
      <section className="metric-grid"><MetricCard label="Pending approvals" value={allLeaves.filter((leave) => leave.status === 'PENDING').length} change="Waiting for a decision" icon={Clock3} tone="amber" /><MetricCard label="Approved this month" value={allLeaves.filter((leave) => leave.status === 'APPROVED' && new Date(leave.startDate).getUTCMonth() === new Date().getUTCMonth()).length} change="Leave requests" icon={CheckCheck} tone="green" /><MetricCard label="Availability records" value={availability.length} change="One-off schedule exceptions" icon={CalendarDays} tone="blue" /><MetricCard label="Active team members" value={employees.length} change="In the scheduling pool" icon={Users} tone="violet" /></section>
      <section className="panel leave-panel">
        <div className="panel-heading directory-heading">
          <div><h2>Leave requests</h2><p>Track time off and keep the roster accurate</p></div>
          <select className="roster-select" value={filter} onChange={(event) => onFilter(event.target.value)}>
            <option value="PENDING">Pending requests</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Declined</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="all">All requests</option>
          </select>
        </div>
        <div className="table-scroll">
          <table>
            <thead><tr><th>TEAM MEMBER</th><th>DATES</th><th>TYPE</th><th>SUBMITTED</th><th>STATUS</th><th>ACTION</th></tr></thead>
            <tbody>{leaves.map((leave) => (
              <tr key={leave.id}>
                <td><div className="employee-cell"><Avatar employee={leave.employee} size="small" /><span><strong>{fullName(leave.employee)}</strong><small>{leave.employee.email}</small></span></div></td>
                <td>
                  <strong>{formatShortDate(leave.startDate, { month: 'short', day: 'numeric' })} – {formatShortDate(leave.endDate, { month: 'short', day: 'numeric', year: 'numeric' })}</strong>
                  {leave.reason && <span className="table-subtext">{leave.reason}</span>}
                  {leave.cancellationMessage && <span className="table-subtext">Manager message: {leave.cancellationMessage}</span>}
                </td>
                <td><span className="type-pill">{leave.type.toLowerCase()}</span></td>
                <td>{formatShortDate(leave.createdAt, { month: 'short', day: 'numeric', year: 'numeric' })}</td>
                <td><StatusBadge status={leave.status} /></td>
                <td>
                  {leave.status === 'PENDING' ? (
                    <div className="leave-actions">
                      <button className="approve-button" disabled={busyAction === `review-${leave.id}`} aria-label="Approve request" onClick={() => onReview(leave.id, 'APPROVED')}><Check size={15} /></button>
                      <button className="decline-button" disabled={busyAction === `review-${leave.id}`} aria-label="Decline request" onClick={() => onReview(leave.id, 'REJECTED')}><X size={15} /></button>
                    </div>
                  ) : leave.status === 'APPROVED' ? (
                    <button className="button button-quiet button-small" disabled={busyAction === `cancel-leave-${leave.id}`} onClick={() => onCancelApproved(leave)}>
                      Cancel approval
                    </button>
                  ) : <span className="muted-text">Reviewed</span>}
                </td>
              </tr>
            ))}</tbody>
          </table>
          {leaves.length === 0 && <EmptyState title="No requests in this view" description="Choose another status or submit a leave request." />}
        </div>
      </section>
      <section className="panel availability-panel"><div className="panel-heading"><div><h2>Availability exceptions</h2><p>Unavailable days, comp time, and special availability</p></div><button className="button button-secondary button-small" onClick={onNewAvailability}><Plus size={15} /> Add exception</button></div>{availability.length ? <div className="availability-list">{availability.slice(0, 10).map((record) => <div className="availability-row" key={record.id}><Avatar employee={record.employee} size="small" /><div className="availability-copy"><strong>{fullName(record.employee)}</strong><small>{record.note || 'Availability updated'}</small></div><span className={`availability-status availability-${record.status.toLowerCase()}`}>{record.status.replaceAll('_', ' ').toLowerCase()}</span><strong className="availability-date">{formatShortDate(record.date, { month: 'short', day: 'numeric', year: 'numeric' })}</strong></div>)}</div> : <EmptyState title="No exceptions recorded" description="Add a one-off availability change when needed." />}</section>
      <section className="panel availability-panel"><div className="panel-heading"><div><h2>Availability exceptions</h2><p>Unavailable days, comp time, and special availability</p></div><button className="button button-secondary button-small" onClick={onNewAvailability}><Plus size={15} /> Add exception</button></div>{availability.length ? <div className="availability-list">{availability.slice(0, 10).map((record) => <div className="availability-row" key={record.id}><Avatar employee={record.employee} size="small" /><div className="availability-copy"><strong>{fullName(record.employee)}</strong><small>{record.note || 'Availability updated'}</small></div><span className={`availability-status availability-${record.status.toLowerCase()}`}>{record.status.replaceAll('_', ' ').toLowerCase()}</span><strong className="availability-date">{formatShortDate(record.date, { month: 'short', day: 'numeric', year: 'numeric' })}</strong></div>)}</div> : <EmptyState title="No exceptions recorded" description="Add a one-off availability change when needed." />}</section>
    </>
  );
}

function ConfigurationPage({ brands, processes, brandProcesses, coverageRequirements, assignments, employees, busyAction, onCreate, onRemoveAssignment }) {
  const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return (
    <>
      <PageHeading eyebrow="SCHEDULING FOUNDATION" title="Configuration" description="Set up the brands, processes, calendars, and staffing rules used by the roster planner." actions={<button className="button button-primary" onClick={() => onCreate('brandProcess')}><Plus size={16} /> Connect workstream</button>} />
      <div className="config-callout"><span className="config-callout-icon"><Settings2 size={17} /></span><span><strong>Start with your workstreams</strong><small>Connect a brand to a process, then define the minimum staffing coverage for its operating days.</small></span></div>
      <section className="config-grid">
        <ConfigCard title="Brands" description="Business lines in your workspace" count={brands.length} actionLabel="Add brand" onAction={() => onCreate('brand')}>
          {brands.length ? <div className="config-list">{brands.map((brand) => <div className="config-row" key={brand.id}><span className="config-avatar brand-config-avatar">{brand.name.slice(0, 1).toUpperCase()}</span><span className="config-row-copy"><strong>{brand.name}</strong><small>{brand._count?.processes || 0} connected process{brand._count?.processes === 1 ? '' : 'es'}</small></span><span className={`config-active ${brand.isActive ? '' : 'inactive'}`}>{brand.isActive ? 'Active' : 'Archived'}</span></div>)}</div> : <ConfigEmpty description="Create your first brand to start setting up workstreams." />}
        </ConfigCard>
        <ConfigCard title="Processes" description="Types of work managed by your teams" count={processes.length} actionLabel="Add process" onAction={() => onCreate('process')}>
          {processes.length ? <div className="config-list">{processes.map((process) => <div className="config-row" key={process.id}><span className="config-avatar process-config-avatar"><Activity size={15} /></span><span className="config-row-copy"><strong>{process.name}</strong><small>{process.code} · {process._count?.brands || 0} brand{process._count?.brands === 1 ? '' : 's'}</small></span><span className={`config-active ${process.isActive ? '' : 'inactive'}`}>{process.isActive ? 'Active' : 'Archived'}</span></div>)}</div> : <ConfigEmpty description="Add a process, such as Support or Quality Review." />}
        </ConfigCard>
        <ConfigCard title="Brand · process workstreams" description="Operating calendars and assigned capacity" count={brandProcesses.length} actionLabel="Connect" onAction={() => onCreate('brandProcess')}>
          {brandProcesses.length ? <div className="config-list">{brandProcesses.map((item) => <div className="config-row" key={item.id}><span className="config-avatar workstream-config-avatar"><Command size={15} /></span><span className="config-row-copy"><strong>{item.brand.name} <span className="config-separator">/</span> {item.process.name}</strong><small>{item.calendarType.toLowerCase().replaceAll('_', ' ')} · {item._count?.assignments || 0} assigned</small></span><span className="config-code">{item.process.code}</span></div>)}</div> : <ConfigEmpty description="Connect a brand and process to make a schedulable workstream." />}
        </ConfigCard>
        <ConfigCard title="Coverage requirements" description="Minimum staffing rules by day and date" count={coverageRequirements.length} actionLabel="Add rule" onAction={() => onCreate('coverage')}>
          {coverageRequirements.length ? <div className="config-list">{coverageRequirements.map((rule) => <div className="config-row" key={rule.id}><span className="coverage-count">{rule.minimumStaff}</span><span className="config-row-copy"><strong>{rule.brandProcess.brand.name} <span className="config-separator">/</span> {rule.brandProcess.process.name}</strong><small>{rule.dayOfWeek === null ? 'Baseline · every day' : `${weekdays[rule.dayOfWeek]} requirement`}{rule.effectiveFrom ? ` · from ${formatShortDate(rule.effectiveFrom)}` : ''}</small></span><span className="config-active">Min. staff</span></div>)}</div> : <ConfigEmpty description="Set a minimum staff count for each workstream and operating day." />}
        </ConfigCard>
        <ConfigCard title="Team assignments" description="People eligible for each workstream" count={assignments.length} actionLabel="Assign team member" onAction={() => onCreate('assignment')}>
          {assignments.length ? <div className="config-list">{assignments.map((assignment) => <div className="config-row" key={assignment.id}><Avatar employee={assignment.employee} size="small" /><span className="config-row-copy"><strong>{fullName(assignment.employee)}</strong><small>{assignment.brandProcess.brand.name} · {assignment.brandProcess.process.name}</small></span><button className="assignment-unlink" aria-label={`Remove ${fullName(assignment.employee)} from ${assignment.brandProcess.brand.name}`} title="Remove assignment" disabled={busyAction === `remove-assignment-${assignment.id}`} onClick={() => onRemoveAssignment(assignment)}><X size={13} /></button></div>)}</div> : <ConfigEmpty description="Assign active team members to workstreams so the scheduler can use them." />}
        </ConfigCard>
      </section>
      {(brandProcesses.length === 0 || assignments.length === 0 || employees.length === 0) && <div className="config-footer-note"><CircleAlert size={15} /><span>Rosters can only cover workstreams when active people are assigned to them and available on that date. After changing assignments or rules, generate a new roster version to apply those changes.</span></div>}
    </>
  );
}

function ConfigCard({ title, description, count, actionLabel, onAction, children }) {
  return (
    <section className="panel config-card">
      <div className="config-card-heading"><div><div className="config-title-row"><h2>{title}</h2><span className="config-count">{count}</span></div><p>{description}</p></div><button className="icon-button config-add-button" aria-label={actionLabel} title={actionLabel} onClick={onAction}><Plus size={16} /></button></div>
      {children}
    </section>
  );
}

function ConfigEmpty({ description }) {
  return <div className="config-empty"><span><Settings2 size={17} /></span><p>{description}</p></div>;
}

function EmptyState({ title, description }) {
  return <div className="empty-state"><div className="empty-state-icon"><CalendarDays size={18} /></div><strong>{title}</strong><p>{description}</p></div>;
}

function Modal({ title, onClose, children }) {
  useEffect(() => {
    const handleKeyDown = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-heading">
        <div className="modal-header"><h2 id="modal-heading">{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={18} /></button></div>
        {children}
      </section>
    </div>
  );
}
