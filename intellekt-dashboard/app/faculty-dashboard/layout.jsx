"use client";
// Keep the faculty sidebar aligned with the reverted Test Batch navigation.

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams, usePathname } from "next/navigation";

function FacultyLayoutContent({ children }) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const facultyId = searchParams.get("id") || "";
  const selectedBatch = searchParams.get("batch") === "test" || pathname.startsWith("/faculty-dashboard/test-batch") ? "test" : "regular";

  const [menuOpen, setMenuOpen] = useState(false);

  const isPrivilegedFaculty = facultyId === "IG001" || facultyId === "IG002";

  const isActive = (path) => pathname === path;

  const linkClass = (active) =>
    `block rounded-lg px-3 py-2 text-base font-medium transition ${
      active ? "bg-blue-100 text-blue-700" : "text-gray-800 hover:bg-gray-100"
    }`;

  return (
    <div className="min-h-screen bg-gray-100 relative">
      <div className="bg-blue-700 text-white flex justify-between items-center px-4 md:px-8 py-4 shadow">
        <div className="flex items-center gap-4">
          <button
            onClick={() => setMenuOpen(true)}
            className="text-2xl leading-none"
          >
            ☰
          </button>

          <h1 className="text-lg md:text-xl font-bold tracking-wide">
            INTELLEKT
          </h1>
        </div>
      </div>

      <div className="p-4 md:p-10">{children}</div>

      {menuOpen && (
        <div
          className="fixed inset-0 bg-black/20 backdrop-blur-sm z-40"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <div
        className={`fixed top-0 left-0 h-dvh max-h-dvh w-72 bg-white shadow-xl z-50 flex flex-col overflow-hidden transform transition-transform duration-300 ${
          menuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div
          className="p-4 text-2xl cursor-pointer w-fit shrink-0"
          onClick={() => setMenuOpen(false)}
        >
          ✕
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col gap-2 px-6 pb-4">
          <Link
            href={`/faculty-dashboard/profile?id=${encodeURIComponent(facultyId)}&batch=${selectedBatch}`}
            onClick={() => setMenuOpen(false)}
            className={linkClass(isActive("/faculty-dashboard/profile"))}
          >
            Profile
          </Link>

          <Link
            href={`/faculty-dashboard/task-management?id=${encodeURIComponent(facultyId)}&batch=${selectedBatch}`}
            onClick={() => setMenuOpen(false)}
            className={linkClass(false)}
          >
            Task Management
          </Link>

          <Link
            href={`/faculty-dashboard/syllabus?id=${encodeURIComponent(facultyId)}&batch=${selectedBatch}`}
            onClick={() => setMenuOpen(false)}
            className={linkClass(isActive("/faculty-dashboard/syllabus"))}
          >
            Syllabus
          </Link>

          <Link
            href={`/reset-password?id=${encodeURIComponent(facultyId)}&role=${isPrivilegedFaculty ? "admin" : "faculty"}`}
            onClick={() => setMenuOpen(false)}
            className={linkClass(isActive("/reset-password"))}
          >
            Reset Password
          </Link>
        </nav>

        <div className="shrink-0 w-full px-6 py-4 border-t border-gray-200 bg-white">
          <Link
            href="/"
            onClick={(event) => {
              if (!window.confirm("Are you sure you want to sign out?")) {
                event.preventDefault();
              }
            }}
            className="block w-full text-center bg-red-500 hover:bg-red-600 text-white py-3 rounded-lg font-semibold transition"
          >
            Sign Out
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function FacultyLayout({ children }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-gray-100" />}>
      <FacultyLayoutContent>{children}</FacultyLayoutContent>
    </Suspense>
  );
}