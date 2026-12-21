'use client';

import { useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { ACADEMIC_YEAR_OPTIONS, filterStudentsByAcademicYear } from '../utils/academicYear';

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ||
  'https://responsible-wonder-production.up.railway.app';

const FALLBACK_CLASSES = ['CBSE-12', 'CBSE-10', 'ISC-12', 'SB-12', 'SB-10', 'ICSE-10'];

const subjectMap = {
  MATHS: 1,
  PHYSICS: 2,
};

function splitClassBoard(value) {
  const parts = String(value || '').split('-');
  return {
    board: parts[0] || '',
    className: parts.slice(1).join('-') || '',
  };
}

function EnterAttendancePageInner() {
  const searchParams = useSearchParams();
  const facultyId = searchParams.get('id');

  const [classOptions, setClassOptions] = useState(FALLBACK_CLASSES);
  const [classBoard, setClassBoard] = useState('');
  const [subject, setSubject] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [isSunday, setIsSunday] = useState(false);
  const [students, setStudents] = useState([]);
  const [attendance, setAttendance] = useState({});
  const [loading, setLoading] = useState(false);
  const [classesLoading, setClassesLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showPopup, setShowPopup] = useState(false);
  const [absentees, setAbsentees] = useState([]);
  const [attendanceFrozen, setAttendanceFrozen] = useState(false);
  const [editingKeys, setEditingKeys] = useState({});
  const [editRequests, setEditRequests] = useState([]);
  const [selectedAcademicYear, setSelectedAcademicYear] = useState('');

  useEffect(() => {
    setSelectedDate(new Date().toISOString().split('T')[0]);
    fetchClasses();
  }, []);

  async function fetchClasses() {
    try {
      setClassesLoading(true);

      const res = await fetch(`${API_BASE}/classes`, { cache: 'no-store' });
      const data = await res.json();

      if (!res.ok || !Array.isArray(data)) {
        setClassOptions(FALLBACK_CLASSES);
        return;
      }

      const formatted = data
        .map((item) => {
          const board = item.board || '';
          const className = item.class || '';
          if (!board || !className) return null;
          return `${board}-${className}`;
        })
        .filter(Boolean);

      const unique = [...new Set(formatted)];
      setClassOptions(unique.length > 0 ? unique : FALLBACK_CLASSES);
    } catch (err) {
      console.error('Fetch classes error:', err);
      setClassOptions(FALLBACK_CLASSES);
    } finally {
      setClassesLoading(false);
    }
  }

  async function loadStudents(academicYearOverride = selectedAcademicYear) {
  const yearToUse = String(academicYearOverride || '').trim();
  if (!yearToUse) {
    alert('Please select academic year');
    return;
  }

  if (!selectedDate) {
    alert('Please select a date');
    return;
  }

  if (!isSunday && (!classBoard || !subject)) {
    alert('Please select class, subject and date');
    return;
  }

  try {
    setLoading(true);
    setStudents([]);
    setAttendance({});
    setAttendanceFrozen(false);
    setEditingKeys({});
    setEditRequests([]);

    let params = new URLSearchParams();

    params.append('date', selectedDate);

    if (!isSunday) {
      const { board, className } = splitClassBoard(classBoard);
      const subjectId = subjectMap[subject];

      params.append('class', className);
      params.append('board', board);
      params.append('subject_id', subjectId);
    }

    const res = await fetch(
      `${API_BASE}/attendance-students?${params.toString()}`,
      {
        cache: 'no-store',
      }
    );

    const data = await res.json();

    if (!res.ok) {
      alert(data.error || 'Failed to load students');
      return;
    }

    const studentList = filterStudentsByAcademicYear(data.students || [], yearToUse);

    setStudents(studentList);

    const map = {};
    const hasSavedAttendance = studentList.some(
      (student) => ['Present', 'Absent'].includes(student.attendance_status)
    );

    studentList.forEach((student) => {
      const key = isSunday
        ? `${student.roll_no}_${student.subject_id}`
        : student.roll_no;
      map[key] = student.attendance_status || 'Present';
    });

    setAttendance(map);
    setAttendanceFrozen(hasSavedAttendance);

    if (facultyId) {
      const requestsResponse = await fetch(
        API_BASE + '/record-edit-requests/mine?facultyId=' + encodeURIComponent(facultyId),
        { cache: 'no-store' }
      );
      const requestsData = await requestsResponse.json();
      if (requestsResponse.ok && Array.isArray(requestsData)) setEditRequests(requestsData);
    }

  } catch (err) {
    console.error('Load students error:', err);
    alert('Failed to load students');
  } finally {
    setLoading(false);
  }
}

  function getAttendanceKey(student) {
    return isSunday ? `${student.roll_no}_${student.subject_id}` : student.roll_no;
  }

  function getStudentEditRequest(student) {
    const subjectId = isSunday ? student.subject_id : subjectMap[subject];
    return editRequests.find((request) =>
      request.record_type === 'attendance' &&
      String(request.roll_no).trim().toUpperCase() === String(student.roll_no).trim().toUpperCase() &&
      Number(request.subject_id) === Number(subjectId) &&
      String(request.attendance_date).slice(0, 10) === selectedDate &&
      ['Pending', 'Approved'].includes(request.status)
    );
  }

  function handleAttendanceChange(rollNo, value) {
    setAttendance((prev) => ({ ...prev, [rollNo]: value }));
  }

  function beginAttendanceEdit(student) {
    const key = getAttendanceKey(student);
    setEditingKeys((prev) => ({ ...prev, [key]: true }));
  }

  function cancelAttendanceEdit(student) {
    const key = getAttendanceKey(student);
    setAttendance((prev) => ({ ...prev, [key]: student.attendance_status || 'Present' }));
    setEditingKeys((prev) => ({ ...prev, [key]: false }));
  }

  async function requestAttendanceEdit(student, requestedValue) {
    const key = getAttendanceKey(student);
    const request = getStudentEditRequest(student);
    if (request?.status === 'Pending') {
      alert('An edit request is already waiting for admin approval.');
      return;
    }
    if (!['Present', 'Absent'].includes(requestedValue)) return;
    if (requestedValue === student.attendance_status) {
      alert('Select a different attendance status before requesting an edit.');
      return;
    }
    try {
      const response = await fetch(API_BASE + '/record-edit-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          facultyId,
          recordType: 'attendance',
          roll_no: student.roll_no,
          subject_id: isSunday ? student.subject_id : subjectMap[subject],
          attendance_date: selectedDate,
          requested_value: requestedValue,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        alert(data.error || 'Failed to send attendance edit request.');
        return;
      }
      setEditRequests((prev) => [...prev, data.request]);
      setEditingKeys((prev) => ({ ...prev, [key]: false }));
      setAttendance((prev) => ({ ...prev, [key]: student.attendance_status }));
      alert(data.message || 'Edit request sent to the admin. Attendance remains unchanged until approval.');
    } catch (error) {
      console.error('Attendance edit request error:', error);
      alert('Failed to send attendance edit request.');
    }
  }

  async function applyApprovedAttendanceEdit(student, request, newValue) {
    const key = getAttendanceKey(student);
    newValue = newValue || attendance[key] || student.attendance_status;
    if (newValue === student.attendance_status) {
      alert('Select the new attendance status before applying the approved edit.');
      return;
    }
    try {
      const response = await fetch(API_BASE + '/record-edit-requests/' + request.id + '/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ facultyId, newValue }),
      });
      const data = await response.json();
      if (!response.ok) {
        alert(data.error || 'Could not apply the approved attendance edit.');
        return;
      }
      setStudents((prev) => prev.map((item) =>
        getAttendanceKey(item) === key ? { ...item, attendance_status: newValue } : item
      ));
      setAttendance((prev) => ({ ...prev, [key]: newValue }));
      setEditRequests((prev) => prev.filter((item) => item.id !== request.id));
      setEditingKeys((prev) => ({ ...prev, [key]: false }));
      alert(data.message || 'Approved attendance edit applied successfully.');
    } catch (error) {
      console.error('Apply approved attendance edit error:', error);
      alert('Could not apply the approved attendance edit.');
    }
  }

  function markAllPresent() {
  const map = {};

  students.forEach((student) => {
    const key = isSunday
      ? `${student.roll_no}_${student.subject_id}`
      : student.roll_no;

    map[key] = 'Present';
  });

  setAttendance(map);
}

  function handlePreview() {
    if (students.length === 0) {
      alert('Please load students first');
      return;
    }

   const absentList = students.filter((student) => {
  const key = isSunday
    ? `${student.roll_no}_${student.subject_id}`
    : student.roll_no;

  return attendance[key] === 'Absent';
}); 

    setAbsentees(absentList);
    setShowPopup(true);
  }
  
  function resetForm() {
  const today = new Date().toISOString().split('T')[0];

  setClassBoard('');
  setSubject('');
  setStudents([]);
  setAttendance({});
  setAttendanceFrozen(false);
  setEditingKeys({});
  setEditRequests([]);
  setShowPopup(false);
  setAbsentees([]);
  setSelectedDate(today);

  const day = new Date(today).getDay();
  setIsSunday(day === 0);
}

  async function submitAttendance(overwrite = false) {
    if (students.length === 0) {
      alert('No students loaded');
      return;
    }

    try {
      setSubmitting(true);

     const records = students.map((student) => {
  const key = isSunday
    ? `${student.roll_no}_${student.subject_id}`
    : student.roll_no;

  return {
    roll_no: student.roll_no,
    subject_id: student.subject_id,
    status: attendance[key] || 'Present',
  };
});

      const res = await fetch(`${API_BASE}/attendance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
       body: JSON.stringify({
  records,
  subject: isSunday ? null : subjectMap[subject],
  facultyId,
  date: selectedDate,
  overwrite,
}),
      });

      const data = await res.json();

      if (!res.ok) {
        if (data.duplicateFound) {
          const confirmOverwrite = window.confirm(
            'Attendance already exists. Overwrite?'
          );

          if (confirmOverwrite) {
            await submitAttendance(true);
          }

          return;
        }

        alert(data.error || 'Failed to save attendance');
        return;
      }

      alert(`Attendance saved successfully by ${facultyId}`);
      resetForm();
    } catch (err) {
      console.error('Submit error:', err);
      alert('Failed to submit attendance');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="p-6 md:p-10 min-h-[80vh] bg-gray-50">
      <h1 className="text-2xl md:text-3xl font-bold text-blue-800 mb-6">
        Enter Attendance
      </h1>

      <div className="bg-white shadow-md rounded-xl border border-gray-200 p-6 mb-6">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          <select
            value={selectedAcademicYear}
            onChange={(e) => {
              const value = e.target.value;
              setSelectedAcademicYear(value);
              if (value && selectedDate && (isSunday || (classBoard && subject))) {
                loadStudents(value);
              } else {
                setStudents([]);
                setAttendance({});
                setAttendanceFrozen(false);
              }
            }}
            className="border rounded-lg px-4 py-3"
          >
            <option value=''>Select Academic Year</option>
            {ACADEMIC_YEAR_OPTIONS.map((year) => (
              <option key={year.value} value={year.value}>{year.label}</option>
            ))}
          </select>

          <select
            value={classBoard}
            disabled={isSunday}
            onChange={(e) => setClassBoard(e.target.value)}
            className="border rounded-lg px-4 py-3"
          >
            <option value="">
              {classesLoading ? 'Loading Classes...' : 'Select Class'}
            </option>

            {classOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>

          <select
            value={subject}
            disabled={isSunday}
            onChange={(e) => setSubject(e.target.value)}
            className="border rounded-lg px-4 py-3"
          >
            <option value="">Select Subject</option>
            <option value="MATHS">MATHS</option>
            <option value="PHYSICS">PHYSICS</option>
          </select>

          <input
            type="date"
            value={selectedDate}
          onChange={(e) => {
  const value = e.target.value;

  const today = new Date().toISOString().split('T')[0];

  if (value > today) {
    alert('Future attendance dates are not allowed');
    return;
  }

  const day = new Date(value).getDay();

  setIsSunday(day === 0);
  setSelectedDate(value);

  if (day === 0) {
    setClassBoard('');
    setSubject('');
  }
}}
            className="border rounded-lg px-4 py-3"
          />

          <button
            onClick={loadStudents}
            disabled={loading}
            className="bg-blue-700 text-white rounded-lg px-4 py-3 hover:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? 'Loading...' : 'Load Students'}
          </button>
        </div>
            </div>

      {isSunday && (
        <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 p-3 text-blue-800">
          Sunday detected. Test attendance mode is active.
        </div>
      )}

      {loading && <p className="text-gray-600">Loading students...</p>}

      {!loading && students.length > 0 && (
        <div className="bg-white shadow-md rounded-xl border border-gray-200 p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            {attendanceFrozen ? (
              <p className="text-amber-700 font-medium">
                Attendance is saved and locked for {selectedDate}. Request admin approval to make changes.
              </p>
            ) : <span />}
            {!attendanceFrozen && (
              <button onClick={markAllPresent} className="bg-blue-700 text-white px-5 py-2 rounded-lg hover:bg-blue-800">
                Mark All as Present
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[900px]">
              <thead>
                <tr className="bg-blue-700 text-white">
                  <th className="p-3 text-left">Roll No</th>
                  <th className="p-3 text-left">Name</th>
                  {isSunday && (
                    <>
                      <th className="p-3 text-left">Board-Class</th>
                      <th className="p-3 text-left">Subject</th>
                      <th className="p-3 text-left">Test Code</th>
                    </>
                  )}
                  <th className="p-3 text-left">Status</th>
                  <th className="p-3 text-left">Entered/Updated By</th>
                  {attendanceFrozen && <th className="p-3 text-left">Request Edit</th>}
                </tr>
              </thead>
              <tbody>
                {students.map((student, index) => {
                  const key = getAttendanceKey(student);
                  const request = getStudentEditRequest(student);
                  const approved = request?.status === 'Approved';
                  return (
                    <tr
                      key={key}
                      className={index % 2 === 0 ? 'bg-gray-50 border-b' : 'bg-white border-b'}
                    >
                      <td className="p-3 font-semibold">{student.roll_no}</td>
                      <td className="p-3">{student.name}</td>
                      {isSunday && (
                        <>
                          <td className="p-3">{student.board}-{student.class}</td>
                          <td className="p-3">{student.subject_id === 1 ? 'MATHS' : 'PHYSICS'}</td>
                          <td className="p-3 font-medium">{student.test_code || '-'}</td>
                        </>
                      )}
                      <td className="p-3">
                        <div className="flex flex-wrap items-center gap-3">
                          {['Present', 'Absent'].map((status) => (
                            <label key={status} className={`inline-flex items-center gap-2 ${attendanceFrozen && !approved ? 'text-gray-500' : 'cursor-pointer'}`}>
                              <input
                                type="radio"
                                name={`attendance-${key}`}
                                value={status}
                                checked={(attendance[key] || 'Present') === status}
                                disabled={attendanceFrozen && !approved}
                                onChange={(e) => handleAttendanceChange(key, e.target.value)}
                                className="h-4 w-4 accent-blue-700"
                              />
                              <span>{status}</span>
                            </label>
                          ))}
                        </div>
                      </td>
                      <td className="p-3 text-xs text-gray-600">
                        {student.attendance_status ? <>{student.attendance_edited_by_name || student.attendance_updated_by_name || '-'}<br />{student.attendance_edited_at || student.attendance_marked_at ? new Date(student.attendance_edited_at || student.attendance_marked_at).toLocaleString() : '-'}</> : '-'}
                      </td>
                      {attendanceFrozen && (
                        <td className="p-3">
                          {request?.status === 'Pending' ? (
                            <span className="text-amber-700 font-medium">Request Pending</span>
                          ) : approved ? (
                            <button
                              onClick={() => applyApprovedAttendanceEdit(student, request)}
                              disabled={(attendance[key] || 'Present') === student.attendance_status}
                              className="bg-green-600 text-white px-3 py-2 rounded disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              Apply Approved Edit
                            </button>
                          ) : (
                            <select
                              className="border rounded px-3 py-1 bg-white"
                              value=""
                              onChange={(e) => {
                                const requestedValue = e.target.value;
                                if (requestedValue) requestAttendanceEdit(student, requestedValue);
                              }}
                            >
                              <option value="">Request Edit</option>
                              <option value="Present">Change to Present</option>
                              <option value="Absent">Change to Absent</option>
                            </select>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {!attendanceFrozen && (
            <button onClick={handlePreview} className="mt-6 bg-blue-700 text-white px-6 py-3 rounded-lg hover:bg-blue-800">
              Preview & Submit
            </button>
          )}
        </div>
      )}

      {!loading &&
  students.length === 0 &&
  (isSunday || (classBoard && subject)) && (
    <p className="text-gray-500">No students loaded.</p>
)}

      {showPopup && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center px-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-lg">
            <h2 className="text-2xl font-bold text-blue-800 mb-2">
              Absentees Preview
            </h2>

            <p className="text-gray-600 mb-4">
              Attendance marked by <b>{facultyId}</b>
            </p>

            {absentees.length === 0 ? (
              <p className="text-gray-600 mb-4">
                No absentees. All students are present.
              </p>
            ) : (
              <ul className="list-disc list-inside mb-4 text-gray-700">
                {absentees.map((student) => (
                  <li key={student.roll_no}>
                    {student.roll_no} - {student.name}
                  </li>
                ))}
              </ul>
            )}

            <div className="flex gap-3">
              <button
                onClick={() => setShowPopup(false)}
                disabled={submitting}
                className="px-5 py-2 rounded-lg border"
              >
                Cancel
              </button>

              <button
                onClick={() => {
  if (submitting) return;
  submitAttendance(false);
}}
                disabled={submitting}
                className="px-5 py-2 rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {submitting ? 'Submitting...' : 'Submit Attendance'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function EnterAttendancePage() {
  return (
    <Suspense fallback={<div className="p-6">Loading...</div>}>
      <EnterAttendancePageInner />
    </Suspense>
  );
}