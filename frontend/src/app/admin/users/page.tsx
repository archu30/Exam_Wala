"use client";

import { useEffect, useState } from "react";
import { Clock, Users } from "lucide-react";
import AppShell from "@/components/AppShell";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

export default function AdminUsersPage() {
  const { isAdmin } = useAuth();
  const [users, setUsers] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isAdmin) return;
    Promise.all([
      apiFetch<any[]>("/api/admin/users"),
      apiFetch<any[]>("/api/admin/login-logs?limit=100"),
    ])
      .then(([u, l]) => {
        setUsers(u || []);
        setLogs(l || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <AppShell>
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          Admin permission required.
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Users className="h-6 w-6 text-indigo-600" />
            Students &amp; Sign-in History
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            See everyone who signed up on Mahnar Exam Wala, when they signed in, and how many tests they took.
          </p>
        </div>

        {/* Registered Users */}
        <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
          <div className="border-b border-slate-100 px-4 py-3.5 sm:px-5 sm:py-4">
            <h2 className="text-base font-bold text-slate-900">Registered Users ({users.length})</h2>
          </div>
          <div className="divide-y divide-slate-100 md:hidden">
            {loading ? (
              <p className="px-4 py-6 text-center text-sm text-slate-400">Loading...</p>
            ) : (
              users.map((u) => (
                <div key={`mu-${u.id}`} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-900">{u.full_name}</p>
                      <p className="truncate text-xs text-slate-500">@{u.username}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        u.role === "admin" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      {u.role}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs text-slate-600">
                    <span>Sign-ins: <strong>{u.login_count}</strong></span>
                    <span>Tests: <strong>{u.tests_attempted}</strong></span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Last sign-in: {u.last_login ? new Date(u.last_login).toLocaleString() : "Never"}
                  </p>
                </div>
              ))
            )}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">User</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Logins</th>
                  <th className="px-5 py-3">Tests Given</th>
                  <th className="px-5 py-3">Last Login</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-6 text-center text-slate-400">Loading...</td>
                  </tr>
                ) : (
                  users.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3">
                        <p className="font-semibold text-slate-900">{u.full_name}</p>
                        <p className="text-xs text-slate-500">
                          @{u.username} {u.email ? `• ${u.email}` : ""}
                        </p>
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                            u.role === "admin" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-700"
                          }`}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td className="px-5 py-3 font-medium">{u.login_count}</td>
                      <td className="px-5 py-3 font-medium">{u.tests_attempted}</td>
                      <td className="px-5 py-3 text-xs text-slate-500">
                        {u.last_login ? new Date(u.last_login).toLocaleString() : "Never"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Login History */}
        <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
          <div className="border-b border-slate-100 px-4 py-3.5 sm:px-5 sm:py-4 flex items-center gap-2">
            <Clock className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">Recent Sign-ins ({logs.length})</h2>
          </div>
          <div className="divide-y divide-slate-100 md:hidden">
            {logs.map((l) => (
              <div key={`ml-${l.id}`} className="p-3.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">{l.full_name} <span className="text-slate-500">(@{l.username})</span></p>
                  <p className="text-[11px] text-slate-500">{new Date(l.logged_in_at).toLocaleString()}</p>
                </div>
                <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                  {l.role}
                </span>
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">User</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Time</th>
                  <th className="px-5 py-3">IP Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="px-5 py-2.5">
                      <span className="font-semibold text-slate-900">{l.full_name}</span>{" "}
                      <span className="text-xs text-slate-500">(@{l.username})</span>
                    </td>
                    <td className="px-5 py-2.5 text-xs uppercase font-semibold text-slate-600">{l.role}</td>
                    <td className="px-5 py-2.5 text-xs text-slate-600">
                      {new Date(l.logged_in_at).toLocaleString()}
                    </td>
                    <td className="px-5 py-2.5 text-xs text-slate-500">{l.ip_address || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
