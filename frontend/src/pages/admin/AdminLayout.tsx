// ============================================================
// FILE: frontend/src/pages/admin/AdminLayout.tsx
// PURPOSE: The staff dashboard's own frame: a slim header with the
// signed-in staff member and Sign Out, and no shop navigation or bag.
//
// Sends anyone without a staff session to /admin/login. That is a
// convenience for the screen; the API refuses every dashboard
// request without one (401) regardless.
// ============================================================

import { Suspense, useEffect, useState } from "react";
import { Link, Navigate, Outlet, useNavigate } from "react-router";

import { getStaffMember, staffSignOut, type StaffMember } from "../../api/admin";
import "./admin.css";

export default function AdminLayout() {
  const navigate = useNavigate();
  // undefined = still checking, null = not signed in as staff.
  const [staff, setStaff] = useState<StaffMember | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const member = await getStaffMember();
        if (!cancelled) setStaff(member);
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Unable to check your staff session.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSignOut() {
    try {
      await staffSignOut();
    } finally {
      navigate("/admin/login", { replace: true });
    }
  }

  if (error) {
    return (
      <main className="lc-admin">
        <p role="alert" className="lc-admin-error">{error}</p>
      </main>
    );
  }
  if (staff === undefined) {
    return (
      <main className="lc-admin">
        <p role="status">Checking your staff session...</p>
      </main>
    );
  }
  if (staff === null) {
    return <Navigate to="/admin/login" replace />;
  }

  return (
    <>
      <header className="lc-admin-header">
        <Link to="/admin/orders" className="lc-admin-brand">
          LOUIS CLUVON <span>Staff</span>
        </Link>
        <nav aria-label="Staff">
          <Link to="/admin/orders">Orders</Link>
          <span className="lc-admin-header-user">{staff.displayName ?? staff.email}</span>
          <button type="button" onClick={() => void handleSignOut()}>
            Sign Out
          </button>
        </nav>
      </header>
      <Suspense fallback={null}>
        <Outlet />
      </Suspense>
    </>
  );
}
