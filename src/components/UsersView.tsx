import React, { useEffect, useState, useCallback } from 'react';
import {
  Search,
  UserPlus,
  Download,
  Edit3,
  Trash2,
  X,
  Check,
  ShieldAlert,
} from 'lucide-react';
import type { UserRole, UserStatus, WorkspaceUser } from '../types';
import { soundEngine } from '../utils/sound';

const ROLES: UserRole[] = ['Admin', 'Architect', 'Engineer', 'Analyst', 'Viewer'];

function safeCsvCell(val: string | number): string {
  let s = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return `"${s.replace(/"/g, '""')}"`;
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

function formatRelative(iso: string): string {
  const diffMin = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const h = Math.round(diffMin / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return `${d}d ago`;
}

const UserAvatar: React.FC<{ user: WorkspaceUser }> = ({ user }) => {
  const [imgError, setImgError] = useState(false);
  if (user.avatarUrl && !imgError) {
    return (
      <img
        src={user.avatarUrl}
        alt={user.name}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className="h-9 w-9 rounded-full object-cover border border-slate-700/80 shrink-0"
      />
    );
  }
  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-700/80 bg-slate-800/90 text-xs font-semibold text-cyan-200">
      {initialsOf(user.name)}
    </div>
  );
};

interface FormState {
  name: string;
  email: string;
  role: UserRole;
  department: string;
  status: UserStatus;
}

const EMPTY_FORM: FormState = {
  name: '',
  email: '',
  role: 'Engineer',
  department: 'Systems Engineering',
  status: 'Active',
};

export const UsersView: React.FC = () => {
  const [users, setUsers] = useState<WorkspaceUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | UserStatus>('all');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<WorkspaceUser | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (roleFilter !== 'all') params.set('role', roleFilter);

      const res = await fetch(`/api/users?${params.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { users: WorkspaceUser[] };
      setUsers(json.users);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, [query, statusFilter, roleFilter]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void fetchUsers();
    }, 150);
    return () => window.clearTimeout(id);
  }, [fetchUsers]);

  const openCreateModal = () => {
    soundEngine.playClick();
    setEditingUser(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (u: WorkspaceUser) => {
    soundEngine.playClick();
    setEditingUser(u);
    setForm({
      name: u.name,
      email: u.email,
      role: u.role,
      department: u.department,
      status: u.status,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const url = editingUser ? `/api/users/${editingUser.id}` : '/api/users';
      const method = editingUser ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Request failed.');
      soundEngine.playSuccess();
      setModalOpen(false);
      void fetchUsers();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save user.');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleStatus = async (u: WorkspaceUser) => {
    const nextStatus: UserStatus = u.status === 'Active' ? 'Suspended' : 'Active';
    try {
      const res = await fetch(`/api/users/${u.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) throw new Error('Update failed.');
      soundEngine.playClick();
      void fetchUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const confirmDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/users/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed.');
      soundEngine.playClick();
      setPendingDeleteId(null);
      void fetchUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete user.');
    }
  };

  const handleExportCsv = () => {
    soundEngine.playClick();
    const header = ['ID', 'Name', 'Email', 'Role', 'Department', 'Status', 'Compiles', 'Last Active'];
    const rows = users.map((u) =>
      [
        safeCsvCell(u.id),
        safeCsvCell(u.name),
        safeCsvCell(u.email),
        safeCsvCell(u.role),
        safeCsvCell(u.department),
        safeCsvCell(u.status),
        safeCsvCell(u.compilesCount),
        safeCsvCell(u.lastActiveAt),
      ].join(','),
    );
    const blob = new Blob([[header.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kinetix-users.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeCount = users.filter((u) => u.status === 'Active').length;
  const suspendedCount = users.length - activeCount;

  return (
    <div className="mx-auto max-w-[1340px] px-6 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <p className="text-xs text-slate-400">
            Team Access &amp; Governance · {users.length} shown · {activeCount} active · {suspendedCount} suspended
          </p>
          <h1 className="font-display mt-1 text-3xl font-bold text-white">User Management</h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-[#0b101b] px-4 py-2 text-xs font-medium text-slate-200 hover:border-cyan-400/50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="neon-btn-primary flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Add User</span>
          </button>
        </div>
      </div>

      {/* Filters & Search toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, email, or department..."
            className="w-full rounded-lg border border-slate-800 bg-[#0b101b] pl-9 pr-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-[#0b101b] p-1 border border-slate-800">
            {(['all', 'Active', 'Suspended'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === s ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400 hover:text-white'
                }`}
              >
                {s === 'all' ? 'All Status' : s}
              </button>
            ))}
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
            className="rounded-lg border border-slate-800 bg-[#0b101b] px-3 py-2 text-xs font-medium text-slate-200 focus:outline-none focus:border-cyan-400/60"
            aria-label="Filter by role"
          >
            <option value="all">All Roles</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-500/35 bg-rose-950/25 px-4 py-3 text-sm text-rose-200">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* User Directory Table */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0b101b] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800/80 text-xs font-medium text-slate-400">
                <th className="py-3.5 px-6">Member</th>
                <th className="py-3.5 px-4">Role</th>
                <th className="py-3.5 px-4">Department</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Compiles</th>
                <th className="py-3.5 px-4 text-right">Last Active</th>
                <th className="py-3.5 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-sm">
              {loading && users.length === 0 ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={7} className="py-4 px-6">
                      <div className="h-8 rounded bg-slate-800/40 animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 px-6 text-center">
                    <p className="text-sm text-slate-400">No users match your current filters.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        setStatusFilter('all');
                        setRoleFilter('all');
                      }}
                      className="mt-3 text-xs font-medium text-cyan-300 hover:text-cyan-200 cursor-pointer"
                    >
                      Reset filters
                    </button>
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-800/35 transition-colors">
                    <td className="py-3 px-6">
                      <div className="flex items-center gap-3 min-w-[210px]">
                        <UserAvatar user={u} />
                        <div className="min-w-0">
                          <p className="font-medium text-white truncate">{u.name}</p>
                          <p className="text-xs text-slate-500 truncate">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-300 whitespace-nowrap">{u.role}</td>
                    <td className="py-3 px-4 text-xs text-slate-400 whitespace-nowrap">{u.department}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void toggleStatus(u)}
                        title="Click to toggle status"
                        className={`text-xs font-medium cursor-pointer hover:underline ${
                          u.status === 'Active' ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {u.status}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-300 whitespace-nowrap">
                      {u.compilesCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {formatRelative(u.lastActiveAt)}
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap">
                      {pendingDeleteId === u.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void confirmDelete(u.id)}
                            className="rounded px-2 py-1 text-xs font-medium bg-rose-500/20 text-rose-300 hover:bg-rose-500/35 cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteId(null)}
                            className="rounded px-2 py-1 text-xs text-slate-400 hover:text-white cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-cyan-300 transition-colors cursor-pointer"
                            aria-label={`Edit ${u.name}`}
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteId(u.id)}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-rose-400 transition-colors cursor-pointer"
                            aria-label={`Delete ${u.name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit User Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-700/80 bg-[#0b101b] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-display text-lg font-semibold text-white">
                {editingUser ? 'Edit User' : 'Add Workspace User'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-md p-1 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Full Name</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-[#05070e] px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-400"
                  placeholder="Elena Rostova"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Email</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-[#05070e] px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-400"
                  placeholder="elena@kinetix.dev"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Role</label>
                  <select
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
                    className="w-full rounded-lg border border-slate-700 bg-[#05070e] px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-400"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as UserStatus })}
                    className="w-full rounded-lg border border-slate-700 bg-[#05070e] px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-400"
                  >
                    <option value="Active">Active</option>
                    <option value="Suspended">Suspended</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Department</label>
                <input
                  type="text"
                  required
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-[#05070e] px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-400"
                  placeholder="Systems Engineering"
                />
              </div>

              {formError && <p className="text-xs text-rose-400">{formError}</p>}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-md px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="neon-btn-primary flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{submitting ? 'Saving...' : editingUser ? 'Save Changes' : 'Create User'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
