function dateKey(value) {
  if (typeof value === 'string') return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

function monthDates(year, month) {
  const dayCount = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Array.from({ length: dayCount }, (_, index) => (
    new Date(Date.UTC(year, month - 1, index + 1))
  ));
}

function monthRange(year, month) {
  return {
    start: new Date(Date.UTC(year, month - 1, 1)),
    end: new Date(Date.UTC(year, month, 0)),
  };
}

function dayOfWeek(value) {
  return new Date(`${dateKey(value)}T00:00:00.000Z`).getUTCDay();
}

function isOperational(brandProcess, date, holidayDates) {
  const key = dateKey(date);
  const exception = brandProcess.exceptions?.find((item) => dateKey(item.date) === key);
  if (exception) return exception.isOperational;
  if (holidayDates.has(key) && !brandProcess.worksOnHoliday) return false;
  if (dayOfWeek(key) === 0 && !brandProcess.worksOnSunday) return false;
  return true;
}

function coverageRuleForDate(brandProcess, date) {
  const key = dateKey(date);
  const weekday = dayOfWeek(key);
  const matchingRules = (brandProcess.coverageRules || []).filter((rule) => (
    (rule.dayOfWeek === null || rule.dayOfWeek === weekday)
    && (rule.effectiveFrom === null || dateKey(rule.effectiveFrom) <= key)
    && (rule.effectiveTo === null || dateKey(rule.effectiveTo) >= key)
  ));
  matchingRules.sort((left, right) => {
    const weekdayPriority = Number(right.dayOfWeek !== null) - Number(left.dayOfWeek !== null);
    if (weekdayPriority !== 0) return weekdayPriority;
    const leftStart = left.effectiveFrom ? dateKey(left.effectiveFrom) : '';
    const rightStart = right.effectiveFrom ? dateKey(right.effectiveFrom) : '';
    if (leftStart !== rightStart) return rightStart.localeCompare(leftStart);
    return (left.id || '').localeCompare(right.id || '');
  });
  return matchingRules[0] || null;
}

function minimumStaffForDate(brandProcess, date) {
  const rule = coverageRuleForDate(brandProcess, date);
  return rule ? rule.minimumStaff : 1;
}

function approvedLeaveFor(employeeId, date, leaves) {
  const key = dateKey(date);
  return leaves.some((leave) => (
    leave.employeeId === employeeId
    && leave.status === 'APPROVED'
    && dateKey(leave.startDate) <= key
    && dateKey(leave.endDate) >= key
  ));
}

function availabilityFor(employeeId, date, availabilityRecords) {
  const key = dateKey(date);
  return availabilityRecords.find((record) => (
    record.employeeId === employeeId && dateKey(record.date) === key
  )) || null;
}

module.exports = {
  dateKey,
  monthDates,
  monthRange,
  dayOfWeek,
  isOperational,
  coverageRuleForDate,
  minimumStaffForDate,
  approvedLeaveFor,
  availabilityFor,
};
