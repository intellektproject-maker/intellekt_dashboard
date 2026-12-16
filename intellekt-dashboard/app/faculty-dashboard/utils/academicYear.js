export const ACADEMIC_YEAR_OPTIONS = Array.from(
  { length: new Date().getFullYear() + 5 - 2020 + 1 },
  (_, index) => {
    const startYear = 2020 + index;
    return {
      value: String(startYear),
      label: `${startYear}–${String(startYear + 1).slice(-2)}`,
    };
  }
);

export function filterStudentsByAcademicYear(students, startYear) {
  if (!Array.isArray(students) || !startYear) return [];
  const prefix = String(startYear).slice(-2);
  return students.filter((student) =>
    String(student?.roll_no || "").trim().toUpperCase().startsWith(prefix)
  );
}
