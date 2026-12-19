"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ||
  process.env.NEXT_PUBLIC_API_URL ||
  "https://responsible-wonder-production.up.railway.app";

const ADMIN_IDS = ["IG001", "IG002"];

async function api(path, options = {}) {
  const response = await fetch(API_BASE + path, {
    cache: "no-store",
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || "Request failed");
  }

  return data;
}

function Card({ children, className = "" }) {
  return (
    <div
      className={
        "bg-white shadow-md rounded-xl border border-gray-200 p-6 " +
        className
      }
    >
      {children}
    </div>
  );
}

function formatDate(value) {
  if (!value) return "-";
  const raw = String(value).slice(0, 10);
  const parts = raw.split("-");
  if (parts.length === 3 && parts.every((part) => /^\\d+$/.test(part))) {
    return parts[2] + "/" + parts[1] + "/" + parts[0];
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleDateString("en-IN");
}

function formatTime(value) {
  if (!value) return "-";
  const raw = String(value).trim();
  const match = raw.match(/^(\\d{1,2}):(\\d{2})/);
  if (!match) return raw;
  const hour24 = Number(match[1]);
  const hour12 = hour24 % 12 || 12;
  return hour12 + ":" + match[2] + (hour24 >= 12 ? " PM" : " AM");
}

function normalizeStudent(row) {
  return {
    ...row,
    marks_obtained:
      row.marks_obtained === null || row.marks_obtained === undefined
        ? ""
        : String(row.marks_obtained),
    remarks:
      row.remarks === null || row.remarks === undefined
        ? ""
        : String(row.remarks),
  };
}

function parseTestBatchCode(value) {
  const code = String(value || "").trim().toUpperCase().replace(/\s+/g, "");

  // Test codes normally encode marks with two digits (for example S12P70).
  // Explicitly support the three-digit 140-mark category without consuming
  // numeric suffixes used by existing two-digit-mark test codes.
  const match = code.match(/^([SCI])(\d{2})([MP])(106|140|\d{2})(?!\d)/);

  if (!match) return null;

  const [, boardCode, classCode, subjectCode, marksCode] = match;
  const totalMarks = Number(marksCode);

  let duration = "";
  if ([35, 40, 50].includes(totalMarks)) duration = 90;
  if ([70, 80, 90, 106, 140].includes(totalMarks)) duration = 180;

  return {
    board:
      boardCode === "S"
        ? "State Board"
        : boardCode === "C"
          ? "CBSE"
          : "ISC",
    className: classCode,
    subject: subjectCode === "M" ? "Mathematics" : "Physics",
    totalMarks,
    duration,
    baseCode: code.slice(0, match[0].length),
  };
}

export default function TestBatchTestManagement({ initialSection = "", standalone = false } = {}) {
  const router = useRouter();
  const params = useSearchParams();
  const adminId = (params.get("id") || "").toUpperCase().trim();

  const [tests, setTests] = useState([]);
  const [eligibleTests, setEligibleTests] = useState([]);
  const [admissionStudents, setAdmissionStudents] = useState([]);
  const [testSeries, setTestSeries] = useState([]);
  const [section, setSection] = useState(initialSection);

  const [scheduleForm, setScheduleForm] = useState({
    test_code: "",
    test_series_id: "",
    subject_name: "",
    test_date: "",
    writing_date: "",
    slot_start: "",
    slot_end: "",
    duration_minutes: "",
    total_marks: "",
    portion: "",
    chapter: "",
    application_open_date: "",
    application_close_date: "",
    writing_close_date: "",
    status: "Scheduled",
  });

  // Automatically populate subject, total marks, duration and chapter
  // whenever a complete Test Batch code is entered.
  useEffect(() => {
    const parsed = parseTestBatchCode(scheduleForm.test_code);
    if (!parsed) return;

    setScheduleForm((current) => ({
      ...current,
      subject_name: parsed.subject,
      total_marks: String(parsed.totalMarks),
      duration_minutes: parsed.duration ? String(parsed.duration) : "",
    }));
  }, [scheduleForm.test_code]);

  const [selectedMarkTest, setSelectedMarkTest] = useState("");
  const [markSeriesFilter, setMarkSeriesFilter] = useState("");
  const [markSubjectFilter, setMarkSubjectFilter] = useState("");
  const [markBoardFilter, setMarkBoardFilter] = useState("");
  const [markClassFilter, setMarkClassFilter] = useState("");
  const [markBoardOptions, setMarkBoardOptions] = useState([]);
  const [markClassOptions, setMarkClassOptions] = useState([]);
  const [markTest, setMarkTest] = useState(null);
  const [students, setStudents] = useState([]);
  const [originalStudents, setOriginalStudents] = useState([]);
  const [selectedWritingDate, setSelectedWritingDate] = useState("");
  const [testBatchEditRequests, setTestBatchEditRequests] = useState([]);
  const [editingMarkRoll, setEditingMarkRoll] = useState("");
  const [overallBulkEditing, setOverallBulkEditing] = useState(false);
  const [scheduleEditRequestId, setScheduleEditRequestId] = useState(null);
  const markWritingDates = useMemo(() => [...new Set(students.map((student) => String(student.registered_writing_date || "").slice(0, 10)).filter(Boolean))].sort(), [students]);
  const visibleMarkStudents = useMemo(() => selectedWritingDate ? students.filter((student) => String(student.registered_writing_date || "").slice(0, 10) === selectedWritingDate) : students, [students, selectedWritingDate]);

  const [editingTest, setEditingTest] = useState(null);
  const [settingsForm, setSettingsForm] = useState({
    status: "Scheduled",
    total_marks: "",
    test_date: "",
    writing_date: "",
    slot_start: "",
    slot_end: "",
    duration_minutes: "",
    portion: "",
    chapter: "",
    application_open_date: "",
    application_close_date: "",
  });

  const [registeredStudentTest, setRegisteredStudentTest] = useState("");
  const [registeredBoardFilter, setRegisteredBoardFilter] = useState("");
  const [registeredClassFilter, setRegisteredClassFilter] = useState("");
  const [registeredSeriesFilter, setRegisteredSeriesFilter] = useState("");
  const [registeredStudents, setRegisteredStudents] = useState([]);
  const [loadingRegisteredStudents, setLoadingRegisteredStudents] = useState(false);
  const [postTestTests, setPostTestTests] = useState([]);
  const [selectedPostTest, setSelectedPostTest] = useState("");
  const [postTest, setPostTest] = useState(null);
  const [postTestForm, setPostTestForm] = useState({
    manual_mark_entry_enabled: true,
    bulk_mark_upload_enabled: false,
    passing_percentage: 40,
    grade_boundaries: { A: 90, B: 75, C: 60, D: 40 },
    result_publication_mode: "approval",
    show_detailed_breakdown: false,
    reevaluation_enabled: false,
    lock_marks_after_final_submission: true,
    post_test_export_enabled: true,
  });
  const [loadingPostTest, setLoadingPostTest] = useState(false);


  const [search, setSearch] = useState("");
  const [listBoardFilter, setListBoardFilter] = useState("");
  const [listClassFilter, setListClassFilter] = useState("");
  const [listSubjectFilter, setListSubjectFilter] = useState("");
  const [listSeriesFilter, setListSeriesFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMarks, setLoadingMarks] = useState(false);
  const [saving, setSaving] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const authorized = /^IG\d{3,}$/.test(adminId);
  const isAdminUser = ADMIN_IDS.includes(adminId);
  function getScheduleEditRequest(test) {
    return testBatchEditRequests.find((request) =>
      request.record_type === "schedule" &&
      String(request.roll_no || "").trim().toUpperCase() === "TEST:" + String(test.id)
    ) || null;
  }

  async function requestScheduleEdit(test) {
    const existing = getScheduleEditRequest(test);
    if (existing?.status === "Pending") {
      setMessage("A schedule edit request for this test is already waiting for admin approval.");
      return;
    }
    if (existing?.status === "Approved") {
      openPostTestScheduler(test, existing.id);
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const result = await api("/test-batch/record-edit-requests/schedule", {
        method: "POST",
        body: JSON.stringify({ facultyId: adminId, test_id: test.id }),
      });
      await loadTestBatchEditRequests();
      setMessage(result.message || "Schedule edit request sent to the admins.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function loadTestBatchEditRequests() {
    if (!adminId || isAdminUser) { setTestBatchEditRequests([]); return; }
    try {
      const data = await api('/test-batch/record-edit-requests/mine?facultyId=' + encodeURIComponent(adminId));
      setTestBatchEditRequests(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Could not load Test Batch edit requests:', err);
      setTestBatchEditRequests([]);
    }
  }

  useEffect(() => {
    loadTestBatchEditRequests();
  }, [adminId]);

  useEffect(() => {
    if (section === "list") loadTestBatchEditRequests();
  }, [section, adminId]);


  async function loadTests() {
    setLoading(true);

    try {
      const query = new URLSearchParams({ adminId });

      if (search.trim()) {
        query.set("search", search.trim());
      }

      const data = await api("/test-batch/tests?" + query.toString());
      setTests(data.tests || []);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function loadTestSeries() {
    try {
      const data = await api(
        "/test-batch/series?adminId=" + encodeURIComponent(adminId)
      );
      setTestSeries(data.series || []);
    } catch (err) {
      setTestSeries([]);
      setError(err.message);
    }
  }

  async function loadAdmissionStudents() {
    try {
      const data = await api(
        "/test-batch/students?adminId=" + encodeURIComponent(adminId)
      );
      setAdmissionStudents(data.students || []);
    } catch (err) {
      setAdmissionStudents([]);
      setError(err.message);
    }
  }

  async function loadMarkEntryOptions() {
    try {
      const data = await api("/test-batch/mark-entry/options?adminId=" + encodeURIComponent(adminId));
      setMarkBoardOptions(Array.isArray(data.boards) ? data.boards : []);
      setMarkClassOptions(Array.isArray(data.classes) ? data.classes : []);
    } catch (err) {
      setMarkBoardOptions([]);
      setMarkClassOptions([]);
      setError(err.message || "Could not load class and board options from the database.");
    }
  }

  function resetScheduleForm() {
    setScheduleForm({
      test_code: "",
      test_series_id: "",
      subject_name: "",
      test_date: "",
      writing_date: "",
      slot_start: "",
      slot_end: "",
      duration_minutes: "",
      total_marks: "",
      portion: "",
      chapter: "",
      application_open_date: "",
      application_close_date: "",
      writing_close_date: "",
      status: "Scheduled",
    });
  }

  function updateSchedule(field, value) {
    if (field === "test_code") {
      const code = String(value || "")
        .toUpperCase()
        .replace(/\s+/g, "");
      const parsed = parseTestBatchCode(code);

      setScheduleForm((current) => ({
        ...current,
        test_code: code,
        ...(parsed
          ? {
              subject_name: parsed.subject,
              total_marks: String(parsed.totalMarks),
              duration_minutes: parsed.duration ? String(parsed.duration) : "",
            }
          : {}),
      }));

      setError("");
      setMessage("");
      return;
    }

    setScheduleForm((current) => ({ ...current, [field]: value }));
    setError("");
    setMessage("");
  }

  function openPostTestScheduler(test = null, approvedRequestId = null) {
    setScheduleEditRequestId(approvedRequestId);
    if (test) {
      const dateOnly = (value) => String(value || "").slice(0, 10);
      setScheduleForm({
        id: test.id,
        test_code: test.test_code || "",
        test_series_id: String(test.test_series_id || ""),
        subject_name: test.subject_name || "",
        test_date: dateOnly(test.test_date),
        writing_date: dateOnly(test.writing_date),
        slot_start: String(test.slot_start || "").slice(0, 5),
        slot_end: String(test.slot_end || "").slice(0, 5),
        duration_minutes: test.duration_minutes || "",
        total_marks: test.total_marks || "",
        portion: test.portion || "",
        chapter: test.chapter || "",
        application_open_date: dateOnly(test.application_open_date),
        application_close_date: dateOnly(test.application_close_date),
        writing_close_date: dateOnly(test.writing_close_date),
        status: test.status || "Scheduled",
      });
    } else {
      resetScheduleForm();
    }

    setSection("schedule");
    setError("");
    setMessage("");
  }

  async function saveScheduledTest(event) {
    event.preventDefault();

    const form = scheduleForm;
    if (!form.test_code.trim()) return setError("Enter test code.");
    if (!form.test_series_id) return setError("Select Test Batch / Series.");
    if (!form.subject_name.trim()) return setError("Enter subject.");
    if (!form.total_marks || Number(form.total_marks) <= 0) return setError("Enter valid total marks.");
    if (!form.duration_minutes || Number(form.duration_minutes) <= 0) return setError("Enter valid duration.");
    if (!form.application_open_date) return setError("Select Apply for Test open date.");
    if (!form.application_close_date) return setError("Select Apply for Test close date.");

    if (form.application_close_date < form.application_open_date) {
      return setError("Apply for Test close date cannot be before the open date.");
    }
    if (!form.writing_close_date) return setError("Select Writing Close date.");
    if (form.application_close_date >= form.writing_close_date) {
      return setError("Registration close date must be before the Writing Close date.");
    }


    setSaving(true);
    setError("");
    setMessage("");

    try {
      const editing = Boolean(scheduleForm.id);
      const payload = {
        adminId,
        test_code: form.test_code.trim().toUpperCase(),
        test_series_id: Number(form.test_series_id),
        subject_name: form.subject_name.trim(),
        test_date: form.test_date || null,
        writing_date: form.writing_date || null,
        slot_start: form.slot_start || null,
        slot_end: form.slot_end || null,
        duration_minutes: Number(form.duration_minutes),
        total_marks: Number(form.total_marks),
        portion: form.portion.trim(),
        chapter: form.chapter.trim(),
        application_open_date: form.application_open_date,
        application_close_date: form.application_close_date,
        writing_close_date: form.writing_close_date,
        status: form.status || "Scheduled",
      };

      const response = editing && scheduleEditRequestId
        ? await api("/test-batch/record-edit-requests/" + encodeURIComponent(scheduleEditRequestId) + "/apply", {
            method: "POST",
            body: JSON.stringify({ facultyId: adminId, schedule: payload }),
          })
        : await api(
            editing
              ? "/test-batch/tests/" + encodeURIComponent(form.id)
              : "/test-batch/tests",
            {
              method: editing ? "PUT" : "POST",
              body: JSON.stringify(payload),
            }
          );

      await loadTests();
      await loadEligibleTests();
      if (scheduleEditRequestId) await loadTestBatchEditRequests();
      setScheduleEditRequestId(null);
      resetScheduleForm();
      setSection("list");
      setMessage(
        editing
          ? (scheduleEditRequestId ? "Approved Test Batch schedule edit applied successfully." : "Test Batch Post Test schedule updated successfully.")
          : "Test Batch Post Test scheduled successfully."
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function loadEligibleTests() {
    try {
      const testListData = await api(
        "/test-batch/tests?adminId=" + encodeURIComponent(adminId)
      );

      let allTests = (testListData.tests || []).filter(
        (test) => test.status !== "Cancelled"
      );

      // Also fetch the specialized mark-entry list. Some deployments may
      // return an empty general list while mark-entry still has available tests.
      let markEntryTests = [];
      try {
        const markEntryData = await api(
          "/test-batch/mark-entry/tests?adminId=" + encodeURIComponent(adminId)
        );
        markEntryTests = (markEntryData.tests || []).filter(
          (test) => test.status !== "Cancelled"
        );
      } catch {
        // Preserve the general test list if this optional endpoint is unavailable.
      }

      if (allTests.length === 0 && markEntryTests.length > 0) {
        allTests = markEntryTests;
      }

      const markEntryByCode = new Map(
        markEntryTests.map((test) => [test.test_code, test])
      );

      setEligibleTests(
        allTests.map((test) => ({
          ...test,
          registered_students:
            markEntryByCode.get(test.test_code)?.registered_students ??
            test.registered_students ??
            0,
        }))
      );
    } catch (err) {
      setError(err.message);
      setEligibleTests([]);
    }
  }

  async function loadMarkEntry(testCode) {
    if (!testCode) {
      setMarkTest(null);
      setStudents([]);
      setOriginalStudents([]);
      return;
    }

    setLoadingMarks(true);
    setError("");
    setMessage("");

    try {
      // Load the registered students directly. This is the source of truth
      // for Test Batch registration and does not depend on attendance.
      const registeredData = await api(
        "/test-batch/tests/" +
          encodeURIComponent(testCode) +
          "/registered-students?adminId=" +
          encodeURIComponent(adminId)
      );

      let loadedStudents = (registeredData.students || []).map(normalizeStudent);
      let loadedTest = registeredData.test || null;

      // Enrich with existing marks/mark-entry metadata when available.
      // A mark-entry error must not hide registered students.
      try {
        const markData = await api(
          "/test-batch/tests/" +
            encodeURIComponent(testCode) +
            "/mark-entry?adminId=" +
            encodeURIComponent(adminId)
        );

        loadedTest = markData.test || loadedTest;
        const existingByRoll = new Map(
          (markData.students || []).map((student) => [
            student.roll_no,
            normalizeStudent(student),
          ])
        );

        loadedStudents = loadedStudents.map((student) => ({
          ...student,
          ...(existingByRoll.get(student.roll_no) || {}),
        }));
      } catch {
        // Keep the registered-student list even if mark-entry metadata
        // is unavailable.
      }

      setMarkTest(loadedTest);
      setStudents(loadedStudents);
      setOriginalStudents(JSON.parse(JSON.stringify(loadedStudents)));
      const availableWritingDates = [...new Set(loadedStudents.map((student) => String(student.registered_writing_date || "").slice(0, 10)).filter(Boolean))].sort();
      setSelectedWritingDate((current) => availableWritingDates.includes(current) ? current : availableWritingDates[0] || "");
    } catch (err) {
      setMarkTest(null);
      setStudents([]);
      setOriginalStudents([]);
      setError(err.message);
    } finally {
      setLoadingMarks(false);
    }
  }

  function getSelectedRegisteredTest() {
    return registeredFilteredTests.find(
      (test) => String(test.test_code) === String(registeredStudentTest)
    ) || null;
  }

  function downloadBlob(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function escapeExcelXml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function exportRegisteredStudentsExcel() {
    const test = getSelectedRegisteredTest();
    if (!test || registeredStudents.length === 0) {
      setError("Select a test with registered students before exporting.");
      return;
    }

    const rows = registeredStudents.map((student) => ({
      "Student Name": student.name || "",
      Class: student.class || "",
      "Roll No": student.roll_no || "",
      "Test Date": formatDate(student.registered_writing_date),
      "Test Slot": student.registered_slot_start && student.registered_slot_end
        ? formatTime(student.registered_slot_start) + " - " + formatTime(student.registered_slot_end)
        : "",
      "Registration Status": student.registration_status || "",
    }));

    const metadata = [
      ["Test Code", test.test_code || ""],
      ["Test Series", test.test_series_name || ""],
      ["Subject", test.subject_name || ""],
      ["Board", getCodeDetails(test)?.board || ""],
      ["Class", getCodeDetails(test)?.className || ""],
      [],
    ];

    const header = Object.keys(rows[0]);
    const xmlRows = [
      ...metadata.map(
        (row) =>
          "<Row>" +
          row
            .map((value) => "<Cell><Data ss:Type=\"String\">" + escapeExcelXml(value) + "</Data></Cell>")
            .join("") +
          "</Row>"
      ),
      "<Row>" +
        header
          .map(
            (value) =>
              "<Cell ss:StyleID=\"Header\"><Data ss:Type=\"String\">" +
              escapeExcelXml(value) +
              "</Data></Cell>"
          )
          .join("") +
        "</Row>",
      ...rows.map(
        (row) =>
          "<Row>" +
          header
            .map(
              (key) =>
                "<Cell><Data ss:Type=\"String\">" +
                escapeExcelXml(row[key]) +
                "</Data></Cell>"
            )
            .join("") +
          "</Row>"
      ),
    ].join("");

    const xml =
      '<?xml version="1.0"?>' +
      '<?mso-application progid="Excel.Sheet"?>' +
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" ' +
      'xmlns:o="urn:schemas-microsoft-com:office:office" ' +
      'xmlns:x="urn:schemas-microsoft-com:office:excel" ' +
      'xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
      "<Styles><Style ss:ID=\"Header\"><Font ss:Bold=\"1\"/></Style></Styles>" +
      "<Worksheet ss:Name=\"Registered Students\"><Table>" +
      xmlRows +
      "</Table></Worksheet></Workbook>";

    const safeCode = String(test.test_code || "registered-students").replace(/[^a-z0-9_-]/gi, "_");
    downloadBlob(
      xml,
      "registered_students_" + safeCode + ".xls",
      "application/vnd.ms-excel;charset=utf-8"
    );
  }

  async function exportRegisteredStudentsPdf() {
    const test = getSelectedRegisteredTest();
    if (!test || registeredStudents.length === 0) {
      setError("Select a test with registered students before exporting.");
      return;
    }

    try {
      setError("");
      setMessage("");
      const module = await import("html2pdf.js");
      const html2pdf = module.default || module;
      const parsed = getCodeDetails(test);

      const container = document.createElement("div");
      container.style.cssText =
        "background:#fff;color:#111;padding:24px;font-family:Arial,sans-serif;width:1050px;";

      const title = document.createElement("h1");
      title.textContent = "Test Batch - Registered Students";
      title.style.cssText = "font-size:22px;margin:0 0 14px;color:#173ea5;";
      container.appendChild(title);

      const info = document.createElement("div");
      info.style.cssText =
        "font-size:13px;line-height:1.8;margin-bottom:18px;";
      info.innerHTML =
        "<b>Test Code:</b> " + escapeHtml(test.test_code) +
        " &nbsp;&nbsp; <b>Test Series:</b> " + escapeHtml(test.test_series_name) +
        " &nbsp;&nbsp; <b>Subject:</b> " + escapeHtml(test.subject_name) +
        "<br><b>Board:</b> " + escapeHtml(parsed?.board || "-") +
        " &nbsp;&nbsp; <b>Class:</b> " + escapeHtml(parsed?.className || "-") +
        " &nbsp;&nbsp; <b>Registered Students:</b> " + registeredStudents.length;
      container.appendChild(info);

      const table = document.createElement("table");
      table.style.cssText = "width:100%;border-collapse:collapse;font-size:12px;";
      const headers = [
        "Student Name",
        "Class",
        "Roll No",
        "Test Date",
        "Test Slot",
        "Registration Status",
      ];

      const thead = document.createElement("thead");
      const headerRow = document.createElement("tr");
      headers.forEach((header) => {
        const th = document.createElement("th");
        th.textContent = header;
        th.style.cssText =
          "background:#1d4ed8;color:#fff;padding:9px;border:1px solid #d1d5db;text-align:left;";
        headerRow.appendChild(th);
      });
      thead.appendChild(headerRow);
      table.appendChild(thead);

      const tbody = document.createElement("tbody");
      registeredStudents.forEach((student, index) => {
        const row = document.createElement("tr");
        const values = [
          student.name || "-",
          student.class || "-",
          student.roll_no || "-",
          formatDate(student.registered_writing_date),
          student.registered_slot_start && student.registered_slot_end
            ? formatTime(student.registered_slot_start) + " - " + formatTime(student.registered_slot_end)
            : "-",
          student.registration_status || "-",
        ];
        values.forEach((value) => {
          const td = document.createElement("td");
          td.textContent = value;
          td.style.cssText =
            "padding:8px;border:1px solid #d1d5db;background:" +
            (index % 2 === 0 ? "#f8fafc" : "#fff") +
            ";";
          row.appendChild(td);
        });
        tbody.appendChild(row);
      });
      table.appendChild(tbody);
      container.appendChild(table);

      document.body.appendChild(container);

      const safeCode = String(test.test_code || "registered-students").replace(/[^a-z0-9_-]/gi, "_");
      await html2pdf()
        .set({
          margin: 0.35,
          filename: "registered_students_" + safeCode + ".pdf",
          image: { type: "jpeg", quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true },
          jsPDF: { unit: "in", format: "a4", orientation: "landscape" },
        })
        .from(container)
        .save();

      container.remove();
    } catch (err) {
      setError(err.message || "Failed to export PDF.");
    }
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  async function loadRegisteredStudents(code) {
    if (!code) {
      setRegisteredStudents([]);
      return;
    }

    setLoadingRegisteredStudents(true);
    setError("");
    setMessage("");

    try {
      const data = await api(
        "/test-batch/tests/" +
          encodeURIComponent(code) +
          "/registered-students?adminId=" +
          encodeURIComponent(adminId)
      );

      setRegisteredStudents(data.students || []);
    } catch (err) {
      setRegisteredStudents([]);
      setError(err.message);
    } finally {
      setLoadingRegisteredStudents(false);
    }
  }

  useEffect(() => {
    if (!authorized) return;

    loadTests();
    loadEligibleTests();
    loadTestSeries();
    loadAdmissionStudents();
    loadMarkEntryOptions();
  }, [adminId, authorized, search]);

  useEffect(() => {
    if (section === "mark-entry" && !selectedMarkTest) {
      setMarkTest(null);
      setStudents([]);
      setOriginalStudents([]);
    }
  }, [section, selectedMarkTest]);

  useEffect(() => {
    if (section === "registered-students") {
      loadRegisteredStudents(registeredStudentTest);
    }
    if (section === "post-test" && selectedPostTest) {
      loadPostTest(selectedPostTest);
    }
  }, [section, registeredStudentTest, selectedPostTest]);

  async function loadPostTestTests() {
    try {
      const [completedData, returnedData] = await Promise.all([
        api(
          "/test-batch/tests?adminId=" +
            encodeURIComponent(adminId) +
            "&status=Completed"
        ),
        api(
          "/test-batch/tests?adminId=" +
            encodeURIComponent(adminId) +
            "&status=Returned"
        ),
      ]);

      const combined = [...(completedData.tests || []), ...(returnedData.tests || [])]
        .sort((a, b) => new Date(b.writing_date) - new Date(a.writing_date));

      setPostTestTests(combined);
    } catch (err) {
      setPostTestTests([]);
      setError("Failed to fetch completed/returned Test Batch tests");
    }
  }

  async function loadPostTest(testCode) {
    if (!testCode) {
      setPostTest(null);
      return;
    }

    setLoadingPostTest(true);
    setError("");
    setMessage("");

    try {
      const data = await api(
        "/test-batch/tests/" +
          encodeURIComponent(testCode) +
          "/post-test?adminId=" +
          encodeURIComponent(adminId)
      );

      const test = data.test;
      setPostTest(test);
      setPostTestForm({
        manual_mark_entry_enabled: test.manual_mark_entry_enabled !== false,
        bulk_mark_upload_enabled: test.bulk_mark_upload_enabled === true,
        passing_percentage: Number(test.passing_percentage ?? 40),
        grade_boundaries: {
          A: Number(test.grade_boundaries?.A ?? 90),
          B: Number(test.grade_boundaries?.B ?? 75),
          C: Number(test.grade_boundaries?.C ?? 60),
          D: Number(test.grade_boundaries?.D ?? 40),
        },
        result_publication_mode: test.result_publication_mode || "approval",
        show_detailed_breakdown: test.show_detailed_breakdown === true,
        reevaluation_enabled: test.reevaluation_enabled === true,
        lock_marks_after_final_submission:
          test.lock_marks_after_final_submission !== false,
        post_test_export_enabled: test.post_test_export_enabled !== false,
      });
    } catch (err) {
      setPostTest(null);
      setError(err.message);
    } finally {
      setLoadingPostTest(false);
    }
  }

  function updatePostTest(field, value) {
    setPostTestForm((current) => ({ ...current, [field]: value }));
    setMessage("");
  }

  function updateGrade(grade, value) {
    setPostTestForm((current) => ({
      ...current,
      grade_boundaries: {
        ...current.grade_boundaries,
        [grade]: value,
      },
    }));
    setMessage("");
  }

  async function savePostTest(event) {
    event.preventDefault();
    if (!postTest) return;

    setSaving(true);
    setError("");    setMessage("");

    try {
      const data = await api(
        "/test-batch/tests/" +
          encodeURIComponent(postTest.test_code) +
          "/post-test",
        {
          method: "PUT",
          body: JSON.stringify({
            adminId,
            ...postTestForm,
          }),
        }
      );

      setPostTest(data.test);
      await loadTests();
      await loadEligibleTests();
      await loadPostTestTests();
      setMessage("Test Batch Post Test settings saved successfully.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function publishPostTestResults() {
    if (!postTest || postTest.result_publication_mode !== "approval") return;

    if (!window.confirm("Publish results for " + postTest.test_code + " to Test Batch students?")) {
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const data = await api(
        "/test-batch/tests/" +
          encodeURIComponent(postTest.test_code) +
          "/post-test/publish",
        {
          method: "POST",
          body: JSON.stringify({ adminId }),
        }
      );
      setPostTest((current) => ({
        ...current,
        ...data.test,
      }));
      await loadTests();
      setMessage("Test Batch results published successfully.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function exportPostTestReport() {
    if (!postTest || !postTest.post_test_export_enabled) return;

    try {
      const data = await api(
        "/test-batch/tests/" +
          encodeURIComponent(postTest.test_code) +
          "/results?adminId=" +
          encodeURIComponent(adminId)
      );

      if (!data.results?.length) {
        window.alert("No marks are available for export.");
        return;
      }

      const rows = data.results.map((row) =>
        "<tr><td>" +
        row.roll_no +
        "</td><td>" +
        row.name +
        "</td><td>" +
        row.subject_name +
        "</td><td>" +
        row.marks_obtained +
        "</td><td>" +
        row.total_marks +
        "</td><td>" +
        (row.percentage ?? "") +
        "</td><td>" +
        (row.result_status ?? "") +
        "</td><td>" +
        (row.comments || "") +
        "</td></tr>"
      ).join("");

      const html =
        "<table border='1'><tr><th>Roll No</th><th>Student</th><th>Subject</th><th>Marks</th><th>Total</th><th>Percentage</th><th>Result</th><th>Remarks</th></tr>" +
        rows +
        "</table>";

      const blob = new Blob([html], { type: "application/vnd.ms-excel" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = postTest.test_code + "_test_batch_final_report.xls";
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  }

  function updateStudent(rollNo, field, value) {
    if (field === "marks_obtained") {
      let raw = String(value ?? "").toUpperCase().replace(/\s+/g, "");

      // Allow blank while editing and A for absent.
      if (raw === "" || raw === "A") {
        setStudents((current) =>
          current.map((student) =>
            student.roll_no === rollNo
              ? { ...student, [field]: raw }
              : student
          )
        );
        setError("");
        setMessage("");
        return;
      }

      // Marks must contain only digits with an optional decimal point.
      if (!/^\d*\.?\d*$/.test(raw)) {
        setError("Enter only numbers, or A for absent.");
        return;
      }

      // Prevent unnecessary leading/double zeros:
      // 00090 -> 90, 00 -> 0, 000.50 -> 0.50.
      if (raw.includes(".")) {
        const [whole, decimal] = raw.split(".");
        const normalizedWhole = whole.replace(/^0+(?=\d)/, "") || "0";
        raw = normalizedWhole + "." + decimal;
      } else {
        raw = raw.replace(/^0+(?=\d)/, "") || "0";
      }

      const maxMarks = Number(markTest?.total_marks);
      const numeric = Number(raw);

      if (Number.isFinite(maxMarks) && Number.isFinite(numeric) && numeric > maxMarks) {
        setError(
          "Marks cannot be greater than the maximum marks (" +
            maxMarks +
            ")."
        );
        return;
      }

      setStudents((current) =>
        current.map((student) =>
          student.roll_no === rollNo
            ? { ...student, [field]: raw }
            : student
        )
      );
      setError("");
      setMessage("");
      return;
    }

    setStudents((current) =>
      current.map((student) =>
        student.roll_no === rollNo
          ? { ...student, [field]: value }
          : student
      )
    );
    setMessage("");
  }


  function getOverallMarkEditRequest() {
    return testBatchEditRequests.find((request) => request.record_type === 'marks' && request.roll_no === '*' && String(request.test_code || '').trim().toUpperCase() === String(markTest?.test_code || '').trim().toUpperCase() && String(request.attendance_date || '').slice(0, 10) === selectedWritingDate) || null;
  }
  function getOverallEditSnapshot(request) {
    try { return JSON.parse(request?.original_value || '[]'); } catch { return []; }
  }
  async function requestOverallTestEdit() {
    const existing = getOverallMarkEditRequest();
    if (existing?.status === 'Pending') { setMessage('The overall edit request is waiting for admin approval.'); return; }
    if (existing?.status === 'Approved') { setOverallBulkEditing(true); setError(''); setMessage('Admin approved overall editing. Update the marks and use Save All Changes.'); return; }
    if (!selectedWritingDate) { setError('Select a writing date first.'); return; }
    const rollNos = visibleMarkStudents.filter((student) => String(student.marks_obtained ?? '').trim() !== '').map((student) => student.roll_no);
    if (!rollNos.length) { setError('There are no saved marks to edit for this writing date.'); return; }
    if (!window.confirm('Request permission to edit all saved marks for ' + markTest.test_code + ' on ' + formatDate(selectedWritingDate) + '?')) return;
    setSaving(true); setError(''); setMessage('');
    try {
      const result = await api('/test-batch/record-edit-requests/bulk-marks', { method: 'POST', body: JSON.stringify({ facultyId: adminId, test_code: markTest.test_code, subject_name: markTest.subject_name, writing_date: selectedWritingDate, roll_nos: rollNos }) });
      setMessage(result.message || 'Overall edit request sent to the admins.');
      await loadTestBatchEditRequests();
    } catch (err) { setError(err.message); } finally { setSaving(false); }
  }
  async function saveOverallTestEdit() {
    const request = getOverallMarkEditRequest();
    if (!request || request.status !== 'Approved') { setError('Admin approval is required for overall editing.'); return; }
    const snapshot = getOverallEditSnapshot(request);
    const snapshotRolls = new Set(snapshot.map((row) => String(row.roll_no).trim().toUpperCase()));
    const records = visibleMarkStudents.filter((student) => snapshotRolls.has(String(student.roll_no).trim().toUpperCase())).map((student) => ({ roll_no: student.roll_no, marks_obtained: student.marks_obtained }));
    if (records.length !== snapshot.length) { setError('The registered student list changed. Reload the test and submit a new overall edit request.'); return; }
    for (const record of records) { const value = String(record.marks_obtained ?? '').trim().toUpperCase(); const total = Number(markTest?.total_marks); if (!value || (value !== 'A' && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > total))) { setError('Enter valid marks between 0 and ' + total + ', or A for absent, for every student included in this edit.'); return; } }
    setSaving(true); setError(''); setMessage('');
    try {
      const result = await api('/test-batch/record-edit-requests/' + request.id + '/apply', { method: 'POST', body: JSON.stringify({ facultyId: adminId, records }) });
      setOverallBulkEditing(false);
      await loadMarkEntry(markTest.test_code);
      await loadTestBatchEditRequests();
      setMessage(result.message || 'All approved Test Batch marks were saved successfully.');
    } catch (err) { setError(err.message); } finally { setSaving(false); }
  }
  function getStudentMarkEditRequest(student) {
    return testBatchEditRequests.find((request) =>
      request.record_type === 'marks' &&
      String(request.roll_no).trim().toUpperCase() === String(student.roll_no).trim().toUpperCase() &&
      String(request.test_code || '').trim().toUpperCase() === String(markTest?.test_code || '').trim().toUpperCase() &&
      String(request.subject_name || '').trim().toLowerCase() === String(student.subject_name || markTest?.subject_name || '').trim().toLowerCase()
    ) || null;
  }

  async function requestTestBatchMarkEdit(student) {
    const existing = getStudentMarkEditRequest(student);
    if (existing?.status === 'Pending') { setMessage('Your edit request is already waiting for admin approval.'); return; }
    if (existing?.status === 'Approved') { setEditingMarkRoll(student.roll_no); setError(''); setMessage('Admin approved this mark edit. Update the mark and click Save.'); return; }
    if (!String(student.marks_obtained ?? '').trim()) { setMessage('This student has no saved mark yet. Enter the initial mark and use Save / Finalize Marks.'); return; }
    const confirmed = window.confirm('Send an edit request to the admin for ' + student.name + ' (' + student.roll_no + ') in test ' + markTest.test_code + '?');
    if (!confirmed) return;
    setSaving(true); setError(''); setMessage('');
    try {
      const result = await api('/test-batch/record-edit-requests', {
        method: 'POST',
        body: JSON.stringify({
          facultyId: adminId,
          recordType: 'marks',
          roll_no: student.roll_no,
          test_code: markTest.test_code,
          subject_name: student.subject_name || markTest.subject_name,
          requested_value: String(student.marks_obtained),
        }),
      });
      setMessage(result.message || 'Edit request sent to the admins.');
      await loadTestBatchEditRequests();
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }

  async function saveApprovedTestBatchMark(student) {
    const request = getStudentMarkEditRequest(student);
    if (!request || request.status !== 'Approved') { setError('Admin approval is required before changing this mark.'); return; }
    const value = String(student.marks_obtained ?? '').trim().toUpperCase();
    const total = Number(markTest?.total_marks);
    if (!value || (value !== 'A' && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > total))) { setError('Enter marks between 0 and ' + total + ', or A for absent.'); return; }
    setSaving(true); setError(''); setMessage('');
    try {
      const result = await api('/test-batch/record-edit-requests/' + request.id + '/apply', {
        method: 'POST',
        body: JSON.stringify({ facultyId: adminId, newValue: value }),
      });
      setEditingMarkRoll('');
      await loadMarkEntry(markTest.test_code);
      await loadTestBatchEditRequests();
      setMessage(result.message || 'Approved mark edit saved successfully.');
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }

  function resetUnsavedChanges() {
    setStudents(JSON.parse(JSON.stringify(originalStudents)));
    setMessage("Unsaved mark changes were reverted.");
    setError("");
  }

  async function editMarks() {
    if (!markTest || markTest.marks_entry_status !== "Finalized") return;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      await api(
        "/test-batch/tests/" +
          encodeURIComponent(markTest.test_code) +
          "/marks/edit",
        {
          method: "POST",
          body: JSON.stringify({ adminId }),
        }
      );

      await loadMarkEntry(markTest.test_code);
      await loadTests();
      await loadEligibleTests();
      setMessage("Marks are now unlocked for editing. Click Save / Finalize Marks after making the changes.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function saveMarks() {
    if (!markTest || markTest.marks_entry_status === "Finalized") return;

    if (!selectedWritingDate) { setError("Select a writing date before saving marks."); return; }
    const originalByRoll = new Map(originalStudents.map((student) => [String(student.roll_no).trim().toUpperCase(), student]));
    const recordsToSave = visibleMarkStudents.filter((student) => {
      const currentMarks = String(student.marks_obtained ?? "").trim().toUpperCase();
      if (!currentMarks) return false;
      const original = originalByRoll.get(String(student.roll_no).trim().toUpperCase());
      if (!original) return true;
      const previousMarks = String(original.marks_obtained ?? "").trim().toUpperCase();
      const currentRemarks = String(student.remarks ?? "").trim();
      const previousRemarks = String(original.remarks ?? "").trim();
      return currentMarks !== previousMarks || currentRemarks !== previousRemarks;
    });

    if (recordsToSave.length === 0) {
      setError("Enter or change marks for at least one student before submitting.");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");

    try {
      await api(
        "/test-batch/tests/" +
          encodeURIComponent(markTest.test_code) +
          "/marks/submit",
        {
          method: "POST",
          body: JSON.stringify({
            adminId,
            writing_date: selectedWritingDate,
            records: recordsToSave.map((student) => ({
              roll_no: student.roll_no,
              marks_obtained: student.marks_obtained,
              remarks: student.remarks,
            })),
          }),
        }
      );

      await loadMarkEntry(markTest.test_code);
      await loadTests();
      await loadEligibleTests();
      setMessage("Submitted marks for " + recordsToSave.length + " student(s) on " + selectedWritingDate + ". You can submit the remaining students later.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function resetSavedDraft() {
    if (!markTest || markTest.marks_entry_status === "Finalized") return;

    const confirmed = window.confirm(
      "Reset all saved draft marks for " +
        markTest.test_code +
        "? This will clear the saved marks before finalization."
    );

    if (!confirmed) return;

    setResetting(true);
    setError("");
    setMessage("");

    try {
      await api(
        "/test-batch/tests/" +
          encodeURIComponent(markTest.test_code) +
          "/marks/draft?adminId=" +
          encodeURIComponent(adminId),
        {
          method: "DELETE",
        }
      );

      await loadMarkEntry(markTest.test_code);
      await loadTests();
      await loadEligibleTests();
      setMessage("Saved draft marks were reset.");
    } catch (err) {
      setError(err.message);
    } finally {
      setResetting(false);
    }
  }

  async function finalizeMarks() {
    if (!markTest || markTest.marks_entry_status === "Finalized") return;

    if (!selectedWritingDate) { setError("Select a writing date before finalizing marks."); return; }

    const missing = visibleMarkStudents.filter(
      (student) => !String(student.marks_obtained || "").trim()
    );

    if (missing.length) {
      setError(
        "Enter marks for all appeared students before finalizing: " +
          missing.map((student) => student.roll_no).join(", ")
      );
      return;
    }

    const confirmed = window.confirm(
      "Finalize marks for " + markTest.test_code + " on " + formatDate(selectedWritingDate) + "? Other writing dates will remain editable until their marks are entered."
    );

    if (!confirmed) return;

    setFinalizing(true);
    setError("");
    setMessage("");

    try {
      const finalizeResult = await api(
        "/test-batch/tests/" +
          encodeURIComponent(markTest.test_code) +
          "/marks/finalize",
        {
          method: "POST",
          body: JSON.stringify({ adminId, writing_date: selectedWritingDate }),
        }
      );

      await loadMarkEntry(markTest.test_code);
      await loadTests();
      await loadEligibleTests();
      setMessage(finalizeResult.message || "Marks processed for the selected writing date.");
    } catch (err) {
      setError(err.message);
    } finally {
      setFinalizing(false);
    }
  }

  function openSettings(test) {
    setEditingTest(test);
    openPostTestScheduler(test);
  }

  function updateSettings(field, value) {
    setSettingsForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function saveSettings(event) {
    event.preventDefault();

    if (!editingTest) return;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      await api("/test-batch/tests/" + editingTest.id, {
        method: "PUT",
        body: JSON.stringify({
          adminId,
          test_code: editingTest.test_code,
          test_series_id: editingTest.test_series_id,
          subject_name: editingTest.subject_name,
          ...settingsForm,
          duration_minutes: Number(settingsForm.duration_minutes),
          total_marks: Number(settingsForm.total_marks),
        }),
      });

      await loadTests();
      await loadEligibleTests();
      setSection("list");
      setEditingTest(null);
      setMessage("Test Batch test settings updated successfully.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function deleteTest(test) {
    const confirmed = window.confirm(
      "Delete Test Batch test " + test.test_code + "?"
    );

    if (!confirmed) return;

    try {
      await api("/test-batch/tests/" + test.id, {
        method: "DELETE",
        body: JSON.stringify({ adminId }),
      });

      await loadTests();
      await loadEligibleTests();
      setMessage("Test Batch test deleted successfully.");
    } catch (err) {
      setError(err.message);
    }
  }

  function exportTests() {
    if (!listFilteredTests.length) {
      window.alert("No Test Batch tests to export.");
      return;
    }

    const rows = listFilteredTests
      .map(
        (test) =>
          "<tr>" +
          "<td>" +
          test.test_code +
          "</td><td>" +
          test.test_series_name +
          "</td><td>" +
          test.subject_name +
          "</td><td>" +
          formatDate(test.test_date) +
          "</td><td>" +
          formatDate(test.writing_date) +
          "</td><td>" +
          test.total_marks +
          "</td><td>" +
          test.status +
          "</td><td>" +
          test.marks_entry_status +
          "</td></tr>"
      )
      .join("");

    const html =
      "<table border='1'><tr><th>Test Code</th><th>Test Batch</th><th>Subject</th><th>Test Date</th><th>Writing Date</th><th>Total Marks</th><th>Status</th><th>Marks Status</th></tr>" +
      rows +
      "</table>";

    const blob = new Blob([html], {
      type: "application/vnd.ms-excel",
    });

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "test_batch_test_list.xls";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const boardOptions = [
    { code: "S", name: "State Board" },
    { code: "C", name: "CBSE" },
    { code: "I", name: "ISC" },
  ];

  function getCodeDetails(test) {
    return parseTestBatchCode(test?.test_code || "");
  }

  const markTestsBySeries = useMemo(() => {
    return eligibleTests.filter(
      (test) =>
        !markSeriesFilter ||
        String(test.test_series_id) === String(markSeriesFilter)
    );
  }, [eligibleTests, markSeriesFilter]);

  const filteredMarkTests = useMemo(() => {
    const selectedBoardName =
      markBoardOptions.find((b) => b.code === markBoardFilter)?.name || "";

    return markTestsBySeries.filter((test) => {
      const parsed = getCodeDetails(test);
      if (!parsed) return false;

      const boardMatches =
        !markBoardFilter ||
        parsed.board.trim().toLowerCase() === selectedBoardName.trim().toLowerCase();

      const classMatches =
        !markClassFilter || parsed.className === markClassFilter;

      const subjectMatches =
        !markSubjectFilter || parsed.subject === markSubjectFilter;

      return boardMatches && classMatches && subjectMatches;
    });
  }, [
    markTestsBySeries,
    markBoardOptions,
    markBoardFilter,
    markClassFilter,
    markSubjectFilter,
  ]);

  const registeredFilteredTests = useMemo(() => {
    return tests.filter((test) => {
      if (test.status === "Cancelled") return false;
      const parsed = getCodeDetails(test);
      if (!parsed) return false;

      const boardMatches =
        !registeredBoardFilter ||
        boardOptions.find((b) => b.code === registeredBoardFilter)?.name === parsed.board;

      const classMatches =
        !registeredClassFilter || parsed.className === registeredClassFilter;

      const seriesMatches =
        !registeredSeriesFilter ||
        String(test.test_series_id) === String(registeredSeriesFilter);

      return boardMatches && classMatches && seriesMatches;
    });
  }, [
    tests,
    registeredBoardFilter,
    registeredClassFilter,
    registeredSeriesFilter,
  ]);

  const registeredClassOptions = useMemo(() => {
    const classes = tests
      .filter((test) => test.status !== "Cancelled")
      .map(getCodeDetails)
      .filter((parsed) => parsed && (!registeredBoardFilter || parsed.board === boardOptions.find((b) => b.code === registeredBoardFilter)?.name))
      .map((parsed) => parsed.className);
    return [...new Set(classes)].sort();
  }, [tests, registeredBoardFilter]);

  const listFilteredTests = useMemo(() => {
    const term = search.trim().toLowerCase();

    return tests.filter((test) => {
      const parsed = getCodeDetails(test);
      if (!parsed) return false;

      const boardMatches =
        !listBoardFilter ||
        boardOptions.find((b) => b.code === listBoardFilter)?.name === parsed.board;
      const classMatches =
        !listClassFilter || parsed.className === listClassFilter;
      const subjectMatches =
        !listSubjectFilter || parsed.subject === listSubjectFilter;
      const seriesMatches =
        !listSeriesFilter ||
        String(test.test_series_id) === String(listSeriesFilter);
      const searchMatches =
        !term ||
        String(test.test_code || "").toLowerCase().includes(term) ||
        String(test.subject_name || "").toLowerCase().includes(term) ||
        String(test.test_series_name || "").toLowerCase().includes(term);

      return (
        boardMatches &&
        classMatches &&
        subjectMatches &&
        seriesMatches &&
        searchMatches
      );
    });
  }, [
    tests,
    listBoardFilter,
    listClassFilter,
    listSubjectFilter,
    listSeriesFilter,
    search,
  ]);

  const listClassOptions = useMemo(() => {
    // Test Batch classes come from the Test Batch admission/student records.
    // Do not depend on test-code parsing because the Test List must allow
    // selecting the class before any test is displayed.
    const selectedBoardName =
      boardOptions.find((b) => b.code === listBoardFilter)?.name || "";

    const classes = admissionStudents
      .filter((student) => {
        if (!selectedBoardName) return true;
        return (
          String(student.board || "").trim().toLowerCase() ===
          selectedBoardName.trim().toLowerCase()
        );
      })
      .map((student) => String(student.class || "").trim())
      .filter(Boolean);

    return [...new Set(classes)].sort((a, b) => Number(a) - Number(b));
  }, [admissionStudents, listBoardFilter]);

  const markStatusLabel = useMemo(() => {
    if (!markTest) return "";
    if (markTest.marks_entry_status === "Finalized") return "Finalized";
    if (markTest.marks_entry_status === "Draft") return "Draft - Editable";
    return "Pending";
  }, [markTest]);

  if (!authorized) return null;

  return (
    <div className="mt-12 border-t-4 border-blue-700 pt-8 space-y-6">
      <div>
        <h2 className="text-2xl md:text-3xl font-bold text-blue-800">
          Test Batch
        </h2>
        <p className="text-gray-600 mt-2">
          Test management dedicated exclusively to Test Batch students.
          Regular Student tests remain unchanged.
        </p>
      </div>

      {section === "" && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
        <a
          href={"/faculty-dashboard/test-batch/enter-marks?id=" + encodeURIComponent(adminId)}
          onClick={(event) => {
            event.preventDefault();
            window.location.assign(
              "/faculty-dashboard/test-batch/enter-marks?id=" + encodeURIComponent(adminId)
            );
          }}
          className="text-left bg-white shadow-md rounded-xl border border-gray-200 p-6 hover:shadow-lg hover:scale-[1.02] transition block"
        >
          <h3 className="text-lg font-semibold text-blue-700 mb-2">
            Test Batch – Enter Marks
          </h3>
          <p className="text-gray-600">
            Select a posted Test Batch test and enter marks for students who
            registered. Save and finalize marks after the test is conducted.
          </p>
        </a>

        <a
          href={"/faculty-dashboard/test-batch/test-list?id=" + encodeURIComponent(adminId)}
          onClick={(event) => {
            event.preventDefault();
            window.location.assign(
              "/faculty-dashboard/test-batch/test-list?id=" + encodeURIComponent(adminId)
            );
          }}
          className="text-left bg-white shadow-md rounded-xl border border-gray-200 p-6 hover:shadow-lg hover:scale-[1.02] transition block"
        >
          <h3 className="text-lg font-semibold text-blue-700 mb-2">
            Test Batch – Test List
          </h3>
          <p className="text-gray-600">
            View, search, edit and export Test Batch tests.
          </p>
        </a>

        <a
          href={"/faculty-dashboard/test-batch/post-test?id=" + encodeURIComponent(adminId)}
          onClick={(event) => {
            event.preventDefault();
            window.location.assign(
              "/faculty-dashboard/test-batch/post-test?id=" + encodeURIComponent(adminId)
            );
          }}
          className="text-left bg-white shadow-md rounded-xl border border-gray-200 p-6 hover:shadow-lg hover:scale-[1.02] transition block"
        >
          <h3 className="text-lg font-semibold text-blue-700 mb-2">
            Test Batch – Post Test
          </h3>
          <p className="text-gray-600">
            Schedule a Test Batch test with the batch, subject, marks, portion, duration and application dates. Students choose their test date and slot during registration.
          </p>
        </a>

        <a
          href={"/faculty-dashboard/test-batch/registered-students?id=" + encodeURIComponent(adminId)}
          onClick={(event) => {
            event.preventDefault();
            window.location.assign(
              "/faculty-dashboard/test-batch/registered-students?id=" + encodeURIComponent(adminId)
            );
          }}
          className="text-left bg-white shadow-md rounded-xl border border-gray-200 p-6 hover:shadow-lg hover:scale-[1.02] transition block"
        >
          <h3 className="text-lg font-semibold text-blue-700 mb-2">
            Test Batch – Registered Students
          </h3>
          <p className="text-gray-600">
            View students registered for each posted Test Batch test, including
            their selected test date and slot.
          </p>
        </a>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-4">
          {error}
        </div>
      )}

      {message && (
        <div className="bg-green-50 border border-green-200 text-green-700 rounded-lg p-4">
          {message}
        </div>
      )}

      {section === "schedule" && (
        <Card>
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <h3 className="text-xl font-bold text-blue-800">
                Test Batch – Post Test / Schedule
              </h3>
              <p className="text-sm text-gray-500 mt-1">
                Schedule or update a Test Batch test. Students will choose their test date and slot during registration within the configured application window.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (standalone) {
                  router.push(
                    "/faculty-dashboard/test?id=" +
                      encodeURIComponent(adminId)
                  );
                  return;
                }
                setSection("");
                resetScheduleForm();
              }}
              className="px-4 py-2 bg-gray-100 rounded-lg"
            >
              Close            </button>
          </div>

          <form onSubmit={saveScheduledTest} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <label className="text-sm text-gray-600">
                Test Code
                <input
                  value={scheduleForm.test_code}
                  onChange={(e) => updateSchedule("test_code", e.target.value)}
                  readOnly={Boolean(scheduleForm.id)}
                  placeholder="Example: S12M35C01"
                  className="block w-full border rounded-lg px-4 py-3 mt-1 uppercase"
                />
                {parseTestBatchCode(scheduleForm.test_code) && (
                  <p className="text-xs text-gray-500 mt-1">
                    {parseTestBatchCode(scheduleForm.test_code).board} • Class{" "}
                    {parseTestBatchCode(scheduleForm.test_code).className} •{" "}
                    {parseTestBatchCode(scheduleForm.test_code).subject} •{" "}
                    {parseTestBatchCode(scheduleForm.test_code).totalMarks} marks
                  </p>
                )}
              </label>

              <label className="text-sm text-gray-600">
                Test Batch / Series
                <select
                  value={scheduleForm.test_series_id}
                  onChange={(e) => updateSchedule("test_series_id", e.target.value)}
                  className="block w-full border rounded-lg px-4 py-3 mt-1 bg-white"
                >
                  <option value="">Select Test Batch</option>
                  {testSeries.map((series) => (
                    <option key={series.id} value={series.id}>
                      {series.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-sm text-gray-600">
                Subject
                <select
                  value={scheduleForm.subject_name}
                  onChange={(e) => updateSchedule("subject_name", e.target.value)}
                  disabled={Boolean(parseTestBatchCode(scheduleForm.test_code))}
                  className="block w-full border rounded-lg px-4 py-3 mt-1 bg-white disabled:bg-gray-100"
                >
                  <option value="">Select Subject</option>
                  <option value="Physics">Physics</option>
                  <option value="Mathematics">Mathematics</option>
                </select>
              </label>

              <label className="text-sm text-gray-600">
                Total Marks
                <input
                  type="number"
                  min="1"
                  value={scheduleForm.total_marks}
                  onChange={(e) => updateSchedule("total_marks", e.target.value)}
                  readOnly={Boolean(parseTestBatchCode(scheduleForm.test_code))}
                  className="block w-full border rounded-lg px-4 py-3 mt-1 read-only:bg-gray-100"
                />
              </label>

              <label className="text-sm text-gray-600">
                Duration (minutes)
                <input
                  type="number"
                  min="1"
                  value={scheduleForm.duration_minutes}
                  onChange={(e) => updateSchedule("duration_minutes", e.target.value)}
                  readOnly={Boolean(parseTestBatchCode(scheduleForm.test_code))}
                  className="block w-full border rounded-lg px-4 py-3 mt-1 read-only:bg-gray-100"
                />
              </label>

              <label className="text-sm text-gray-600">
                Test Date
                <input
                  type="date"
                  value={scheduleForm.test_date}
                  onChange={(e) => updateSchedule("test_date", e.target.value)}
                  className="block w-full border rounded-lg px-4 py-3 mt-1"
                />
              </label>

              <label className="text-sm text-gray-600">
                Writing Date
                <input
                  type="date"
                  value={scheduleForm.writing_date}
                  onChange={(e) => updateSchedule("writing_date", e.target.value)}
                  className="block w-full border rounded-lg px-4 py-3 mt-1"
                />
              </label>

              <label className="text-sm text-gray-600">
                Slot Start
                <input
                  type="time"
                  value={scheduleForm.slot_start}
                  onChange={(e) => updateSchedule("slot_start", e.target.value)}
                  className="block w-full border rounded-lg px-4 py-3 mt-1"
                />
              </label>

              <label className="text-sm text-gray-600">
                Slot End
                <input
                  type="time"
                  value={scheduleForm.slot_end}
                  onChange={(e) => updateSchedule("slot_end", e.target.value)}
                  className="block w-full border rounded-lg px-4 py-3 mt-1"
                />
              </label>

              <label className="text-sm text-gray-600">
                Apply for Test – Open Date
                <input
                  type="date"
                  value={scheduleForm.application_open_date}
                  onChange={(e) => updateSchedule("application_open_date", e.target.value)}
                  className="block w-full border rounded-lg px-4 py-3 mt-1"
                />
              </label>

              <label className="text-sm text-gray-600">
                Apply for Test – Close Date
                <input
                  type="date"
                  value={scheduleForm.application_close_date}
                  onChange={(e) => updateSchedule("application_close_date", e.target.value)}
                  className="block w-full border rounded-lg px-4 py-3 mt-1"
                />
              </label>

              <label className="text-sm text-gray-600">
                Writing Close Date
                <input type="date" value={scheduleForm.writing_close_date}
                  min={scheduleForm.application_close_date || undefined}
                  onChange={(e) => updateSchedule("writing_close_date", e.target.value)}
                  className="block w-full border rounded-lg px-4 py-3 mt-1" required />
                <span className="block text-xs text-gray-500 mt-1">Last date for the test; registration must close earlier.</span>
              </label>

              <label className="text-sm text-gray-600 md:col-span-2">
                Portion
                <textarea
                  value={scheduleForm.portion}
                  onChange={(e) => updateSchedule("portion", e.target.value)}
                  rows={3}
                  placeholder="Enter test portion"
                  className="block w-full border rounded-lg px-4 py-3 mt-1"
                />
              </label>

              <label className="text-sm text-gray-600 md:col-span-2">
                Chapter
                <input
                  value={scheduleForm.chapter}
                  onChange={(e) => updateSchedule("chapter", e.target.value)}
                  placeholder="Enter chapter"
                  className="block w-full border rounded-lg px-4 py-3 mt-1"
                />
              </label>
            </div>

            <div className="flex gap-3">
              <button
                type="submit"
                disabled={saving}
                className="bg-blue-700 text-white px-6 py-3 rounded-lg disabled:opacity-50"
              >
                {saving
                  ? "Saving..."
                  : scheduleForm.id
                  ? "Update Test"
                  : "Post Test"}
              </button>
              <button
                type="button"
                onClick={() => {
                  resetScheduleForm();
                  setSection("");
                }}
                disabled={saving}
                className="px-6 py-3 bg-gray-100 rounded-lg"
              >
                Cancel
              </button>
            </div>
          </form>
        </Card>
      )}

      {section === "mark-entry" && (
        <Card>
          <div className="flex flex-wrap items-start gap-4 justify-between mb-5">
            <div>
              <h3 className="text-xl font-bold text-blue-800">
                Test Batch – Enter Marks
              </h3>
              <p className="text-sm text-gray-500 mt-1">
                Select a Test Batch test and click Load Students to view the
                students who registered for that test.
              </p>
            </div>
            <button
              onClick={() => {
                if (standalone) {
                  router.push(
                    "/faculty-dashboard/test?id=" +
                      encodeURIComponent(adminId)
                  );
                  return;
                }

                setSection("");
                setSelectedMarkTest("");
                setMarkTest(null);
                setStudents([]);
              }}
              className="px-4 py-2 bg-gray-100 rounded-lg"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 mb-6">
            <div>
              <label className="text-sm text-gray-600">
                Board
                <select
                  className="block w-full border rounded-lg px-4 py-3 mt-1 bg-white"
                  value={markBoardFilter}
                  onChange={(event) => {
                    setMarkBoardFilter(event.target.value);
                    setMarkClassFilter("");
                    setMarkSubjectFilter("");
                    setSelectedMarkTest("");
                    setMarkTest(null);
                    setStudents([]);
                    setOriginalStudents([]);
                  }}
                >
                  <option value="">All Boards</option>
                  {markBoardOptions.map((board) => (
                    <option key={board.code} value={board.code}>{board.name}</option>
                  ))}
                </select>
              </label>
            </div>

            <div>
              <label className="text-sm text-gray-600">
                Subject
                <select
                  className="block w-full border rounded-lg px-4 py-3 mt-1 bg-white"
                  value={markSubjectFilter}
                  onChange={(event) => {
                    setMarkSubjectFilter(event.target.value);
                    setSelectedMarkTest("");
                    setMarkTest(null);
                    setStudents([]);
                    setOriginalStudents([]);
                    setError("");
                    setMessage("");
                  }}
                >
                  <option value="">All Subjects</option>
                  <option value="Mathematics">Mathematics</option>
                  <option value="Physics">Physics</option>
                </select>
              </label>
            </div>

            <div>
              <label className="text-sm text-gray-600">
                Class
                <select
                  className="block w-full border rounded-lg px-4 py-3 mt-1 bg-white"
                  value={markClassFilter}
                  onChange={(event) => {
                    setMarkClassFilter(event.target.value);
                    setMarkSubjectFilter(markSubjectFilter);
                    setSelectedMarkTest("");
                    setMarkTest(null);
                    setStudents([]);
                    setOriginalStudents([]);
                  }}
                >
                  <option value="">All Classes</option>
                  {markClassOptions.map((className) => (
                    <option key={className} value={className}>Class {className}</option>
                  ))}
                </select>
              </label>
            </div>

            <div>
              <label className="text-sm text-gray-600">
                Test Series
                <select
                  className="block w-full border rounded-lg px-4 py-3 mt-1 bg-white"
                  value={markSeriesFilter}
                  onChange={async (event) => {
                    const seriesId = event.target.value;
                    setMarkSeriesFilter(seriesId);
                    setSelectedMarkTest("");
                    setMarkTest(null);
                    setStudents([]);
                    setOriginalStudents([]);
                    setError("");
                    setMessage("");

                    if (!seriesId) return;

                    // Apply the selected Board/Class filters to the tests as well.
                    // Do not load a State Board student/test while CBSE (or another
                    // board) is selected.
                    const matchingTests = filteredMarkTests.filter(
                      (test) => String(test.test_series_id) === String(seriesId)
                    );

                    if (matchingTests.length === 1) {
                      const testCode = matchingTests[0].test_code;
                      setSelectedMarkTest(testCode);
                      await loadMarkEntry(testCode);
                      return;
                    }

                    try {
                      setLoadingMarks(true);
                      const data = await api(
                        "/test-batch/mark-entry/series/" +
                          encodeURIComponent(seriesId) +
                          "?adminId=" +
                          encodeURIComponent(adminId)
                      );

                      const selectedBoardName =
                        markBoardOptions.find((b) => b.code === markBoardFilter)?.name || "";

                      const filteredStudents = (data.students || []).filter((student) => {
                        const boardMatches =
                          !markBoardFilter ||
                          String(student.board || "").trim().toLowerCase() ===
                            selectedBoardName.trim().toLowerCase();

                        const classMatches =
                          !markClassFilter ||
                          String(student.class || "").trim() === String(markClassFilter).trim();

                        return boardMatches && classMatches;
                      });

                      setStudents(
                        filteredStudents.map((student) => ({
                          ...student,
                          marks_obtained: "",
                          remarks: "",
                        }))
                      );
                      setOriginalStudents([]);
                      setMessage(
                        matchingTests.length
                          ? "Students loaded for the selected Test Series. Select a Test Code to enter marks for a specific test."
                          : "No posted tests found for the selected Board, Class and Test Series."
                      );
                    } catch (err) {
                      setError(err.message);
                    } finally {
                      setLoadingMarks(false);
                    }
                  }}
                >
                  <option value="">All Test Series</option>
                  {testSeries.map((series) => (
                    <option key={series.id} value={series.id}>
                      {series.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="lg:col-span-2">
              <label className="text-sm text-gray-600">
                Test Code
                <select
                  className="block w-full border rounded-lg px-4 py-3 mt-1 bg-white"
                  value={selectedMarkTest}
                  onChange={(event) => {
                    setSelectedMarkTest(event.target.value);
                    setMarkTest(null);
                    setStudents([]);
                    setOriginalStudents([]);
                    setError("");
                  }}
                >
                  <option value="">
                    {filteredMarkTests.length ? "Select Test Code" : "No tests found"}
                  </option>
                  {filteredMarkTests.map((test) => (
                    <option key={test.test_code} value={test.test_code}>
                      {test.test_code} — {test.subject_name} — {test.status}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex items-end">
              <button
                onClick={() => loadMarkEntry(selectedMarkTest)}
                disabled={!selectedMarkTest || loadingMarks}
                className="w-full bg-blue-600 text-white px-5 py-3 rounded-lg hover:bg-blue-700 disabled:bg-blue-300"
              >
                {loadingMarks ? "Loading..." : "Load Students"}
              </button>
            </div>
          </div>

          {!selectedMarkTest && !markSeriesFilter ? (
            <div className="border border-dashed rounded-lg p-8 text-center text-gray-500">
              Select a Test Series or Test Code to load students.
            </div>
          ) : loadingMarks ? (
            <p className="text-gray-500">Loading students...</p>
          ) : !markTest && markSeriesFilter ? (
            students.length === 0 ? (
              <div className="border border-dashed rounded-lg p-8 text-center text-gray-500">
                No registered students found for the selected Test Series.
              </div>
            ) : (
              <div className="border rounded-lg overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-blue-700 text-white">
                    <tr>
                      <th className="text-left px-4 py-3">Student Name</th>
                      <th className="text-left px-4 py-3">Class</th>
                      <th className="text-left px-4 py-3">Roll No</th>
                    </tr>
                  </thead>
                  <tbody>
                    {students.map((student) => (
                      <tr key={student.roll_no} className="border-t">
                        <td className="px-4 py-3">{student.name}</td>
                        <td className="px-4 py-3">{student.class}</td>
                        <td className="px-4 py-3">{student.roll_no}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : !markTest ? (
            <p className="text-gray-500">Unable to load the selected test.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-5">
                <div className="bg-gray-50 rounded-lg p-3">
                  <div className="text-xs text-gray-500">Test Code</div>
                  <div className="font-semibold">{markTest.test_code}</div>
                </div>
                <div className="bg-gray-50 rounded-lg p-3">
                  <div className="text-xs text-gray-500">Test Batch</div>
                  <div className="font-semibold">
                    {markTest.test_series_name}
                  </div>
                </div>
                <div className="bg-gray-50 rounded-lg p-3">
                  <div className="text-xs text-gray-500">Subject</div>
                  <div className="font-semibold">{markTest.subject_name}</div>
                </div>
                <div className="bg-gray-50 rounded-lg p-3">
                  <div className="text-xs text-gray-500">Registered Students</div>
                  <div className="font-semibold">
                    {visibleMarkStudents.length}
                  </div>
                </div>
                <div className="bg-gray-50 rounded-lg p-3">
                  <div className="text-xs text-gray-500">Max Marks</div>
                  <div className="font-semibold">{markTest.total_marks}</div>
                </div>
              </div>

              <div className="mb-5 flex flex-wrap items-end gap-3">
  <div className="max-w-sm flex-1">
    <label className="text-sm text-gray-600">Writing Date — Registered Students Only
      <select className="block w-full border rounded-lg px-4 py-3 mt-1 bg-white" value={selectedWritingDate} onChange={(event) => { setSelectedWritingDate(event.target.value); setOverallBulkEditing(false); setEditingMarkRoll(""); setError(""); setMessage(""); }}>
        <option value="">Select Writing Date</option>
        {markWritingDates.map((date) => <option key={date} value={date}>{formatDate(date)}</option>)}
      </select>
    </label>
    <p className="text-xs text-gray-500 mt-1">Only students registered for this test on the selected date are shown.</p>
  </div>
  {!isAdminUser && selectedWritingDate && (
    <div className="flex flex-wrap items-center gap-2">
      {getOverallMarkEditRequest()?.status === "Approved" && overallBulkEditing ? (
        <button type="button" onClick={saveOverallTestEdit} disabled={saving} className="rounded-lg bg-green-600 px-5 py-3 font-semibold text-white disabled:opacity-50">{saving ? "Saving..." : "Save All Changes"}</button>
      ) : (
        <button type="button" onClick={requestOverallTestEdit} disabled={saving || getOverallMarkEditRequest()?.status === "Pending"} className="rounded-lg bg-yellow-500 px-5 py-3 font-semibold text-white disabled:opacity-50">
          {getOverallMarkEditRequest()?.status === "Pending" ? "Overall Edit Request Pending" : "Edit Entire Test"}
        </button>
      )}
      {getOverallMarkEditRequest()?.status === "Approved" && <span className="text-sm font-medium text-green-700">Admin approved</span>}
    </div>
  )}
</div>
              {markTest.manual_mark_entry_enabled === false ? (
                <div className="border border-yellow-200 bg-yellow-50 rounded-lg p-5 text-yellow-800">
                  Manual mark entry is disabled for this test in Post Test
                  settings. Use the configured bulk CSV / Excel workflow.
                </div>
              ) : visibleMarkStudents.length === 0 ? (
                <div className="border border-dashed rounded-lg p-8 text-center text-gray-500">
                  No Test Batch students are registered for this test yet.
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto border rounded-lg">
                    <table className="w-full min-w-[950px]">
                      <thead className="bg-blue-700 text-white">
                        <tr>
                          <th className="p-3 text-left">Student Name</th>
                          <th className="p-3 text-left">Class</th>
                          <th className="p-3 text-left">Roll No</th>
                          <th className="p-3 text-left">Marks Obtained</th>
                          <th className="p-3 text-left">Max Marks</th>
                          <th className="p-3 text-left">Edit</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleMarkStudents.map((student, index) => {
                          const rowEditRequest = getStudentMarkEditRequest(student);
                          const hasSavedMark = String(student.marks_obtained ?? "").trim() !== "";
                          const persistedStudent = originalStudents.find(
                            (original) => original.roll_no === student.roll_no
                          );
                          const hasPersistedMark = String(persistedStudent?.marks_obtained ?? "").trim() !== "";
                          const rowApproved = rowEditRequest?.status === "Approved";
                          const overallRequest = getOverallMarkEditRequest();
                          const overallSnapshotRolls = new Set(getOverallEditSnapshot(overallRequest).map((row) => String(row.roll_no).trim().toUpperCase()));
                          const overallRowApproved = overallRequest?.status === "Approved" && overallBulkEditing && overallSnapshotRolls.has(String(student.roll_no).trim().toUpperCase());
                          const locked = !isAdminUser ? (
                            ((hasPersistedMark || markTest.marks_entry_status === "Finalized") &&
                              !(overallRowApproved || (rowApproved && editingMarkRoll === student.roll_no)))
                          ) : (
                            markTest.marks_entry_status === "Finalized" &&
                            markTest.lock_marks_after_final_submission !== false
                          );

                          return (
                            <tr
                              key={student.roll_no}
                              className={
                                index % 2 === 0
                                  ? "bg-gray-50 border-b"
                                  : "border-b"
                              }
                            >
                              <td className="p-3 font-medium">
                                {student.name}
                              </td>
                              <td className="p-3">
                                {student.class || "-"}
                              </td>
                              <td className="p-3 font-semibold text-blue-700">
                                {student.roll_no}
                              </td>
                              <td className="p-3">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  maxLength={12}
                                  className="w-full max-w-[180px] border rounded-lg px-3 py-2 disabled:bg-gray-100"
                                  placeholder="Marks / A"
                                  value={student.marks_obtained}
                                  disabled={locked}
                                  onChange={(event) =>
                                    updateStudent(
                                      student.roll_no,
                                      "marks_obtained",
                                      event.target.value
                                    )
                                  }
                                />
                              </td>
                              <td className="p-3">{markTest.total_marks}</td>
                              <td className="p-3">
                                {isAdminUser ? (
                                  <button type="button" onClick={editMarks} disabled={saving} className="bg-yellow-500 text-white px-4 py-2 rounded-lg disabled:opacity-50">Edit</button>
                                ) : rowApproved ? (
                                  editingMarkRoll === student.roll_no ? (
                                    <button type="button" onClick={() => saveApprovedTestBatchMark(student)} disabled={saving} className="bg-green-600 text-white px-4 py-2 rounded-lg disabled:opacity-50">{saving ? "Saving..." : "Save"}</button>
                                  ) : (
                                    <button type="button" onClick={() => requestTestBatchMarkEdit(student)} disabled={saving} className="bg-yellow-500 text-white px-4 py-2 rounded-lg disabled:opacity-50">Edit</button>
                                  )
                                ) : (
                                  <button type="button" onClick={() => requestTestBatchMarkEdit(student)} disabled={saving || rowEditRequest?.status === "Pending" || !hasSavedMark} className="bg-yellow-500 text-white px-4 py-2 rounded-lg disabled:opacity-50">
                                    {rowEditRequest?.status === "Pending" ? "Request Pending" : "Request Edit"}
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex flex-wrap gap-3 items-center mt-5">
                    {markTest.marks_entry_status === "Finalized" && (
                      <button
                        onClick={editMarks}
                        disabled={saving}
                        className="bg-yellow-500 text-white px-6 py-3 rounded-lg disabled:opacity-50"
                      >
                        {saving ? "Unlocking..." : "Edit Marks"}
                      </button>
                    )}

                    <button
                      onClick={saveMarks}
                      disabled={
                        saving ||
                        finalizing ||
                        Boolean(editingMarkRoll) ||
                        markTest.marks_entry_status === "Finalized"
                      }
                      className="bg-blue-700 text-white px-6 py-3 rounded-lg disabled:opacity-50"
                    >
                      {saving
                        ? "Saving..."
                        : "Submit Entered Marks"}
                    </button>

                    {markTest.marks_entry_status === "Finalized" && (
                      <span className="text-sm font-semibold text-green-700">
                        Finalized and locked
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-gray-500 mt-3">
                    Leave a marks field blank to clear that saved draft mark.
                    Enter A for an absent result if required by the mark sheet.
                  </p>
                </>
              )}
            </>
          )}
        </Card>
      )}

      {section === "list" && (
        <Card>
          <div className="flex flex-wrap gap-3 items-center mb-5">
            <h3 className="text-xl font-bold text-blue-800 mr-auto">
              Test Batch – Test List
            </h3>
            {standalone && (
              <button
                type="button"
                onClick={() =>
                  router.push(
                    "/faculty-dashboard/test?id=" +
                      encodeURIComponent(adminId)
                  )
                }
                className="px-4 py-2 bg-gray-100 rounded-lg"
              >
                Close
              </button>
            )}

            <select
              className="border rounded-lg px-4 py-2 bg-white"
              value={listClassFilter}
              onChange={(event) => {
                setListClassFilter(event.target.value);
                setSearch("");
              }}
            >
              <option value="">Select Class</option>
              {listClassOptions.map((className) => (
                <option key={className} value={className}>
                  Class {className}
                </option>
              ))}
            </select>

            <select
              className="border rounded-lg px-4 py-2 bg-white"
              value={listBoardFilter}
              onChange={(event) => {
                setListBoardFilter(event.target.value);
                setSearch("");
              }}
            >
              <option value="">Select Board</option>
              {boardOptions.map((board) => (
                <option key={board.code} value={board.code}>
                  {board.name}
                </option>
              ))}
            </select>

            <select
              className="border rounded-lg px-4 py-2 bg-white"
              value={listSubjectFilter}
              onChange={(event) => {
                setListSubjectFilter(event.target.value);
                setSearch("");
              }}
            >
              <option value="">Select Subject</option>
              <option value="Mathematics">Mathematics</option>
              <option value="Physics">Physics</option>
            </select>

            <select
              className="border rounded-lg px-4 py-2 bg-white"
              value={listSeriesFilter}
              onChange={(event) => {
                setListSeriesFilter(event.target.value);
                setSearch("");
              }}
            >
              <option value="">Select Test Series</option>
              {testSeries.map((series) => (
                <option key={series.id} value={series.id}>
                  {series.name}
                </option>
              ))}
            </select>

            {listClassFilter &&
              listBoardFilter &&
              listSubjectFilter &&
              listSeriesFilter && (
                <>
                  <input
                    className="border rounded-lg px-4 py-2"
                    placeholder="Search test code"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                  <button
                    onClick={exportTests}
                    className="bg-gray-700 text-white px-5 py-2 rounded-lg"
                  >
                    Export
                  </button>
                </>
              )}
          </div>

          {!listClassFilter ||
          !listBoardFilter ||
          !listSubjectFilter ||
          !listSeriesFilter ? (
            <div className="border border-dashed rounded-lg p-10 text-center text-gray-500">
              Select Class, Board, Subject and Test Series to display Test Batch tests.
            </div>
          ) : loading ? (
            <p className="text-gray-500">Loading...</p>
          ) : listFilteredTests.length === 0 ? (
            <p className="text-gray-500">
              No Test Batch tests found for the selected filters.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1200px]">
                <thead className="bg-blue-700 text-white">
                  <tr>
                    <th className="p-3 text-left">Code</th>
                    <th className="p-3 text-left">Test Batch</th>
                    <th className="p-3 text-left">Subject</th>
                    <th className="p-3 text-left">Test Date</th>
                    <th className="p-3 text-left">Writing Date</th>
                    <th className="p-3 text-left">Marks</th>
                    <th className="p-3 text-left">Status</th>
                    <th className="p-3 text-left">Marks Status</th>
                    <th className="p-3 text-left">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {listFilteredTests.map((test, index) => (
                    <tr
                      key={test.id}
                      className={
                        index % 2 === 0 ? "bg-gray-50 border-b" : "border-b"
                      }
                    >
                      <td className="p-3 font-semibold text-blue-700">
                        {test.test_code}
                      </td>
                      <td className="p-3">{test.test_series_name}</td>
                      <td className="p-3">{test.subject_name}</td>
                      <td className="p-3">{formatDate(test.test_date)}</td>
                      <td className="p-3">{formatDate(test.writing_date)}</td>
                      <td className="p-3">{test.total_marks}</td>
                      <td className="p-3">{test.status}</td>
                      <td className="p-3">{test.marks_entry_status}</td>
                      <td className="p-3 flex gap-2">
                        {isAdminUser ? (
                          <button
                            onClick={() => openPostTestScheduler(test)}
                            className="bg-yellow-500 text-white px-3 py-1 rounded"
                          >
                            Edit Schedule
                          </button>
                        ) : (
                          (() => {
                            const editRequest = getScheduleEditRequest(test);
                            if (editRequest?.status === "Approved") {
                              return (
                                <button
                                  onClick={() => openPostTestScheduler(test, editRequest.id)}
                                  className="bg-green-600 text-white px-3 py-1 rounded"
                                >
                                  Edit Schedule
                                </button>
                              );
                            }
                            return (
                              <button
                                onClick={() => requestScheduleEdit(test)}
                                disabled={saving || editRequest?.status === "Pending"}
                                className="bg-yellow-500 text-white px-3 py-1 rounded disabled:opacity-50"
                              >
                                {editRequest?.status === "Pending" ? "Request Pending" : "Request Edit"}
                              </button>
                            );
                          })()
                        )}
                        <button
                          onClick={() => deleteTest(test)}
                          className="bg-red-600 text-white px-3 py-1 rounded"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {section === "registered-students" && (
        <Card>
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <h3 className="text-xl font-bold text-blue-800">
                Test Batch – Registered Students
              </h3>
              <p className="text-sm text-gray-500 mt-1">
                Select a posted Test Batch test to view only the students who
                registered for that test and the date and slot they selected.
              </p>
            </div>
            <button
              onClick={() => {
                if (standalone) {
                  router.push(
                    "/faculty-dashboard/test?id=" +
                      encodeURIComponent(adminId)
                  );
                  return;
                }
                setSection("");
                setRegisteredStudentTest("");
                setRegisteredStudents([]);
              }}
              className="px-4 py-2 bg-gray-100 rounded-lg"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 mb-6">
            <div>
              <label className="text-sm text-gray-600">
                Board
                <select
                  className="block w-full border rounded-lg px-4 py-3 mt-1 bg-white"
                  value={registeredBoardFilter}
                  onChange={(event) => {
                    setRegisteredBoardFilter(event.target.value);
                    setRegisteredClassFilter("");
                    setRegisteredStudentTest("");
                    setRegisteredStudents([]);
                  }}
                >
                  <option value="">All Boards</option>
                  {boardOptions.map((board) => (
                    <option key={board.code} value={board.code}>{board.name}</option>
                  ))}
                </select>
              </label>
            </div>

            <div>
              <label className="text-sm text-gray-600">
                Class
                <select
                  className="block w-full border rounded-lg px-4 py-3 mt-1 bg-white"
                  value={registeredClassFilter}
                  onChange={(event) => {
                    setRegisteredClassFilter(event.target.value);
                    setRegisteredStudentTest("");
                    setRegisteredStudents([]);
                  }}
                >
                  <option value="">All Classes</option>
                  {registeredClassOptions.map((className) => (
                    <option key={className} value={className}>Class {className}</option>
                  ))}
                </select>
              </label>
            </div>

            <div>
              <label className="text-sm text-gray-600">
                Test Series
                <select
                  className="block w-full border rounded-lg px-4 py-3 mt-1 bg-white"
                  value={registeredSeriesFilter}
                  onChange={(event) => {
                    setRegisteredSeriesFilter(event.target.value);
                    setRegisteredStudentTest("");
                    setRegisteredStudents([]);
                  }}
                >
                  <option value="">All Test Series</option>
                  {testSeries.map((series) => (
                    <option key={series.id} value={series.id}>
                      {series.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="lg:col-span-2">
              <label className="text-sm text-gray-600">
                Select Test
                <select
                  className="block w-full border rounded-lg px-4 py-3 mt-1 bg-white"
                  value={registeredStudentTest}
                  onChange={(event) =>
                    setRegisteredStudentTest(event.target.value)
                  }
                >
                  <option value="">Select Test</option>
                  {registeredFilteredTests.map((test) => (
                    <option key={test.test_code} value={test.test_code}>
                      {test.test_code} — {test.test_series_name} —{" "}
                      {test.subject_name} — {test.status}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="bg-gray-50 border rounded-lg px-4 py-3">
              <div className="text-xs text-gray-500">Registered Students</div>
              <div className="font-semibold text-blue-800 mt-1">
                {registeredStudents.length}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-3 mb-6">
            <button
              type="button"
              onClick={exportRegisteredStudentsPdf}
              disabled={!registeredStudentTest || registeredStudents.length === 0 || loadingRegisteredStudents}
              className="px-4 py-2 rounded-lg bg-red-600 text-white disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Export PDF
            </button>
            <button
              type="button"
              onClick={exportRegisteredStudentsExcel}
              disabled={!registeredStudentTest || registeredStudents.length === 0 || loadingRegisteredStudents}
              className="px-4 py-2 rounded-lg bg-green-600 text-white disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Export Excel
            </button>
          </div>

          {!registeredStudentTest ? (
            <div className="border border-dashed rounded-lg p-8 text-center text-gray-500">
              Select a Test Batch test to view its registered students.
            </div>
          ) : loadingRegisteredStudents ? (
            <p className="text-gray-500">Loading registered students...</p>
          ) : registeredStudents.length === 0 ? (
            <div className="border border-dashed rounded-lg p-8 text-center text-gray-500">
              No students have registered for this test yet.
            </div>
          ) : (
            <div className="overflow-x-auto border rounded-lg">
              <table className="w-full min-w-[1000px]">
                <thead className="bg-blue-700 text-white">
                  <tr>
                    <th className="p-3 text-left">Student Name</th>
                    <th className="p-3 text-left">Class</th>
                    <th className="p-3 text-left">Roll No</th>
                    <th className="p-3 text-left">Test Date</th>
                    <th className="p-3 text-left">Test Slot</th>
                    <th className="p-3 text-left">Registration Status</th>
                  </tr>
                </thead>
                <tbody>
                  {registeredStudents.map((student, index) => (
                    <tr
                      key={student.roll_no}
                      className={
                        index % 2 === 0 ? "bg-gray-50 border-b" : "border-b"
                      }
                    >
                      <td className="p-3 font-medium">{student.name}</td>
                      <td className="p-3">{student.class || "-"}</td>
                      <td className="p-3 font-semibold text-blue-700">
                        {student.roll_no}
                      </td>
                      <td className="p-3">
                        {formatDate(student.registered_writing_date)}
                      </td>
                      <td className="p-3">
                        {formatTime(student.registered_slot_start)} –{" "}
                        {formatTime(student.registered_slot_end)}
                      </td>
                      <td className="p-3">{student.registration_status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

    </div>
  );
}