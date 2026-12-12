const dateLabel = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const monthLabel = new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
const schoolDate = new Intl.DateTimeFormat("en-CA", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Kolkata" });

export function schoolDateLabel(today) {
  return dateLabel.format(new Date(today + "T00:00:00Z"));
}

export function getOverviewData(data, session) {
  const today = data.today || schoolDate.format(new Date());
  const sections = data.sections.filter((section) => section.sessionId === session?.id);
  const classIds = new Set(sections.map((section) => section.classId));
  const staff = data.staff.filter((person) => person.isActive && person.isAccountActive);
  const staffIds = new Set(staff.map((person) => person.id));
  const assignedSectionIds = new Set(data.assignments.filter((assignment) => staffIds.has(assignment.staffId)).map((assignment) => assignment.sectionId));
  const unassigned = sections.filter((section) => !assignedSectionIds.has(section.id)).length;
  const classesWithoutSections = data.classes.length - classIds.size;
  const unlinkedTeachers = data.accounts.filter((account) => account.roles.includes("teacher")).length;
  const actions = [];

  if (!session) {
    actions.push({ id: "sessions", title: "Add an academic session", detail: "Set the school year dates", action: "Add", destination: { page: "setup", tab: "sessions", create: true } });
  }
  if (session && session.status !== "closed") {
    if (!data.classes.length) {
      actions.push({ id: "classes", title: "Create classes and sections", detail: session.name, action: "Add", destination: { page: "setup", tab: "classes", create: true } });
    } else if (classesWithoutSections) {
      actions.push({ id: "sections", title: `${classesWithoutSections} ${classesWithoutSections === 1 ? "class needs" : "classes need"} sections`, detail: session.name, action: "Open", destination: { page: "setup", tab: "classes" } });
    }
    if (unassigned) actions.push({ id: "assignments", title: `${unassigned} ${unassigned === 1 ? "section needs" : "sections need"} a teacher`, detail: session.name, action: "Assign", destination: { page: "setup", tab: "assignments" } });
  }
  if (unlinkedTeachers) actions.push({ id: "staff", title: `Link ${unlinkedTeachers} teacher ${unlinkedTeachers === 1 ? "account" : "accounts"}`, detail: "Staff directory", action: "Link", destination: { page: "setup", tab: "staff" } });

  const events = data.sessions.flatMap((item) => {
    const dates = [];
    if (item.startDate >= today && item.status !== "closed") dates.push({ date: item.startDate, title: `${item.name} begins` });
    if (item.endDate >= today && item.status !== "closed") dates.push({ date: item.endDate, title: `${item.name} ends` });
    return dates;
  }).sort((left, right) => left.date.localeCompare(right.date)).slice(0, 3).map((event) => ({
    ...event, day: event.date.slice(-2), month: monthLabel.format(new Date(event.date + "T00:00:00Z")),
  }));

  return { today, staff, sections, actions, events };
}
