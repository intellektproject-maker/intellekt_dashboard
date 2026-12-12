"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import TestBatchStudentTests from "../../../test-batch/student/TestBatchStudentTests";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ||
  process.env.NEXT_PUBLIC_API_URL ||
  "https://responsible-wonder-production.up.railway.app";

const ADMIN_IDS = ["IG001", "IG002"];

function formatDate(value) {
  if (!value) return "-";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString("en-IN");
}
function percent(value) { return Number(value || 0).toFixed(2); }
function money(value) { return Number(value || 0).toLocaleString("en-IN"); }

async function api(path, options = {}) {
  const response = await fetch(API_BASE + path, {
    cache: "no-store",
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

function Card({ children, className = "" }) {
  return <div className={"bg-white rounded-2xl shadow-md border border-gray-200 p-5 md:p-6 " + className}>{children}</div>;
}
function Header({ title, description }) {
  return <div className="mb-5"><h2 className="text-xl md:text-2xl font-bold text-blue-800">{title}</h2>{description && <p className="text-sm text-gray-500 mt-1">{description}</p>}</div>;
}
function ErrorText({ error }) { return error ? <p className="text-red-600 text-sm mt-3">{error}</p> : null; }
function Loading({ text = "Loading..." }) { return <p className="text-gray-500 py-4">{text}</p>; }
function AdminGate({ adminId, children }) {
  if (!ADMIN_IDS.includes(String(adminId).toUpperCase())) {
    return <Card><h2 className="text-xl font-bold text-red-700">Unauthorized</h2><p className="text-gray-600 mt-2">Test Batch management is available only to authorized administrators.</p></Card>;
  }
  return children;
}
function useAdminId() {
  const params = useSearchParams();
  return (params.get("id") || "").toUpperCase().trim();
}
function SeriesSelect({ series, value, onChange, allLabel = "All Test Series" }) {
  return <select value={value} onChange={(e) => onChange(e.target.value)} className="border rounded-lg px-3 py-2 bg-white">
    {allLabel && <option value="">{allLabel}</option>}
    {series.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
  </select>;
}

function StudentsSection({ adminId }) {
  const params = useSearchParams();
  const router = useRouter();
  const admissionEnquiryId = params.get("admitEnquiryId") || "";
  const admissionToken = params.get("admissionToken") || "";
  const admissionCompletedRef = useRef(false);
  const [prefillLoadedId, setPrefillLoadedId] = useState("");
  const [series, setSeries] = useState([]);
  const [students, setStudents] = useState([]);
  const [search, setSearch] = useState("");
  const [seriesFilter, setSeriesFilter] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [availableClasses, setAvailableClasses] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const studentsPerPage = 10;
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [nextRoll, setNextRoll] = useState("IAT001");
  useEffect(() => {
    if (!admissionEnquiryId || !admissionToken) return;

    let cancellationSent = false;
    const restorePendingOnExit = () => {
      if (cancellationSent || admissionCompletedRef.current) return;
      cancellationSent = true;
      const cancelUrl = API_BASE + "/enquiries/" + encodeURIComponent(admissionEnquiryId) + "/admission/cancel";
      const payload = new URLSearchParams({ admission_token: admissionToken });
      if (navigator.sendBeacon && navigator.sendBeacon(cancelUrl, payload)) return;
      fetch(cancelUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ admission_token: admissionToken }),
        keepalive: true
      }).catch((err) => console.error("Could not restore Test Batch enquiry to Pending on exit:", err));
    };

    window.addEventListener("pagehide", restorePendingOnExit);
    return () => {
      window.removeEventListener("pagehide", restorePendingOnExit);
      restorePendingOnExit();
    };
  }, [admissionEnquiryId, admissionToken]);

  const [form, setForm] = useState({
    roll_no: "",
    name: "",
    class: "",
    board: "",
    phone: "",
    email: "",
    school_name: "",
    parent_name: "",
    secondary_contact: "",
    reference: "",
    password: "",
    date_of_birth: "",
    academic_year_from: "",
    academic_year_to: "",
    test_series_id: "",
    physics_test_series_id: "",
    mathematics_test_series_id: "",
    same_series_for_both: false,
    subjects: ""
  });

  async function loadSeries() {
    const d = await api("/test-batch/series?adminId=" + encodeURIComponent(adminId));
    setSeries(d.series || []);
    setForm((f) => ({
      ...f,
      test_series_id: f.test_series_id || (d.series?.[0] ? String(d.series[0].id) : ""),
      physics_test_series_id: f.physics_test_series_id || f.test_series_id || (d.series?.[0] ? String(d.series[0].id) : ""),
      mathematics_test_series_id: f.mathematics_test_series_id || f.test_series_id || (d.series?.[0] ? String(d.series[0].id) : "")
    }));
  }

  async function loadNextRoll() {
    try {
      const d = await api("/test-batch/students/next-roll?adminId=" + encodeURIComponent(adminId));
      setNextRoll(d.roll_no || "IAT001");
    } catch {
      setNextRoll("IAT001");
    }
  }

  async function loadStudents() {
    setLoading(true);
    try {
      const p = new URLSearchParams({ adminId });
      if (search.trim()) p.set("search", search.trim());
      if (seriesFilter) p.set("seriesId", seriesFilter);
      if (classFilter) p.set("class", classFilter);
      const d = await api("/test-batch/students?" + p.toString());
      setStudents(d.students || []);
      setAvailableClasses(Array.isArray(d.available_classes) ? d.available_classes : []);
      if (classFilter && !(d.available_classes || []).includes(classFilter)) {
        setClassFilter("");
      }
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    Promise.all([loadSeries(), loadNextRoll()]).catch((e) => setError(e.message));
  }, [adminId]);

  useEffect(() => {
    if (!admissionEnquiryId || !admissionToken || !series.length || prefillLoadedId === admissionEnquiryId) return;
    let cancelled = false;
    (async () => {
      try {
        const enquiry = await api("/enquiries/" + encodeURIComponent(admissionEnquiryId));
        if (enquiry.batch !== "Test Batch") throw new Error("This enquiry belongs to Regular Batch. Open the Regular Add Student form.");
        const combined = String(enquiry.class_board || "");
        const dash = combined.lastIndexOf("-");
        const board = dash >= 0 ? combined.slice(0, dash).trim() : "";
        const classValue = dash >= 0 ? combined.slice(dash + 1).trim() : "";
        const wanted = String(enquiry.subjects || "").toLowerCase();
        const hasMath = wanted.includes("math");
        const hasPhysics = wanted.includes("phys");
        const subjects = wanted.includes("both") || (hasMath && hasPhysics)
          ? "Both"
          : hasPhysics ? "Physics" : hasMath ? "Mathematics" : "";
        if (cancelled) return;
        setForm({
          roll_no: "",
          name: enquiry.student_name || "",
          class: classValue,
          board,
          phone: String(enquiry.mobile_number || "").replace(/\D/g, "").slice(0, 10),
          email: "",
          school_name: enquiry.school_name || "",
          parent_name: enquiry.parent_name || "",
          secondary_contact: String(enquiry.secondary_contact || "").replace(/\D/g, "").slice(0, 10),
          reference: enquiry.reference || "",
          password: "",
          date_of_birth: enquiry.date_of_birth ? String(enquiry.date_of_birth).slice(0, 10) : "",
          academic_year_from: enquiry.academic_year_from ? String(enquiry.academic_year_from) : "",
          academic_year_to: enquiry.academic_year_to ? String(enquiry.academic_year_to) : "",
          test_series_id: series[0] ? String(series[0].id) : "",
          physics_test_series_id: series[0] ? String(series[0].id) : "",
          mathematics_test_series_id: series[0] ? String(series[0].id) : "",
          same_series_for_both: subjects === "Both",
          subjects
        });
        setShowForm(true);
        setEditing(null);
        setPrefillLoadedId(admissionEnquiryId);
        setError("");
      } catch (e) {
        if (!cancelled) setError(e.message || "Failed to prefill Test Batch student form");
      }
    })();
    return () => { cancelled = true; };
  }, [adminId, admissionEnquiryId, admissionToken, series, prefillLoadedId]);

  useEffect(() => {
    setCurrentPage(1);
    const t = setTimeout(loadStudents, 150);
    return () => clearTimeout(t);
  }, [adminId, search, seriesFilter, classFilter]);

  function emptyForm() {
    return {
      roll_no: "",
      name: "",
      class: "",
      board: "",
        phone: "",
      email: "",
      school_name: "",
      parent_name: "",
      secondary_contact: "",
      reference: "",
      password: "",
      date_of_birth: "",
      academic_year_from: "",
      academic_year_to: "",
      test_series_id: series[0] ? String(series[0].id) : "",
      physics_test_series_id: series[0] ? String(series[0].id) : "",
      mathematics_test_series_id: series[0] ? String(series[0].id) : "",
      same_series_for_both: false,
      subjects: ""
    };
  }

  function openAddStudent() {
    setEditing(null);
    setForm(emptyForm());
    setShowForm(true);
    loadNextRoll();
    setError("");
  }

  function resetForm() {
    setEditing(null);
    setForm(emptyForm());
    setShowForm(false);
  }

  function editStudent(s) {
    setEditing(s.roll_no);
    setForm({
      roll_no: s.roll_no || "",
      name: s.name || "",
      class: s.class || "",
      board: s.board || "",
      phone: s.phone || "",
      email: s.email || "",
      school_name: s.school_name || "",
      parent_name: s.parent_name || "",
      secondary_contact: s.secondary_contact || "",
      reference: s.reference || "",
      password: "",
      date_of_birth: s.date_of_birth ? String(s.date_of_birth).slice(0, 10) : "",
      academic_year_from: s.academic_year_from ? String(s.academic_year_from) : "",
      academic_year_to: s.academic_year_to ? String(s.academic_year_to) : "",
      test_series_id: String(s.test_series_id || ""),
      physics_test_series_id: String(s.physics_test_series_id || s.test_series_id || ""),
      mathematics_test_series_id: String(s.mathematics_test_series_id || s.test_series_id || ""),
      same_series_for_both: String(s.physics_test_series_id || s.test_series_id || "") === String(s.mathematics_test_series_id || s.test_series_id || ""),
      subjects: s.subjects || ""
    });
    setShowForm(true);
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError("");

    try {
      if (admissionEnquiryId && admissionToken) {
        await api("/enquiries/" + encodeURIComponent(admissionEnquiryId) + "/admission/start", {
          method: "POST",
          body: JSON.stringify({ admission_token: admissionToken })
        });
      }
      if (!editing && !form.roll_no.trim()) throw new Error("Roll number is required; enter it manually.");
      if (!editing && !/^IAT[0-9]{3,}$/i.test(form.roll_no.trim())) throw new Error("Test Batch roll number must use the IAT format, for example IAT014.");
      if (!editing && students.some((s) => String(s.roll_no || "").trim().toUpperCase() === form.roll_no.trim().toUpperCase())) throw new Error("This Test Batch roll number already exists. Please enter a different roll number.");
      if (!form.name.trim()) throw new Error("Student name is required");
      if (!form.class) throw new Error("Select a class");
      if (!form.subjects) throw new Error("Select at least one subject");
      if (admissionEnquiryId) {
        if (form.subjects === "Physics" && !form.physics_test_series_id) throw new Error("Select Physics Test Series");
        if (form.subjects === "Mathematics" && !form.mathematics_test_series_id) throw new Error("Select Mathematics Test Series");
        if (form.subjects === "Both" && (!form.physics_test_series_id || !form.mathematics_test_series_id)) {
          throw new Error("Select a Test Series for both Mathematics and Physics");
        }
      } else if (!form.physics_test_series_id || !form.mathematics_test_series_id) {
        throw new Error("Select a test series for both Physics and Mathematics");
      }
      if (form.phone && !/^\d{10}$/.test(form.phone.trim())) {
        throw new Error("Phone number must contain exactly 10 digits");
      }

      if (form.academic_year_from && !/^\d{4}$/.test(form.academic_year_from)) throw new Error("Academic Year From must be a four-digit year.");
      if (form.academic_year_to && !/^\d{4}$/.test(form.academic_year_to)) throw new Error("Academic Year To must be a four-digit year.");
      if (form.academic_year_from && form.academic_year_to && Number(form.academic_year_to) <= Number(form.academic_year_from)) throw new Error("Academic Year To must be later than Academic Year From.");

      const payload = {
        ...form,
        adminId,
        enquiry_id: admissionEnquiryId || null,
        admission_token: admissionToken || null,
        test_series_id: Number(admissionEnquiryId && form.subjects === "Mathematics" ? form.mathematics_test_series_id : form.physics_test_series_id),
        physics_test_series_id: Number(form.physics_test_series_id || form.mathematics_test_series_id),
        mathematics_test_series_id: Number(form.mathematics_test_series_id || form.physics_test_series_id)
      };

      if (!payload.password) delete payload.password;

      if (editing) {
        await api("/test-batch/students/" + encodeURIComponent(editing), {
          method: "PUT",
          body: JSON.stringify(payload)
        });
      } else {
        const result = await api("/test-batch/students", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        setNextRoll(result.roll_no || "IAT001");
      }

      if (admissionEnquiryId) admissionCompletedRef.current = true;
      resetForm();
      if (admissionEnquiryId) router.replace("/faculty-dashboard/manage-test-batch-students?id=" + encodeURIComponent(adminId) + "&batch=test");
      await Promise.all([loadStudents(), loadNextRoll()]);
    } catch (e) {
      if (admissionEnquiryId && admissionToken) {
        try {
          await api("/enquiries/" + encodeURIComponent(admissionEnquiryId) + "/admission/cancel", {
            method: "POST",
            body: JSON.stringify({ admission_token: admissionToken })
          });
        } catch (restoreError) {
          console.error("Could not restore enquiry to Pending:", restoreError);
        }
      }
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function closeStudentForm() {
    if (admissionEnquiryId && admissionToken) {
      try {
        await api("/enquiries/" + encodeURIComponent(admissionEnquiryId) + "/admission/cancel", {
          method: "POST",
          body: JSON.stringify({ admission_token: admissionToken })
        });
      } catch (e) {
        setError(e.message);
      }
      router.replace("/faculty-dashboard/manage-test-batch-students?id=" + encodeURIComponent(adminId) + "&batch=test");
    }
    resetForm();
  }

  async function removeStudent(rollNo) {
    if (!window.confirm("Delete Test Batch student " + rollNo + "?")) return;
    try {
      await api("/test-batch/students/" + encodeURIComponent(rollNo), {
        method: "DELETE",
        headers: { "x-admin-id": adminId }
      });
      await Promise.all([loadStudents(), loadNextRoll()]);
    } catch (e) {
      setError(e.message);
    }
  }

  const totalPages = Math.max(1, Math.ceil(students.length / studentsPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedStudents = students.slice(
    (safePage - 1) * studentsPerPage,
    safePage * studentsPerPage
  );

  return (
    <div className="mt-8 space-y-5">
      <div className="border-t-4 border-blue-700 pt-6">
        <Header
          title="Test Batch Students"
          description="Dedicated student management for Test Batch. Regular Student records remain completely separate."
        />
      </div>

      <Card>
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-gray-800">Test Batch Student Records</h3>
            <p className="text-sm text-gray-500 mt-1">
              Add students with the same profile information used in Regular Student management.
              Roll numbers must be entered manually and must be unique. Select the Test Series for each student.
            </p>
            <a
              href={"/faculty-dashboard/test-batch/student-record?id=" + encodeURIComponent(adminId)}
              className="mt-3 inline-flex rounded-lg border border-blue-700 px-4 py-2 font-semibold text-blue-700 hover:bg-blue-50"
            >
              Open Student Record
            </a>
          </div>
          <button
            type="button"
            onClick={openAddStudent}
            className="bg-blue-700 hover:bg-blue-800 text-white px-6 py-3 rounded-lg font-semibold whitespace-nowrap"
          >
            Add Test Batch Student
          </button>
        </div>
        <ErrorText error={error} />
      </Card>

      <Card>
        <div className="flex flex-wrap gap-3 mb-5">
          <input
            className="border rounded-lg px-4 py-2 flex-1 min-w-[220px]"
            placeholder="Search name or roll number"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <SeriesSelect series={series} value={seriesFilter} onChange={setSeriesFilter} />
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="border rounded-lg px-3 py-2 bg-white"
          >
            <option value="">All Classes</option>
            {availableClasses.map((className) => (
              <option key={className} value={className}>
                Class {className}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={loadStudents}
            className="bg-blue-700 text-white px-5 py-2 rounded-lg hover:bg-blue-800"
          >
            Refresh
          </button>
        </div>

        {loading ? (
          <Loading />
        ) : students.length === 0 ? (
          <p className="text-gray-500">No Test Batch students found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1200px] border-collapse">
              <thead>
                <tr className="bg-blue-700 text-white">
                  <th className="text-left p-3">Roll No</th>
                  <th className="text-left p-3">Name</th>
                  <th className="text-left p-3">Class</th>
                  <th className="text-left p-3">Board</th>
                  <th className="text-left p-3">Phone</th>
                  <th className="text-left p-3">Email</th>
                  <th className="text-left p-3">School</th>
                  <th className="text-left p-3">Test Series</th>
                  <th className="text-left p-3">Added</th>
                  <th className="text-left p-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedStudents.map((s, i) => (
                  <tr
                    key={s.roll_no}
                    className={i % 2 === 0 ? "bg-gray-50 border-b" : "bg-white border-b"}
                  >
                    <td className="p-3 font-semibold">{s.roll_no}</td>
                    <td className="p-3">{s.name}</td>
                    <td className="p-3">{s.class || "-"}</td>
                    <td className="p-3">{s.board || "-"}</td>
                    <td className="p-3">{s.phone || "-"}</td>
                    <td className="p-3">{s.email || "-"}</td>
                    <td className="p-3">{s.school_name || "-"}</td>
                    <td className="p-3">{s.test_series_name}</td>
                    <td className="p-3">{formatDate(s.created_at)}</td>
                    <td className="p-3">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => editStudent(s)}
                          className="bg-yellow-500 hover:bg-yellow-600 text-white px-3 py-1 rounded"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => removeStudent(s.roll_no)}
                          className="bg-red-600 hover:bg-red-700 text-white px-3 py-1 rounded"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 mt-5">
                <p className="text-sm text-gray-500">
                  Showing {(safePage - 1) * studentsPerPage + 1}-
                  {Math.min(safePage * studentsPerPage, students.length)} of {students.length} students
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                    disabled={safePage === 1}
                    className="px-4 py-2 rounded-lg border bg-white disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Previous
                  </button>
                  {Array.from({ length: totalPages }, (_, index) => index + 1).map((page) => (
                    <button
                      key={page}
                      type="button"
                      onClick={() => setCurrentPage(page)}
                      className={
                        page === safePage
                          ? "px-4 py-2 rounded-lg bg-blue-700 text-white"
                          : "px-4 py-2 rounded-lg border bg-white"
                      }
                    >
                      {page}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                    disabled={safePage === totalPages}
                    className="px-4 py-2 rounded-lg border bg-white disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      {showForm && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl p-5 md:p-8 w-full max-w-6xl my-8">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-6">
              <div>
                <h2 className="text-xl font-semibold text-gray-800">
                  {editing ? "Edit Test Batch Student" : "Add Test Batch Student"}
                </h2>
                <p className="text-sm text-gray-500 mt-1">
                  This form writes only to the Test Batch student database.
                </p>
              </div>
              <button
                type="button"
                onClick={closeStudentForm}
                className="bg-gray-200 hover:bg-gray-300 text-gray-800 px-4 py-2 rounded-lg font-medium"
              >
                Close
              </button>
            </div>

            <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Roll Number</label>
                <input
                  type="text"
                  value={form.roll_no}
                  onChange={(e) => {
                    const value = e.target.value.toUpperCase();
                    setForm((prev) => ({
                      ...prev,
                      roll_no: value,
                      ...(!prev.password || prev.password === prev.roll_no ? { password: value } : {})
                    }));
                  }}
                  disabled={Boolean(editing)}
                  required={!editing}
                  placeholder="Enter roll number (e.g., IAT014)"
                  className={`w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-blue-400 disabled:bg-gray-100 ${!editing && form.roll_no.trim() && students.some((s) => String(s.roll_no || "").trim().toUpperCase() === form.roll_no.trim().toUpperCase()) ? "border-red-500" : ""}`}
                />
                {!editing && <p className={`text-xs mt-1 ${form.roll_no.trim() && students.some((s) => String(s.roll_no || "").trim().toUpperCase() === form.roll_no.trim().toUpperCase()) ? "text-red-600" : "text-gray-500"}`}>{form.roll_no.trim() && students.some((s) => String(s.roll_no || "").trim().toUpperCase() === form.roll_no.trim().toUpperCase()) ? "This roll number already exists. Enter a different roll number." : "Enter a unique Test Batch roll number manually."}</p>}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Student Name *</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Enter student name"
                  required
                  className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-blue-400"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Class *</label>
                <select
                  value={form.class}
                  onChange={(e) => setForm({ ...form, class: e.target.value })}
                  required
                  className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-blue-400 bg-white"
                >
                  <option value="">Select class</option>
                  <option value="10">10th</option>
                  <option value="11">11</option>
                  <option value="12">12</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Board</label>
                <select
                  value={form.board}
                  onChange={(e) => setForm({ ...form, board: e.target.value })}
                  className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-blue-400 bg-white"
                >
                  <option value="">Select board</option>
                  <option value="State Board">State Board</option>
                  <option value="CBSE">CBSE</option>
                  <option value="ICSE">ICSE</option>
                  <option value="ISC">ISC</option>
                </select>
              </div>


              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })}
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="Enter 10 digit phone number"
                  className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-blue-400"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="Enter email"
                  className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-blue-400"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
                <input
                  type="text"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder={editing ? "Leave blank to keep current password" : "Optional - defaults to roll number"}
                  className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-blue-400"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">School Name</label>
                <input
                  type="text"
                  value={form.school_name}
                  onChange={(e) => setForm({ ...form, school_name: e.target.value })}
                  placeholder="Enter school name"
                  className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-blue-400"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Date of Birth</label>
                <input type="date" value={form.date_of_birth} onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })} max={new Date().toISOString().slice(0, 10)} className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-blue-400" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Academic Year From</label>
                <select value={form.academic_year_from} onChange={(e) => setForm((prev) => ({ ...prev, academic_year_from: e.target.value, academic_year_to: prev.academic_year_to && Number(prev.academic_year_to) > Number(e.target.value) ? prev.academic_year_to : "" }))} className="w-full border rounded-lg px-4 py-3 bg-white">
                  <option value="">Select start year</option>
                  {Array.from({ length: 3 }, (_, i) => new Date().getFullYear() + i).map((year) => <option key={year} value={String(year)}>{year}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Academic Year To</label>
                <select value={form.academic_year_to} onChange={(e) => setForm({ ...form, academic_year_to: e.target.value })} className="w-full border rounded-lg px-4 py-3 bg-white">
                  <option value="">Select end year</option>
                  {Array.from({ length: 4 }, (_, i) => new Date().getFullYear() + i + 1).map((year) => <option key={year} value={String(year)} disabled={Boolean(form.academic_year_from) && Number(year) <= Number(form.academic_year_from)}>{year}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Parent Name</label>
                <input type="text" value={form.parent_name} onChange={(e) => setForm({ ...form, parent_name: e.target.value })} placeholder="Enter parent name" className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-blue-400" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Secondary Contact</label>
                <input type="text" inputMode="numeric" maxLength={10} value={form.secondary_contact} onChange={(e) => setForm({ ...form, secondary_contact: e.target.value.replace(/\D/g, "").slice(0, 10) })} placeholder="Enter secondary contact" className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-blue-400" />
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">Reference</label>
                <input type="text" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} placeholder="Enter reference" maxLength={150} className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-blue-400" />
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-2">Enrolled Subjects *</label>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {[
                    ["Mathematics", "Mathematics"],
                    ["Physics", "Physics"],
                    ["Both", "Both"]
                  ].map(([value, label]) => (
                    <label
                      key={value}
                      className="border rounded-xl px-4 py-4 flex items-center gap-3 cursor-pointer hover:bg-gray-50"
                    >
                      <input
                        type="radio"
                        name="test-batch-subjects"
                        value={value}
                        checked={form.subjects === value}
                        onChange={(e) => {
                          const nextSubjects = e.target.value;
                          if (!admissionEnquiryId) {
                            setForm({ ...form, subjects: nextSubjects });
                            return;
                          }
                          setForm({
                            ...form,
                            subjects: nextSubjects,
                            physics_test_series_id: nextSubjects === "Mathematics" ? form.mathematics_test_series_id : form.physics_test_series_id,
                            mathematics_test_series_id: nextSubjects === "Physics" ? form.physics_test_series_id : form.mathematics_test_series_id,
                            same_series_for_both: nextSubjects === "Both" ? form.same_series_for_both : false
                          });
                        }}
                        required
                        className="h-4 w-4"
                      />
                      <span className="text-base text-gray-700">{label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="md:col-span-2">
                {(!admissionEnquiryId || form.subjects === "Both") && (
                  <label className="flex items-center gap-2 text-sm font-medium text-gray-700 mb-3">
                    <input
                      type="checkbox"
                      checked={form.same_series_for_both}
                      onChange={(e) => setForm({
                        ...form,
                        same_series_for_both: e.target.checked,
                        mathematics_test_series_id: e.target.checked ? form.physics_test_series_id : form.mathematics_test_series_id
                      })}
                      className="h-4 w-4"
                    />
                    Same for both
                  </label>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(!admissionEnquiryId || form.subjects === "Physics" || form.subjects === "Both") && (
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Physics Test Series *</label>
                      <select
                        value={form.physics_test_series_id}
                        onChange={(e) => setForm({
                          ...form,
                          physics_test_series_id: e.target.value,
                          test_series_id: e.target.value,
                          mathematics_test_series_id: form.same_series_for_both || (admissionEnquiryId && form.subjects === "Physics")
                            ? e.target.value
                            : form.mathematics_test_series_id
                        })}
                        required
                        className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-blue-400 bg-white"
                      >
                        <option value="">Select Physics Test Series</option>
                        {series.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </div>
                  )}
                  {(!admissionEnquiryId || form.subjects === "Mathematics" || form.subjects === "Both") && (
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Mathematics Test Series *</label>
                      <select
                        value={form.mathematics_test_series_id}
                        onChange={(e) => setForm({
                          ...form,
                          mathematics_test_series_id: e.target.value,
                          physics_test_series_id: admissionEnquiryId && form.subjects === "Mathematics"
                            ? e.target.value
                            : form.physics_test_series_id,
                          same_series_for_both: false
                        })}
                        required
                        className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-blue-400 bg-white"
                      >
                        <option value="">Select Mathematics Test Series</option>
                        {series.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </div>
                  )}
                </div>
              </div>

              <div className="md:col-span-2 flex flex-wrap gap-3 pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="bg-blue-700 hover:bg-blue-800 text-white px-6 py-3 rounded-lg font-semibold disabled:opacity-60"
                >
                  {saving
                    ? editing ? "Updating..." : "Saving..."
                    : editing ? "Update Test Batch Student" : "Add Test Batch Student"}
                </button>
                <button
                  type="button"
                  onClick={resetForm}
                  className="bg-gray-200 hover:bg-gray-300 text-gray-800 px-6 py-3 rounded-lg font-semibold"
                >
                  Cancel
                </button>
              </div>
            </form>

            <ErrorText error={error} />
          </div>
        </div>
      )}
    </div>
  );
}

function MarksSection({ adminId }) {
  const [series,setSeries]=useState([]), [students,setStudents]=useState([]), [marks,setMarks]=useState([]);
  const [seriesFilter,setSeriesFilter]=useState(""), [search,setSearch]=useState(""), [testFilter,setTestFilter]=useState("");
  const [editingId,setEditingId]=useState(null), [loading,setLoading]=useState(true), [error,setError]=useState("");
  const [form,setForm]=useState({roll_no:"",test_code:"",subject_name:"",total_marks:"",marks_obtained:"",comments:""});
  async function loadSeries(){const d=await api("/test-batch/series?adminId="+encodeURIComponent(adminId));setSeries(d.series||[]);}
  async function loadStudents(){const d=await api("/test-batch/students?adminId="+encodeURIComponent(adminId));setStudents(d.students||[]);}
  async function loadMarks(){
    setLoading(true); try{const p=new URLSearchParams({adminId});if(seriesFilter)p.set("seriesId",seriesFilter);if(search.trim())p.set("search",search.trim());if(testFilter.trim())p.set("testCode",testFilter.trim());const d=await api("/test-batch/marks?"+p.toString());setMarks(d.marks||[]);setError("");}catch(e){setError(e.message)}finally{setLoading(false)}
  }
  useEffect(()=>{Promise.all([loadSeries(),loadStudents()]).catch(e=>setError(e.message))},[adminId]);
  useEffect(()=>{const t=setTimeout(loadMarks,120);return()=>clearTimeout(t)},[adminId,seriesFilter,search,testFilter]);
  function reset(){setEditingId(null);setForm({roll_no:"",test_code:"",subject_name:"",total_marks:"",marks_obtained:"",comments:""});}
  function edit(m){setEditingId(m.id);setForm({roll_no:m.roll_no,test_code:m.test_code,subject_name:m.subject_name||"",total_marks:m.total_marks,marks_obtained:m.marks_obtained,comments:m.comments||""});window.scrollTo({top:0,behavior:"smooth"});}
  async function submit(e){
    e.preventDefault();setError("");
    try{
      const p={...form,adminId,total_marks:Number(form.total_marks),marks_obtained:String(form.marks_obtained).trim()};
      if(!p.roll_no||!p.test_code||!p.subject_name||!p.total_marks||!p.marks_obtained)throw new Error("Student, test code, subject, total marks and obtained marks are required");
      if(editingId){
        const record=marks.find((item)=>String(item.id)===String(editingId));
        if(!record)throw new Error("Mark record not found. Refresh and try again.");
        await api("/test-batch/record-edit-requests",{
          method:"POST",
          body:JSON.stringify({
            facultyId:adminId,
            recordType:"marks",
            roll_no:record.roll_no,
            test_code:record.test_code,
            subject_name:record.subject_name,
            requested_value:String(form.marks_obtained).trim()
          })
        });
        window.alert("Edit request sent to the admin. The mark will remain unchanged until approval.");
      }else{
        await api("/test-batch/marks",{method:"POST",body:JSON.stringify(p)});
      }
      reset();await loadMarks();
    }catch(e){setError(e.message)}
  }
  async function remove(id){if(!window.confirm("Delete this Test Batch mark?"))return;try{await api("/test-batch/marks/"+id,{method:"DELETE",headers:{"x-admin-id":adminId}});await loadMarks()}catch(e){setError(e.message)}}
  const summary=useMemo(()=>{const n=marks.filter(m=>m.marks_obtained!=="A");const total=n.reduce((s,m)=>s+Number(m.total_marks||0),0);const obtained=n.reduce((s,m)=>s+Number(m.marks_obtained||0),0);return{total,obtained,percentage:total?obtained/total*100:0}},[marks]);

  return <div className="mt-8 space-y-5">
    <div className="border-t-4 border-blue-700 pt-6"><Header title="Test Batch Marks Management" description="Marks are stored only in Test Batch tables and never in Regular Student marks." /></div>
    <Card><form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      <select disabled={Boolean(editingId)} className="border rounded-lg px-4 py-3 bg-white disabled:bg-gray-100" value={form.roll_no} onChange={e=>setForm({...form,roll_no:e.target.value})} required><option value="">Select Student</option>{students.map(s=><option key={s.roll_no} value={s.roll_no}>{s.roll_no} - {s.name} ({s.test_series_name})</option>)}</select>
      <input disabled={Boolean(editingId)} className="border rounded-lg px-4 py-3 disabled:bg-gray-100" placeholder="Test Code *" value={form.test_code} onChange={e=>setForm({...form,test_code:e.target.value})} required />
      <input disabled={Boolean(editingId)} className="border rounded-lg px-4 py-3 disabled:bg-gray-100" placeholder="Subject *" value={form.subject_name} onChange={e=>setForm({...form,subject_name:e.target.value})} required />
      <input disabled={Boolean(editingId)} className="border rounded-lg px-4 py-3 disabled:bg-gray-100" type="number" min="1" step="0.01" placeholder="Total Marks *" value={form.total_marks} onChange={e=>setForm({...form,total_marks:e.target.value})} required />
      <input className="border rounded-lg px-4 py-3" placeholder="Obtained Marks / A" value={form.marks_obtained} onChange={e=>setForm({...form,marks_obtained:e.target.value})} required />
      <input disabled={Boolean(editingId)} className="border rounded-lg px-4 py-3 disabled:bg-gray-100" placeholder="Comments" value={form.comments} onChange={e=>setForm({...form,comments:e.target.value})} />
      <div className="md:col-span-2 lg:col-span-3 flex gap-3"><button className="bg-blue-700 text-white px-6 py-3 rounded-lg hover:bg-blue-800">{editingId?"Request Edit Approval":"Add Mark"}</button><button type="button" onClick={reset} className="bg-gray-200 px-6 py-3 rounded-lg">Reset</button></div>
    </form><ErrorText error={error}/></Card>
    <Card>
      <div className="flex flex-wrap gap-3 mb-5"><SeriesSelect series={series} value={seriesFilter} onChange={setSeriesFilter}/><input className="border rounded-lg px-4 py-2 flex-1 min-w-[220px]" placeholder="Search roll number or student" value={search} onChange={e=>setSearch(e.target.value)}/><input className="border rounded-lg px-4 py-2" placeholder="Test code" value={testFilter} onChange={e=>setTestFilter(e.target.value)}/><button onClick={loadMarks} className="bg-blue-700 text-white px-5 py-2 rounded-lg">Refresh</button></div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5"><div className="bg-blue-50 rounded-xl p-4"><p className="text-sm text-gray-500">Total Marks</p><p className="text-xl font-bold text-blue-800">{money(summary.total)}</p></div><div className="bg-green-50 rounded-xl p-4"><p className="text-sm text-gray-500">Obtained Marks</p><p className="text-xl font-bold text-green-700">{money(summary.obtained)}</p></div><div className="bg-gray-50 rounded-xl p-4"><p className="text-sm text-gray-500">Percentage</p><p className="text-xl font-bold">{percent(summary.percentage)}%</p></div></div>
      {loading?<Loading/>:marks.length===0?<p className="text-gray-500">No Test Batch marks found.</p>:<div className="overflow-x-auto"><table className="w-full min-w-[1200px] border-collapse"><thead><tr className="bg-blue-700 text-white"><th className="p-3 text-left">Roll No</th><th className="p-3 text-left">Name</th><th className="p-3 text-left">Series</th><th className="p-3 text-left">Test</th><th className="p-3 text-left">Subject</th><th className="p-3 text-left">Obtained</th><th className="p-3 text-left">Total</th><th className="p-3 text-left">Percentage</th><th className="p-3 text-left">Result</th><th className="p-3 text-left">Entered/Updated By</th><th className="p-3 text-left">Actions</th></tr></thead><tbody>{marks.map((m,i)=><tr key={m.id} className={i%2===0?"bg-gray-50 border-b":"bg-white border-b"}><td className="p-3 font-semibold">{m.roll_no}</td><td className="p-3">{m.name}</td><td className="p-3">{m.test_series_name}</td><td className="p-3">{m.test_code}</td><td className="p-3">{m.subject_name}</td><td className="p-3">{m.marks_obtained}</td><td className="p-3">{m.total_marks}</td><td className="p-3">{percent(m.percentage)}%</td><td className="p-3">{m.result_status}</td><td className="p-3 text-xs text-gray-600">{m.updated_by_name||m.entered_by_name||"-"}<br />{m.updated_at||m.entered_at||m.created_at?new Date(m.updated_at||m.entered_at||m.created_at).toLocaleString():"-"}</td><td className="p-3"><div className="flex gap-2"><button onClick={()=>edit(m)} className="bg-yellow-500 text-white px-3 py-1 rounded">Request Edit</button><button onClick={()=>remove(m.id)} className="bg-red-600 text-white px-3 py-1 rounded">Delete</button></div></td></tr>)}</tbody></table></div>}
    </Card>
  </div>;
}

function AttendanceSection({ adminId }) {
  const [series,setSeries]=useState([]);
  const [rows,setRows]=useState([]);
  const [report,setReport]=useState([]);
  const [approvedEditRequests,setApprovedEditRequests]=useState([]);
  const today=new Date().toISOString().slice(0,10);
  const [seriesFilter,setSeriesFilter]=useState("");
  const [search,setSearch]=useState("");
  const [date,setDate]=useState(today);
  const [from,setFrom]=useState(today);
  const [to,setTo]=useState(today);
  const [mode,setMode]=useState("daily");
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");

  async function loadSeries(){
    const d=await api("/test-batch/series?adminId="+encodeURIComponent(adminId));
    setSeries(d.series||[]);
  }

  async function loadRows(){
    setLoading(true);
    try{
      const p=new URLSearchParams({adminId,date});
      if(seriesFilter)p.set("seriesId",seriesFilter);
      if(search.trim())p.set("search",search.trim());

      const d=await api("/test-batch/attendance?"+p.toString());
      setRows(d.attendance||[]);
      await loadApprovedEditRequests();
      setError("");
    }catch(e){
      setError(e.message);
    }finally{
      setLoading(false);
    }
  }

  async function loadApprovedEditRequests(){
    try{
      const d=await api("/test-batch/record-edit-requests/approved?facultyId="+encodeURIComponent(adminId));
      setApprovedEditRequests(Array.isArray(d)?d:[]);
    }catch(e){setError(e.message);}
  }

  async function loadReport(){
    try{
      const p=new URLSearchParams({adminId,from,to});
      if(seriesFilter)p.set("seriesId",seriesFilter);
      if(search.trim())p.set("search",search.trim());

      const d=await api("/test-batch/attendance-report?"+p.toString());
      setReport(d.attendance||[]);
    }catch(e){
      setError(e.message);
    }
  }

  useEffect(()=>{
    loadSeries().catch(e=>setError(e.message));
    loadApprovedEditRequests();
  },[adminId]);

  useEffect(()=>{
    const t=setTimeout(loadRows,100);
    return()=>clearTimeout(t);
  },[adminId,date,seriesFilter,search]);

  useEffect(()=>{
    const t=setTimeout(loadReport,150);
    return()=>clearTimeout(t);
  },[adminId,from,to,seriesFilter,search]);

  function period(next){
    const end=new Date(date+"T00:00:00");
    const start=new Date(end);
    if(next==="weekly")start.setDate(end.getDate()-6);
    if(next==="monthly")start.setDate(1);
    const iso=d=>d.toISOString().slice(0,10);
    setMode(next);
    setFrom(iso(start));
    setTo(iso(end));
  }

  function setStatus(rowKey,status){
    setRows(prev=>prev.map(r=>`${r.roll_no}|${String(r.test_code||'').trim().toUpperCase()}`===rowKey?{...r,status}:r));
  }

  async function saveAll(){
    const records=rows
      .filter(r=>r.status==="Present"||r.status==="Absent")
      .map(r=>({roll_no:r.roll_no,test_code:r.test_code,status:r.status}));

    if(!records.length){
      setError("Select Present or Absent for at least one eligible student.");
      return;
    }

    setSaving(true);
    try{
      await api("/test-batch/attendance",{
        method:"POST",
        body:JSON.stringify({adminId,attendanceDate:date,records})
      });
      await Promise.all([loadRows(),loadReport()]);
      setError("");
    }catch(e){
      setError(e.message);
    }finally{
      setSaving(false);
    }
  }

  async function editStatus(id,status){
    if(!status)return;
    const row=rows.find(item=>String(item.id)===String(id));
    if(!row){setError("Attendance record not found. Refresh and try again.");return;}
    try{
      await api("/test-batch/record-edit-requests",{
        method:"POST",
        body:JSON.stringify({
          facultyId:adminId,
          recordType:"attendance",
          roll_no:row.roll_no,
          attendance_date:String(row.attendance_date||date).slice(0,10),
          requested_value:status
        })
      });
      window.alert("Attendance edit request sent to the admin. Attendance will remain unchanged until approval.");
    }catch(e){setError(e.message);}
  }

  async function applyApprovedAttendanceEdit(request){
    if(!request)return;
    try{
      await api("/test-batch/record-edit-requests/"+request.id+"/apply",{
        method:"POST",
        body:JSON.stringify({facultyId:adminId})
      });
      window.alert("Approved attendance edit applied successfully.");
      await Promise.all([loadRows(),loadReport(),loadApprovedEditRequests()]);
    }catch(e){setError(e.message);}
  }

  function approvedRequestForRow(row){
    const rowDate=String(row.attendance_date||date).slice(0,10);
    return approvedEditRequests.find(request=>
      request.record_type==="attendance" &&
      String(request.roll_no||"").trim().toUpperCase()===String(row.roll_no||"").trim().toUpperCase() &&
      String(request.attendance_date||"").slice(0,10)===rowDate &&
      request.status==="Approved"
    );
  }

  const stats=useMemo(()=>{
    const p=report.filter(r=>r.status==="Present").length;
    const a=report.filter(r=>r.status==="Absent").length;
    const t=p+a;
    return{p,a,t,percentage:t?p/t*100:0};
  },[report]);

  return <div className="mt-8 space-y-5">
    <div className="border-t-4 border-blue-700 pt-6">
      <Header
        title="Test Batch Attendance Management"
        description="Only Test Batch students who have a registered test application for the selected date are included. Regular Student attendance remains separate."
      />
    </div>

    <Card>
      <div className="flex flex-wrap gap-3 items-center">
        <label className="text-sm font-medium">Test Date</label>
        <input
          type="date"
          className="border rounded-lg px-3 py-2"
          value={date}
          max={today}
          onChange={e=>setDate(e.target.value)}
        />
        <SeriesSelect series={series} value={seriesFilter} onChange={setSeriesFilter}/>
        <input
          className="border rounded-lg px-3 py-2 flex-1 min-w-[220px]"
          placeholder="Search roll number or name"
          value={search}
          onChange={e=>setSearch(e.target.value)}
        />
        <button
          onClick={saveAll}
          disabled={saving||loading||rows.length===0}
          className="bg-blue-700 text-white px-5 py-2 rounded-lg disabled:opacity-50"
        >
          {saving?"Saving...":"Save Attendance"}
        </button>
      </div>

      <p className="text-sm text-gray-500 mt-3">
        Students without a test registration/application on {formatDate(date)} are completely excluded from this list.
      </p>
      <ErrorText error={error}/>
    </Card>

    <Card>
      {loading ? (
        <Loading />
      ) : rows.length===0 ? (
        <p className="text-gray-500">
          No Test Batch students have a registered test application for this date.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse">
            <thead>
              <tr className="bg-blue-700 text-white">
                <th className="p-3 text-left">Roll No</th>
                <th className="p-3 text-left">Name</th>
                <th className="p-3 text-left">Test Code</th>
                <th className="p-3 text-left">Series</th>
                <th className="p-3 text-left">Date</th>
                <th className="p-3 text-left">Status</th>
                <th className="p-3 text-left">Entered/Updated By</th>
                <th className="p-3 text-left">Edit</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r,i)=>(
                <tr key={`${r.roll_no}-${r.test_code}`} className={i%2===0?"bg-gray-50 border-b":"bg-white border-b"}>
                  <td className="p-3 font-semibold">{r.roll_no}</td>
                  <td className="p-3">{r.name}</td>
                  <td className="p-3 font-medium">{r.test_code || "-"}</td>
                  <td className="p-3">{r.test_series_name}</td>
                  <td className="p-3">{formatDate(r.attendance_date||date)}</td>
                  <td className="p-3">
                    {(() => {
                      const currentStatus = r.status || "";
                      return (
                        <div className="flex flex-wrap items-center gap-3">
                          {["", "Present", "Absent"].map((status) => (
                            <label
                              key={status || "not-marked"}
                              className="inline-flex items-center gap-2 cursor-pointer"
                            >
                              <input
                                type="radio"
                                name={`test-batch-attendance-${r.roll_no}-${r.test_code}`}
                                value={status}
                                checked={currentStatus === status}
                                onChange={() => setStatus(`${r.roll_no}|${String(r.test_code||'').trim().toUpperCase()}`, status)}
                                className="h-4 w-4 accent-blue-700"
                              />
                              <span>{status || "Not Marked"}</span>
                            </label>
                          ))}
                        </div>
                      );
                    })()}
                  </td>
                  <td className="p-3 text-xs text-gray-600">{r.id?(r.edited_by_name||r.marked_by_name||"-"):"-"}<br />{r.id?(r.edited_at||r.marked_at?new Date(r.edited_at||r.marked_at).toLocaleString():"-"):"-"}</td>
                  <td className="p-3">
                    Change status above, then Save
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>

  </div>;
}

function DashboardSection({ adminId }) {
  const [series,setSeries]=useState([]),[seriesFilter,setSeriesFilter]=useState(""),[from,setFrom]=useState(""),[to,setTo]=useState(""),[data,setData]=useState(null),[error,setError]=useState("");
  async function load(){try{const p=new URLSearchParams({adminId});if(seriesFilter)p.set("seriesId",seriesFilter);if(from)p.set("from",from);if(to)p.set("to",to);setData(await api("/test-batch/dashboard?"+p.toString()));setError("")}catch(e){setError(e.message)}}
  useEffect(()=>{api("/test-batch/series?adminId="+encodeURIComponent(adminId)).then(d=>setSeries(d.series||[])).catch(e=>setError(e.message))},[adminId]);
  useEffect(()=>{load()},[adminId,seriesFilter,from,to]);
  if(!data)return <Card><Loading/><ErrorText error={error}/></Card>;
  return <div className="space-y-5"><Header title="Test Batch Dashboard" description="Dedicated dashboard for Test Batch Students. Regular Student data is not included."/><Card><div className="flex flex-wrap gap-3"><SeriesSelect series={series} value={seriesFilter} onChange={setSeriesFilter}/><input type="date" className="border rounded-lg px-3 py-2" value={from} onChange={e=>setFrom(e.target.value)}/><input type="date" className="border rounded-lg px-3 py-2" value={to} onChange={e=>setTo(e.target.value)}/><button onClick={load} className="bg-blue-700 text-white px-5 py-2 rounded-lg">Refresh</button></div></Card><Card><p className="text-gray-500 text-base">Total Test Batch Students</p><p className="text-4xl font-bold text-blue-800 mt-2">{data.totalStudents}</p></Card><ErrorText error={error}/></div>;
}

function StudentDashboardSection({ rollNo }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [marksOpen, setMarksOpen] = useState(false);

  useEffect(() => {
    api("/test-batch/student/" + encodeURIComponent(rollNo))
      .then(setData)
      .catch((e) => setError(e.message));
  }, [rollNo]);

  if (!data) {
    return (
      <Card>
        <Loading text="Loading your Test Batch dashboard..." />
        <ErrorText error={error} />
      </Card>
    );
  }

  const student = data.student || {};
  const marks = Array.isArray(data.marks) ? data.marks : [];

  const subjectValue = String(student.subjects || "").trim().toLowerCase();
  const enrolledSubjects =
    subjectValue === "both"
      ? ["Physics", "Mathematics"]
      : subjectValue === "physics"
        ? ["Physics"]
        : subjectValue === "mathematics"
          ? ["Mathematics"]
          : [];

  // Group marks by the subject selected when the Test Batch test was posted.
  // This keeps Physics and Mathematics marks completely separated.
  const subjectsWithMarks = marks
    .map((mark) => String(mark.subject_name || "").trim())
    .filter(Boolean);

  const displaySubjects = [...new Set([...enrolledSubjects, ...subjectsWithMarks])].filter(
    (subject) =>
      subject.toLowerCase() === "physics" ||
      subject.toLowerCase() === "mathematics"
  );

  const marksBySubject = displaySubjects.map((subject) => ({
    subject,
    rows: marks.filter(
      (mark) =>
        String(mark.subject_name || "").trim().toLowerCase() ===
        subject.toLowerCase()
    ),
  }));

  const numericMarks = marks
    .map((m) => {
      const obtained = Number(m.marks_obtained);
      const total = Number(m.total_marks);
      if (!Number.isFinite(obtained) || !Number.isFinite(total) || total <= 0) return null;
      return { obtained, total };
    })
    .filter(Boolean);

  const totalObtained = numericMarks.reduce((sum, m) => sum + m.obtained, 0);
  const totalPossible = numericMarks.reduce((sum, m) => sum + m.total, 0);
  const marksPercentage = totalPossible ? (totalObtained / totalPossible) * 100 : 0;

  return (
    <div className="space-y-7">
      <div>
        <h1 className="text-3xl md:text-4xl font-bold text-blue-800">
          Student Dashboard
        </h1>
        <p className="text-gray-600 mt-2">
          Welcome, <span className="font-semibold">{student.name || "-"}</span>
        </p>
      </div>

      <Card>
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b pb-5 mb-6">
          <div>
            <p className="text-sm text-gray-500">Student Details</p>
            <h2 className="text-2xl font-bold text-blue-800 mt-1">
              {student.name || "-"}
            </h2>
          </div>
          <div className="rounded-xl bg-blue-50 border border-blue-100 px-5 py-3">
            <p className="text-xs text-gray-500">Roll Number</p>
            <p className="text-xl font-bold text-blue-800">{student.roll_no || rollNo}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <Detail label="Class" value={student.class} />
          <Detail label="Board" value={student.board} />
          <Detail label="Enrolled Subjects" value={student.subjects} />
          <Detail label="Test Series" value={student.test_series_name} />
        </div>
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <p className="text-sm text-gray-500">Test Series</p>
          <p className="text-xl font-bold text-blue-800 mt-2">
            {student.test_series_name || "-"}
          </p>
        </Card>
        <Card>
          <p className="text-sm text-gray-500">Enrolled Subjects</p>
          <p className="text-xl font-bold text-blue-800 mt-2">
            {student.subjects || "-"}
          </p>
        </Card>
        <Card>
          <p className="text-sm text-gray-500">Marks Average</p>
          <p className="text-3xl font-bold text-blue-800 mt-2">
            {percent(marksPercentage)}%
          </p>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <button
          type="button"
          onClick={() => setMarksOpen(true)}
          className="text-left bg-white rounded-2xl shadow-md border border-gray-200 p-5 md:p-6 hover:shadow-lg hover:border-blue-300 transition-all min-h-[150px]"
        >
          <p className="text-sm text-gray-500">Test Batch</p>
          <h2 className="text-xl md:text-2xl font-bold text-blue-800 mt-1">
            Marks
          </h2>
          <p className="text-sm text-gray-500 mt-2">
            View your Test Batch marks and results.
          </p>
          <div className="mt-5 flex items-center justify-between">
            <span className="text-sm font-semibold text-blue-700">
              {marks.length} test{marks.length === 1 ? "" : "s"}
            </span>
            <span className="text-blue-700 font-semibold">Open</span>
          </div>
        </button>

        <TestBatchStudentTests rollNo={rollNo} />

        {marksOpen && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl max-h-[90vh] overflow-y-auto">
              <div className="sticky top-0 bg-white border-b px-5 md:px-7 py-4 flex items-center justify-between z-10">
                <div>
                  <h2 className="text-xl md:text-2xl font-bold text-blue-800">Marks</h2>
                  <p className="text-sm text-gray-500 mt-1">Your Test Batch marks only.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setMarksOpen(false)}
                  className="px-4 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium"
                >
                  Close
                </button>
              </div>

              <div className="p-5 md:p-7">
                {marks.length === 0 ? (
                  <p className="text-gray-500">No marks available yet.</p>
                ) : (
                  <div className="space-y-6">
                    {marksBySubject.map(({ subject, rows }) => (
                      <div key={subject}>
                        <h3 className="text-lg font-bold text-blue-800 mb-3">
                          {subject} Marks
                        </h3>

                        {rows.length === 0 ? (
                          <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm text-gray-500">
                            No {subject.toLowerCase()} marks available yet.
                          </div>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full min-w-[650px] border-collapse">
                              <thead>
                                <tr className="bg-blue-700 text-white">
                                  <th className="p-3 text-left">Test</th>
                                  <th className="p-3 text-left">Marks</th>
                                  <th className="p-3 text-left">Total</th>
                                  <th className="p-3 text-left">%</th>
                                  <th className="p-3 text-left">Result</th>
                                </tr>
                              </thead>
                              <tbody>
                                {rows.map((m, i) => (
                                  <tr
                                    key={m.id}
                                    className={
                                      i % 2 === 0
                                        ? "bg-gray-50 border-b"
                                        : "bg-white border-b"
                                    }
                                  >
                                    <td className="p-3 font-semibold">{m.test_code}</td>
                                    <td className="p-3">{m.marks_obtained}</td>
                                    <td className="p-3">{m.total_marks}</td>
                                    <td className="p-3">{percent(m.percentage)}%</td>
                                    <td className="p-3">{m.result_status}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <ErrorText error={error} />
    </div>
  );
}

function Detail({ label, value }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
      <p className="text-sm text-gray-500">{label}</p>
      <p className="text-base font-semibold text-gray-800 mt-1 break-words">
        {value || "-"}
      </p>
    </div>
  );
}

export default function TestBatchManager({ section = "dashboard", rollNo = "" }) {
  const adminId = useAdminId();
  if (section === "student-dashboard") return <StudentDashboardSection rollNo={rollNo}/>;

  const isAuthorizedFaculty = /^IG\d{3,}$/.test(adminId);

  if (!isAuthorizedFaculty) {
    return <Card>
      <h2 className="text-xl font-bold text-red-700">Unauthorized</h2>
      <p className="text-gray-600 mt-2">
        Please sign in with a valid faculty account to access Test Batch.
      </p>
    </Card>;
  }

  return <>
    {section === "students" && <StudentsSection adminId={adminId}/>}
    {section === "marks" && <MarksSection adminId={adminId}/>}
    {section === "attendance" && <AttendanceSection adminId={adminId}/>}
    {section === "dashboard" && <><DashboardSection adminId={adminId}/><StudentsSection adminId={adminId}/></>}
  </>;
}
