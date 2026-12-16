const {
  dateKey,
  monthDates,
  dayOfWeek,
  isOperational,
  coverageRuleForDate,
  minimumStaffForDate,
  approvedLeaveFor,
  availabilityFor,
} = require('./rosterRules');

function conflictSignature(conflict) {
  return [
    conflict.type,
    dateKey(conflict.date),
    conflict.employeeId || '',
    conflict.brandId || '',
    conflict.processId || '',
  ].join('|');
}

function validateRosterData(context) {
  const { roster, employees, brandProcesses, availability, leaves, holidays } = context;
  const employeeById = new Map(employees.map((employee) => [employee.id, employee]));
  const brandProcessById = new Map(brandProcesses.map((item) => [item.id, item]));
  const holidayDates = new Set(holidays.map((holiday) => dateKey(holiday.date)));
  const conflicts = [];
  const conflictKeys = new Set();
  const invalidEntryIds = new Set();
  const assignmentsByEmployeeDate = new Map();
  const entriesByDateAndProcess = new Map();
  const missingRequirementsReported = new Set();

  function addConflict(conflict) {
    const key = conflictSignature(conflict);
    if (conflictKeys.has(key)) return;
    conflictKeys.add(key);
    conflicts.push({
      rosterId: roster.id,
      rosterEntryId: conflict.rosterEntryId || null,
      type: conflict.type,
      severity: conflict.severity,
      date: new Date(`${dateKey(conflict.date)}T00:00:00.000Z`),
      employeeId: conflict.employeeId || null,
      brandId: conflict.brandId || null,
      processId: conflict.processId || null,
      explanation: conflict.explanation,
      suggestedAction: conflict.suggestedAction || null,
      suggestedEmployeeIds: conflict.suggestedEmployeeIds || [],
    });
  }

  function invalidateEntry(entry) {
    invalidEntryIds.add(entry.id);
  }

  for (const entry of roster.entries) {
    const key = dateKey(entry.date);
    const brandProcess = brandProcessById.get(entry.brandProcessId);
    const employee = employeeById.get(entry.employeeId);
    const keyForProcess = `${key}|${entry.brandProcessId}`;
    const processEntries = entriesByDateAndProcess.get(keyForProcess) || [];
    processEntries.push(entry);
    entriesByDateAndProcess.set(keyForProcess, processEntries);

    const employeeDateKey = `${entry.employeeId}|${key}`;
    const employeeEntries = assignmentsByEmployeeDate.get(employeeDateKey) || [];
    employeeEntries.push({ entry, brandProcess });
    assignmentsByEmployeeDate.set(employeeDateKey, employeeEntries);

    if (!brandProcess || !brandProcess.brand.isActive || !brandProcess.process.isActive) {
      invalidateEntry(entry);
      addConflict({
        type: 'UNCONFIGURED_ASSIGNMENT',
        severity: 'ERROR',
        date: entry.date,
        employeeId: entry.employeeId,
        brandId: brandProcess?.brandId,
        processId: brandProcess?.processId,
        rosterEntryId: entry.id,
        explanation: 'This roster assignment references an inactive or unconfigured brand-process combination.',
        suggestedAction: 'Configure an active brand-process combination and assign the employee to it.',
      });
      continue;
    }

    if (!employee || employee.status !== 'ACTIVE') {
      invalidateEntry(entry);
      addConflict({
        type: 'UNAVAILABLE',
        severity: 'ERROR',
        date: entry.date,
        employeeId: entry.employeeId,
        brandId: brandProcess.brandId,
        processId: brandProcess.processId,
        rosterEntryId: entry.id,
        explanation: 'An inactive or missing employee is assigned to this roster entry.',
        suggestedAction: 'Replace the assignment with an active eligible employee.',
      });
      continue;
    }

    if (!brandProcess.assignments.some((assignment) => assignment.employeeId === employee.id)) {
      invalidateEntry(entry);
      addConflict({
        type: 'UNCONFIGURED_ASSIGNMENT',
        severity: 'ERROR',
        date: entry.date,
        employeeId: employee.id,
        brandId: brandProcess.brandId,
        processId: brandProcess.processId,
        rosterEntryId: entry.id,
        explanation: 'The employee is not configured for this brand-process combination.',
        suggestedAction: 'Create the employee assignment or select an already assigned employee.',
      });
    }

    const weeklyOffs = employee.weeklyOffs || [];
    if (weeklyOffs.some((weeklyOff) => weeklyOff.dayOfWeek === dayOfWeek(entry.date))) {
      invalidateEntry(entry);
      addConflict({
        type: 'WEEKLY_OFF',
        severity: 'ERROR',
        date: entry.date,
        employeeId: employee.id,
        brandId: brandProcess.brandId,
        processId: brandProcess.processId,
        rosterEntryId: entry.id,
        explanation: 'The employee is scheduled on a configured weekly off.',
        suggestedAction: 'Reassign this work or update the employee weekly-off configuration.',
      });
    }

    if (approvedLeaveFor(employee.id, entry.date, leaves)) {
      invalidateEntry(entry);
      addConflict({
        type: 'APPROVED_LEAVE',
        severity: 'ERROR',
        date: entry.date,
        employeeId: employee.id,
        brandId: brandProcess.brandId,
        processId: brandProcess.processId,
        rosterEntryId: entry.id,
        explanation: 'The employee has approved leave on this date.',
        suggestedAction: 'Reassign the work to an available employee.',
      });
    }

    const availabilityRecord = availabilityFor(employee.id, entry.date, availability);
    if (availabilityRecord && ['UNAVAILABLE', 'COMP_OFF'].includes(availabilityRecord.status)) {
      invalidateEntry(entry);
      addConflict({
        type: 'UNAVAILABLE',
        severity: 'ERROR',
        date: entry.date,
        employeeId: employee.id,
        brandId: brandProcess.brandId,
        processId: brandProcess.processId,
        rosterEntryId: entry.id,
        explanation: availabilityRecord.status === 'COMP_OFF'
          ? 'The employee is taking a compensatory day off.'
          : 'The employee is marked unavailable on this date.',
        suggestedAction: 'Reassign the work or update the availability record if it is incorrect.',
      });
    }

    if (!isOperational(brandProcess, entry.date, holidayDates)) {
      invalidateEntry(entry);
      const onHoliday = holidayDates.has(key);
      addConflict({
        type: onHoliday ? 'PUBLIC_HOLIDAY' : 'NON_OPERATIONAL_DAY',
        severity: 'ERROR',
        date: entry.date,
        employeeId: employee.id,
        brandId: brandProcess.brandId,
        processId: brandProcess.processId,
        rosterEntryId: entry.id,
        explanation: onHoliday
          ? 'This brand-process is not operational on the applicable public holiday.'
          : 'This brand-process is not operational on this date.',
        suggestedAction: 'Remove the assignment or add a date-specific operating exception.',
      });
    }
  }

  for (const [, employeeEntries] of assignmentsByEmployeeDate) {
    const brandIds = new Set(
      employeeEntries.filter((item) => item.brandProcess).map((item) => item.brandProcess.brandId),
    );
    if (brandIds.size <= 1) continue;
    for (const { entry } of employeeEntries) invalidateEntry(entry);
    const first = employeeEntries.find((item) => item.brandProcess);
    const employee = first ? employeeById.get(first.entry.employeeId) : null;
    const brandNames = [...new Set(
      employeeEntries
        .filter((item) => item.brandProcess)
        .map((item) => item.brandProcess.brand.name),
    )];
    addConflict({
      type: 'INCOMPATIBLE_ASSIGNMENT',
      severity: 'ERROR',
      date: first.entry.date,
      employeeId: first.entry.employeeId,
      brandId: first.brandProcess.brandId,
      processId: first.brandProcess.processId,
      rosterEntryId: first.entry.id,
      explanation: `${employee?.firstName || 'The employee'} is assigned to multiple brands on the same date: ${brandNames.join(', ')}.`,
      suggestedAction: 'Keep the employee on one brand for this date and reassign the other work.',
    });
  }

  const assignedCountByDateAndProcess = new Map();
  const workloadByEmployee = new Map();
  const employeesWithAssignments = new Set(
    brandProcesses
      .filter((brandProcess) => brandProcess.brand.isActive && brandProcess.process.isActive)
      .flatMap((brandProcess) => brandProcess.assignments.map((assignment) => assignment.employeeId))
      .filter((employeeId) => employeeById.get(employeeId)?.status === 'ACTIVE'),
  );
  for (const employeeId of employeesWithAssignments) workloadByEmployee.set(employeeId, 0);
  const workedDates = new Map();
  for (const entry of roster.entries) {
    const brandProcess = brandProcessById.get(entry.brandProcessId);
    const employee = employeeById.get(entry.employeeId);
    if (!brandProcess || !employee || invalidEntryIds.has(entry.id)) continue;
    const key = `${dateKey(entry.date)}|${entry.brandProcessId}`;
    const employeesForProcess = assignedCountByDateAndProcess.get(key) || new Set();
    employeesForProcess.add(employee.id);
    assignedCountByDateAndProcess.set(key, employeesForProcess);
    const dates = workedDates.get(employee.id) || new Set();
    dates.add(dateKey(entry.date));
    workedDates.set(employee.id, dates);
  }
  for (const employeeId of employeesWithAssignments) {
    workloadByEmployee.set(employeeId, workedDates.get(employeeId)?.size || 0);
  }

  for (const date of monthDates(roster.year, roster.month)) {
    const key = dateKey(date);
    for (const brandProcess of brandProcesses) {
      if (!brandProcess.brand.isActive || !brandProcess.process.isActive) continue;
      if (!isOperational(brandProcess, date, holidayDates)) continue;

      const requirement = coverageRuleForDate(brandProcess, date);
      if (!requirement && !missingRequirementsReported.has(brandProcess.id)) {
        missingRequirementsReported.add(brandProcess.id);
        addConflict({
          type: 'COVERAGE_MISSING',
          severity: 'ERROR',
          date,
          brandId: brandProcess.brandId,
          processId: brandProcess.processId,
          explanation: 'No staffing requirement applies to this operational date; one employee is assumed until a requirement is configured.',
          suggestedAction: 'Configure a baseline or weekday-specific minimum staffing requirement.',
        });
      }

      const minimumStaff = requirement ? requirement.minimumStaff : 1;
      const assignedEmployees = assignedCountByDateAndProcess.get(`${key}|${brandProcess.id}`) || new Set();
      const assigned = assignedEmployees.size;
      if (assigned < minimumStaff) {
        const suggestedEmployeeIds = brandProcess.assignments
          .map((assignment) => employeeById.get(assignment.employeeId))
          .filter((employee) => {
            if (!employee || employee.status !== 'ACTIVE' || assignedEmployees.has(employee.id)) return false;
            if ((employee.weeklyOffs || []).some((off) => off.dayOfWeek === dayOfWeek(date))) return false;
            if (approvedLeaveFor(employee.id, date, leaves)) return false;
            const availabilityRecord = availabilityFor(employee.id, date, availability);
            if (availabilityRecord && ['UNAVAILABLE', 'COMP_OFF'].includes(availabilityRecord.status)) return false;
            const existingAssignments = assignmentsByEmployeeDate.get(`${employee.id}|${key}`) || [];
            return existingAssignments.every((item) => (
              !item.brandProcess || item.brandProcess.brandId === brandProcess.brandId
            ));
          })
          .map((employee) => employee.id)
          .sort();
        addConflict({
          type: 'INSUFFICIENT_STAFFING',
          severity: 'ERROR',
          date,
          brandId: brandProcess.brandId,
          processId: brandProcess.processId,
          explanation: `Required ${minimumStaff} eligible employee(s), but only ${assigned} eligible assignment(s) are present.`,
          suggestedAction: 'Assign another eligible employee or adjust the staffing requirement.',
          suggestedEmployeeIds,
        });
      }
    }
  }

  for (const [employeeDateKey, employeeEntries] of assignmentsByEmployeeDate) {
    const [employeeId, key] = employeeDateKey.split('|');
    const employee = employeeById.get(employeeId);
    if (!employee) continue;
    const weekday = dayOfWeek(key);
    const preferredOff = (employee.preferences || []).some((item) => (
      item.dayOfWeek === weekday && item.preference === 'PREFERRED_WEEKLY_OFF'
    ));
    if (preferredOff) {
      const first = employeeEntries.find((item) => item.brandProcess);
      addConflict({
        type: 'PREFERENCE_VIOLATION',
        severity: 'WARNING',
        date: key,
        employeeId,
        brandId: first?.brandProcess?.brandId,
        processId: first?.brandProcess?.processId,
        rosterEntryId: first?.entry.id,
        explanation: 'The employee is scheduled on a preferred weekly-off day.',
        suggestedAction: 'Consider another eligible employee if coverage permits.',
      });
    }
  }

  for (const employee of employees) {
    if (employee.status !== 'ACTIVE') continue;
    const preferences = employee.preferences || [];
    const weeklyOffs = employee.weeklyOffs || [];
    const preferredWorkdays = preferences.filter((item) => (
      item.preference === 'PREFERRED_WORKING_DAY'
    ));
    for (const preference of preferredWorkdays) {
      for (const date of monthDates(roster.year, roster.month)) {
        if (dayOfWeek(date) !== preference.dayOfWeek) continue;
        const key = dateKey(date);
        if (assignmentsByEmployeeDate.has(`${employee.id}|${key}`)) continue;
        if (weeklyOffs.some((item) => item.dayOfWeek === preference.dayOfWeek)) continue;
        if (approvedLeaveFor(employee.id, date, leaves)) continue;
        const availabilityRecord = availabilityFor(employee.id, date, availability);
        if (availabilityRecord && ['UNAVAILABLE', 'COMP_OFF'].includes(availabilityRecord.status)) continue;

        const unmetProcess = brandProcesses.find((brandProcess) => {
          if (!brandProcess.brand.isActive || !brandProcess.process.isActive) return false;
          if (!brandProcess.assignments.some((item) => item.employeeId === employee.id)) return false;
          if (!isOperational(brandProcess, date, holidayDates)) return false;
          const assigned = assignedCountByDateAndProcess.get(`${key}|${brandProcess.id}`)?.size || 0;
          return assigned < minimumStaffForDate(brandProcess, date);
        });
        if (unmetProcess) {
          addConflict({
            type: 'PREFERENCE_VIOLATION',
            severity: 'WARNING',
            date,
            employeeId: employee.id,
            brandId: unmetProcess.brandId,
            processId: unmetProcess.processId,
            explanation: 'The employee preferred to work on this day and was eligible for an uncovered requirement.',
            suggestedAction: 'Consider assigning the employee if it does not create a hard conflict.',
          });
        }
      }
    }
  }

  const workloadEntries = [...workloadByEmployee.entries()];
  if (workloadEntries.length > 1) {
    const values = workloadEntries.map(([, count]) => count);
    const total = values.reduce((sum, value) => sum + value, 0);
    const average = total / values.length;
    const minimum = Math.min(...values);
    const maximum = Math.max(...values);
    if (maximum - minimum > Math.max(3, Math.ceil(average * 0.5))) {
      const [employeeId] = workloadEntries
        .filter(([, count]) => count === maximum)
        .sort(([left], [right]) => left.localeCompare(right))[0];
      addConflict({
        type: 'FAIRNESS',
        severity: 'WARNING',
        date: monthDates(roster.year, roster.month)[0],
        employeeId,
        explanation: `This employee has ${maximum} scheduled workday(s), while the assigned-team average is ${average.toFixed(1)}.`,
        suggestedAction: 'Review workload distribution across the assigned team.',
      });
    }
  }

  conflicts.sort((left, right) => (
    dateKey(left.date).localeCompare(dateKey(right.date))
    || left.severity.localeCompare(right.severity)
    || left.type.localeCompare(right.type)
    || (left.employeeId || '').localeCompare(right.employeeId || '')
  ));
  const errors = conflicts.filter((conflict) => conflict.severity === 'ERROR');
  const warnings = conflicts.filter((conflict) => conflict.severity === 'WARNING');
  return {
    isValid: errors.length === 0,
    errorCount: errors.length,
    warningCount: warnings.length,
    conflicts,
  };
}

function newlyIntroducedHardConflicts(before, after) {
  const existing = new Map(
    before.conflicts
      .filter((conflict) => conflict.severity === 'ERROR')
      .map((conflict) => [conflictSignature(conflict), conflict.explanation]),
  );
  return after.conflicts.filter((conflict) => (
    conflict.severity === 'ERROR'
    && (
      !existing.has(conflictSignature(conflict))
      || existing.get(conflictSignature(conflict)) !== conflict.explanation
    )
  ));
}

module.exports = {
  validateRosterData,
  conflictSignature,
  newlyIntroducedHardConflicts,
};
