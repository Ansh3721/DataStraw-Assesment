const {
  dateKey,
  monthDates,
  dayOfWeek,
  isOperational,
  minimumStaffForDate,
  approvedLeaveFor,
  availabilityFor,
} = require('./rosterRules');

function preferencePenalty(employee, weekday) {
  const preferences = employee.preferences || [];
  if (preferences.some((item) => (
    item.dayOfWeek === weekday && item.preference === 'PREFERRED_WORKING_DAY'
  ))) return -1;
  if (preferences.some((item) => (
    item.dayOfWeek === weekday && item.preference === 'PREFERRED_WEEKLY_OFF'
  ))) return 1;
  return 0;
}

function compareCandidates(left, right, weekday, workload) {
  const workloadDifference = (workload.get(left.id) || 0) - (workload.get(right.id) || 0);
  if (workloadDifference !== 0) return workloadDifference;
  const preferenceDifference = preferencePenalty(left, weekday) - preferencePenalty(right, weekday);
  if (preferenceDifference !== 0) return preferenceDifference;
  return left.employeeCode.localeCompare(right.employeeCode) || left.id.localeCompare(right.id);
}

function generateSchedule({ year, month, employees, brandProcesses, availability, leaves, holidays }) {
  const employeeById = new Map(employees.map((employee) => [employee.id, employee]));
  const holidayDates = new Set(holidays.map((holiday) => dateKey(holiday.date)));
  const workload = new Map();
  const workDates = new Map();
  const entries = [];

  for (const date of monthDates(year, month)) {
    const key = dateKey(date);
    const weekday = dayOfWeek(date);
    const brandForEmployee = new Map();
    const workedToday = new Set();
    const openProcesses = brandProcesses
      .filter((brandProcess) => (
        brandProcess.brand.isActive
        && brandProcess.process.isActive
        && isOperational(brandProcess, date, holidayDates)
      ))
      .map((brandProcess) => {
        const candidates = brandProcess.assignments
          .map((assignment) => employeeById.get(assignment.employeeId))
          .filter((employee) => (
            employee
            && employee.status === 'ACTIVE'
            && !(employee.weeklyOffs || []).some((off) => off.dayOfWeek === weekday)
            && !approvedLeaveFor(employee.id, date, leaves)
            && !['UNAVAILABLE', 'COMP_OFF'].includes(
              availabilityFor(employee.id, date, availability)?.status,
            )
          ));
        return { brandProcess, candidates };
      })
      .sort((left, right) => (
        left.candidates.length - right.candidates.length
        || left.brandProcess.brand.name.localeCompare(right.brandProcess.brand.name)
        || left.brandProcess.process.code.localeCompare(right.brandProcess.process.code)
        || left.brandProcess.id.localeCompare(right.brandProcess.id)
      ));

    for (const { brandProcess, candidates } of openProcesses) {
      const required = minimumStaffForDate(brandProcess, date);
      const selectedForProcess = new Set();
      for (let count = 0; count < required; count += 1) {
        const candidate = candidates
          .filter((employee) => (
            !selectedForProcess.has(employee.id)
            && (!brandForEmployee.has(employee.id)
              || brandForEmployee.get(employee.id) === brandProcess.brandId)
          ))
          .sort((left, right) => compareCandidates(left, right, weekday, workload))[0];
        if (!candidate) break;

        selectedForProcess.add(candidate.id);
        brandForEmployee.set(candidate.id, brandProcess.brandId);
        entries.push({
          date,
          employeeId: candidate.id,
          brandProcessId: brandProcess.id,
          status: 'WORKING',
        });
        if (!workedToday.has(candidate.id)) {
          workedToday.add(candidate.id);
          const employeeDates = workDates.get(candidate.id) || new Set();
          employeeDates.add(key);
          workDates.set(candidate.id, employeeDates);
          workload.set(candidate.id, employeeDates.size);
        }
      }
    }
  }
  return entries;
}

module.exports = { generateSchedule, compareCandidates, preferencePenalty };
