import React, { useMemo, useState } from 'react';
import { Edit2, Plus, Search, Shield, Trash2, UserCheck, UserX } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { createUserAccountViaSecondaryAuth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  ADMIN_MODULE_CATALOG,
  ADMIN_TIER_ROLE_IDS,
  canActorAssignRole,
  canActorModifyTarget,
  DEFAULT_ROLE_DEFINITIONS,
  getUserRolesList,
  isProtectedSuperAdminEmail,
  resolveEffectivePermissions,
  SYSTEM_ROLE_LABELS,
} from '../../lib/rbac';
import { RoleDefinition, UserProfile } from '../../types/marketplace';
import { formatTimestamp } from '../../utils/format';
import { maskEmail, maskPhone } from '../../utils/privacy';

export type AdminAuditFn = (
  action: string,
  targetCollection: string,
  targetId: string,
  details: string,
  previousValue?: string,
  newValue?: string
) => Promise<void>;

interface UsersManagementTabProps {
  users: UserProfile[];
  roles: RoleDefinition[];
  actorUid: string;
  actorIsSuperAdmin: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canManage: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function UsersManagementTab({
  users,
  roles,
  actorUid,
  actorIsSuperAdmin,
  canCreate,
  canEdit,
  canDelete,
  canManage,
  logAudit,
  showToast,
}: UsersManagementTabProps) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');

  // Create modal state
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRoles, setNewRoles] = useState<string[]>(['customer']);
  const [creating, setCreating] = useState(false);

  // Edit user state
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRoles, setEditRoles] = useState<string[]>([]);
  const [editStatus, setEditStatus] = useState<'active' | 'suspended'>('active');
  const [editEmailVerified, setEditEmailVerified] = useState<boolean>(true);
  const [editCustomPerms, setEditCustomPerms] = useState<string[]>([]);
  const [editRevokedPerms, setEditRevokedPerms] = useState<string[]>([]);
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);

  const allRoleDefs = useMemo(() => {
    const map = new Map<string, RoleDefinition>();
    for (const d of DEFAULT_ROLE_DEFINITIONS) map.set(d.id, d);
    for (const r of roles) map.set(r.id, r);
    return Array.from(map.values());
  }, [roles]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const userRoles = getUserRolesList(u);
      const uStatus = u.status || 'active';
      if (roleFilter !== 'all' && !userRoles.includes(roleFilter)) return false;
      if (statusFilter !== 'all' && uStatus !== statusFilter) return false;
      if (q) {
        const hay = `${u.displayName} ${u.email} ${u.phone || ''} ${u.uid}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, search, roleFilter, statusFilter]);

  const syncAdminDocForRoles = async (
    uid: string,
    email: string,
    assignedRoles: string[],
    status: 'active' | 'suspended',
    customPermissions: string[] = [],
    revokedPermissions: string[] = []
  ) => {
    const adminTierRoleIds = new Set(
      allRoleDefs.filter((r) => r.isAdminTier || ADMIN_TIER_ROLE_IDS.includes(r.id)).map((r) => r.id)
    );
    const hasAdminTier = assignedRoles.some((r) => adminTierRoleIds.has(r)) || isProtectedSuperAdminEmail(email);
    const adminRef = doc(db, 'admins', uid);

    if (!hasAdminTier) {
      await deleteDoc(adminRef).catch(() => {});
      return;
    }

    const tempProfile: UserProfile = {
      uid,
      email,
      displayName: '',
      role: assignedRoles[0] || 'customer',
      roles: assignedRoles,
      status,
      customPermissions,
      revokedPermissions,
    };
    const isSuper = assignedRoles.includes('super_admin') || isProtectedSuperAdminEmail(email);
    const effectivePerms = resolveEffectivePermissions(tempProfile, null, allRoleDefs);

    await setDoc(
      adminRef,
      {
        uid,
        email,
        isSuperAdmin: isSuper,
        role: isSuper ? 'super_admin' : assignedRoles.find((r) => adminTierRoleIds.has(r)) || 'admin',
        roles: assignedRoles,
        permissions: isSuper ? ['*:*'] : effectivePerms,
        status,
        grantedBy: actorUid,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreate) {
      showToast('You do not have permission to create users', 'error');
      return;
    }
    const cleanRoles = newRoles.length > 0 ? newRoles : ['customer'];
    for (const r of cleanRoles) {
      if (!canActorAssignRole(actorIsSuperAdmin, r)) {
        showToast(`Only a Super Admin can assign the ${r} role`, 'error');
        return;
      }
    }
    setCreating(true);
    try {
      const created = await createUserAccountViaSecondaryAuth(newEmail, newPassword, newName);
      const primaryRole = cleanRoles[0] || 'customer';
      await setDoc(doc(db, 'users', created.uid), {
        uid: created.uid,
        email: created.email,
        displayName: newName.trim(),
        phone: newPhone.trim(),
        role: primaryRole,
        roles: cleanRoles,
        status: 'active',
        emailVerified: false,
        preferredPayment: 'mpesa_stk',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await syncAdminDocForRoles(created.uid, created.email, cleanRoles, 'active');
      await logAudit(
        'user_created',
        'users',
        created.uid,
        `Created user ${created.email} with roles [${cleanRoles.join(', ')}]`,
        '',
        JSON.stringify({ email: created.email, roles: cleanRoles })
      );
      showToast(`User account created for ${created.email}`);
      setNewName('');
      setNewEmail('');
      setNewPhone('');
      setNewPassword('');
      setNewRoles(['customer']);
      setShowCreate(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create user account', 'error');
    } finally {
      setCreating(false);
    }
  };

  const openEdit = (u: UserProfile) => {
    setEditingUser(u);
    setEditName(u.displayName);
    setEditPhone(u.phone || '');
    setEditRoles(getUserRolesList(u));
    setEditStatus(u.status || 'active');
    setEditEmailVerified(Boolean(u.emailVerified));
    setEditCustomPerms(u.customPermissions || []);
    setEditRevokedPerms(u.revokedPermissions || []);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    const finalRoles = editRoles.length > 0 ? editRoles : ['customer'];
    const guard = canActorModifyTarget({
      actorUid,
      actorIsSuperAdmin,
      targetUser: editingUser,
      nextRoles: finalRoles,
      nextStatus: editStatus,
      allUsers: users,
    });
    if (!guard.allowed) {
      showToast(guard.reason || 'Action not permitted', 'error');
      return;
    }
    const prevRoles = getUserRolesList(editingUser);
    for (const r of finalRoles) {
      if (!prevRoles.includes(r) && !canActorAssignRole(actorIsSuperAdmin, r)) {
        showToast(`Only a Super Admin can assign ${r}`, 'error');
        return;
      }
    }

    try {
      const primaryRole = finalRoles.includes('super_admin')
        ? 'super_admin'
        : finalRoles.includes('admin')
        ? 'admin'
        : finalRoles[0];

      await updateDoc(doc(db, 'users', editingUser.uid), {
        displayName: editName.trim(),
        phone: editPhone.trim(),
        role: primaryRole,
        roles: finalRoles,
        status: editStatus,
        emailVerified: editEmailVerified,
        customPermissions: editCustomPerms,
        revokedPermissions: editRevokedPerms,
        updatedAt: serverTimestamp(),
      });
      await syncAdminDocForRoles(
        editingUser.uid,
        editingUser.email,
        finalRoles,
        editStatus,
        editCustomPerms,
        editRevokedPerms
      );
      await logAudit(
        'user_updated',
        'users',
        editingUser.uid,
        `Updated profile & roles for ${editingUser.email}`,
        JSON.stringify({ displayName: editingUser.displayName, roles: prevRoles }),
        JSON.stringify({ displayName: editName.trim(), roles: finalRoles })
      );
      showToast(`Updated ${editName.trim()}`);
      setEditingUser(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${editingUser.uid}`);
    }
  };

  const handleToggleSuspend = async (u: UserProfile) => {
    const nextStatus = (u.status || 'active') === 'suspended' ? 'active' : 'suspended';
    const guard = canActorModifyTarget({
      actorUid,
      actorIsSuperAdmin,
      targetUser: u,
      nextStatus,
      allUsers: users,
    });
    if (!guard.allowed) {
      showToast(guard.reason || 'Action blocked', 'error');
      return;
    }
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', u.uid), { status: nextStatus, updatedAt: serverTimestamp() });
      await batch.commit();
      await syncAdminDocForRoles(
        u.uid,
        u.email,
        getUserRolesList(u),
        nextStatus,
        u.customPermissions || [],
        u.revokedPermissions || []
      );
      await logAudit(
        nextStatus === 'suspended' ? 'user_suspended' : 'user_reactivated',
        'users',
        u.uid,
        `${u.email} status changed to ${nextStatus}`,
        u.status || 'active',
        nextStatus
      );
      showToast(`${u.email} is now ${nextStatus}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${u.uid}`);
    }
  };

  const handleDeleteUser = async (u: UserProfile) => {
    const guard = canActorModifyTarget({
      actorUid,
      actorIsSuperAdmin,
      targetUser: u,
      nextStatus: 'suspended',
      allUsers: users,
    });
    if (!guard.allowed) {
      showToast(guard.reason || 'Cannot delete protected account', 'error');
      return;
    }
    if (u.uid === actorUid) {
      showToast('You cannot delete your own active session account.', 'error');
      return;
    }
    try {
      await deleteDoc(doc(db, 'users', u.uid));
      await deleteDoc(doc(db, 'admins', u.uid)).catch(() => {});
      await logAudit(
        'user_deleted',
        'users',
        u.uid,
        `Deleted user record ${u.email}`,
        JSON.stringify({ email: u.email, roles: getUserRolesList(u) }),
        'deleted'
      );
      setConfirmDeleteUid(null);
      showToast(`Deleted user ${u.email}`, 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${u.uid}`);
    }
  };

  const togglePerm = (perm: string, list: string[], setter: (v: string[]) => void) => {
    setter(list.includes(perm) ? list.filter((p) => p !== perm) : [...list, perm]);
  };

  const inputClass =
    'h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12.5px] focus:outline-none focus:border-[#1DB954]';
  const nestedInputClass =
    'h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12.5px] focus:outline-none focus:border-[#1DB954]';

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">User Management &amp; Multi-Role Assignment ({users.length})</h2>
            <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
              Manage customers, sellers, couriers, support staff, and administrators.
            </p>
          </div>
          {canCreate && (
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="px-3.5 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[12.5px] font-bold rounded-[6px] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{showCreate ? 'Close Form' : 'Create User'}</span>
            </button>
          )}
        </div>

        {/* Search & Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <div className="sm:col-span-2 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-[#B3B3B3] absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, phone, or UID..."
              className={`w-full pl-8 ${inputClass}`}
            />
          </div>
          <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className={inputClass}>
            <option value="all">All Roles</option>
            {allRoleDefs.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'suspended')} className={inputClass}>
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="suspended">Suspended Only</option>
          </select>
        </div>

        {/* Create User Panel */}
        {showCreate && canCreate && (
          <form onSubmit={handleCreateUser} className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 text-[13px]">
            <h3 className="font-bold text-slate-900 dark:text-white">Create New User Account</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input type="text" required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Full Name" className={nestedInputClass} />
              <input type="email" required value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="Email Address" className={nestedInputClass} />
              <input type="tel" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} placeholder="Phone Number (optional)" className={nestedInputClass} />
              <input type="password" required minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Temporary Password (min 6 chars)" className={nestedInputClass} />
            </div>
            <div>
              <p className="text-[12px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1.5">Assign Roles:</p>
              <div className="flex flex-wrap gap-2">
                {allRoleDefs.map((r) => {
                  const allowed = canActorAssignRole(actorIsSuperAdmin, r.id);
                  const checked = newRoles.includes(r.id);
                  return (
                    <label
                      key={r.id}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] border text-[12px] ${
                        !allowed
                          ? 'opacity-40 border-slate-200 dark:border-white/5 bg-white dark:bg-[#181818] cursor-not-allowed'
                          : checked
                          ? 'border-[#1DB954] bg-emerald-50 dark:bg-[#1DB954]/15 text-[#15803D] dark:text-[#1DB954]'
                          : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-700 dark:text-[#B3B3B3] cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={!allowed}
                        checked={checked}
                        onChange={() =>
                          setNewRoles((prev) =>
                            prev.includes(r.id) ? prev.filter((x) => x !== r.id) : [...prev, r.id]
                          )
                        }
                        className="accent-[#1DB954]"
                      />
                      <span>{r.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <button type="submit" disabled={creating} className="px-4 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px]">
              {creating ? 'Creating Account...' : 'Create Account'}
            </button>
          </form>
        )}

        {/* Edit User Modal / Inline Card */}
        {editingUser && (
          <form onSubmit={handleSaveEdit} className="bg-slate-50 dark:bg-[#242424] border border-[#1DB954]/40 rounded-[8px] p-4 space-y-3 text-[13px]">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 dark:text-white">Edit User: {editingUser.displayName || 'User'} ({maskEmail(editingUser.email)})</h3>
              <button type="button" onClick={() => setEditingUser(null)} className="text-[12px] text-slate-600 dark:text-[#B3B3B3] hover:text-slate-900 dark:hover:text-white">
                Close
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Display Name</label>
                <input type="text" required value={editName} onChange={(e) => setEditName(e.target.value)} className={`w-full ${nestedInputClass}`} />
              </div>
              <div>
                <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Phone</label>
                <input type="tel" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} className={`w-full ${nestedInputClass}`} />
              </div>
              {canManage && !isProtectedSuperAdminEmail(editingUser.email) && (
                <div>
                  <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Account Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as 'active' | 'suspended')}
                    className={`w-full ${nestedInputClass}`}
                  >
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
              )}
              <div className="flex items-end pb-1">
                <label className="inline-flex items-center gap-2 text-[12px] text-slate-700 dark:text-[#B3B3B3] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editEmailVerified}
                    onChange={(e) => setEditEmailVerified(e.target.checked)}
                    className="accent-[#1DB954]"
                  />
                  <span>Email Verified</span>
                </label>
              </div>
            </div>

            {canManage && (
              <>
                <div>
                  <p className="text-[12px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1.5">Assigned Roles:</p>
                  <div className="flex flex-wrap gap-2">
                    {allRoleDefs.map((r) => {
                      const prevHad = getUserRolesList(editingUser).includes(r.id);
                      const allowed = prevHad || canActorAssignRole(actorIsSuperAdmin, r.id);
                      const checked = editRoles.includes(r.id);
                      return (
                        <label
                          key={r.id}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] border text-[12px] ${
                            !allowed
                              ? 'opacity-40 border-slate-200 dark:border-white/5 bg-white dark:bg-[#181818] cursor-not-allowed'
                              : checked
                              ? 'border-[#1DB954] bg-emerald-50 dark:bg-[#1DB954]/15 text-[#15803D] dark:text-[#1DB954]'
                              : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-700 dark:text-[#B3B3B3] cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={!allowed}
                            checked={checked}
                            onChange={() =>
                              setEditRoles((prev) =>
                                prev.includes(r.id) ? prev.filter((x) => x !== r.id) : [...prev, r.id]
                              )
                            }
                            className="accent-[#1DB954]"
                          />
                          <span>{r.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[12px] font-semibold text-slate-600 dark:text-[#B3B3B3]">Custom Permission Grants / Revocations:</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 max-h-44 overflow-y-auto p-2 bg-white dark:bg-[#181818] rounded-[6px] border border-slate-200 dark:border-white/10">
                    {ADMIN_MODULE_CATALOG.map((mod) => (
                      <div key={mod.key} className="space-y-1 text-[11px]">
                        <p className="font-semibold text-slate-900 dark:text-white">{mod.label}</p>
                        <div className="flex flex-wrap gap-1">
                          {mod.actions.map((act) => {
                            const perm = `${mod.key}:${act}`;
                            const granted = editCustomPerms.includes(perm);
                            return (
                              <button
                                key={perm}
                                type="button"
                                onClick={() => togglePerm(perm, editCustomPerms, setEditCustomPerms)}
                                className={`px-1.5 py-0.5 rounded border ${
                                  granted
                                    ? 'bg-[#1DB954] text-black border-[#1DB954] font-bold'
                                    : 'bg-slate-50 dark:bg-[#242424] text-slate-600 dark:text-[#B3B3B3] border-slate-200 dark:border-white/10'
                                }`}
                              >
                                +{act}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            <div className="flex gap-2">
              <button type="submit" className="px-4 py-1.5 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px]">
                Save Changes
              </button>
              <button type="button" onClick={() => setEditingUser(null)} className="px-4 py-1.5 border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-600 dark:text-[#B3B3B3] rounded-[6px]">
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* User Table / List */}
        <div className="divide-y divide-slate-200 dark:divide-white/10 text-[13px]">
          {filteredUsers.length === 0 ? (
            <p className="py-6 text-center text-slate-600 dark:text-[#B3B3B3]">No user accounts match your filter.</p>
          ) : (
            filteredUsers.map((u) => {
              const userRoles = getUserRolesList(u);
              const isSuspendedUser = u.status === 'suspended';
              const isBootstrapped = isProtectedSuperAdminEmail(u.email);
              return (
                <div key={u.uid} className="py-3 flex flex-wrap justify-between items-center gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-slate-900 dark:text-white">{u.displayName || 'Unnamed User'}</span>
                      <span className="text-[10.5px] font-mono text-slate-500 dark:text-[#8E8E8E]">
                        USR-{u.uid.slice(0, 6).toUpperCase()}
                      </span>
                      {isBootstrapped && (
                        <span
                          title="Cannot suspend or delete Primary Super Admin"
                          className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-[#1DB954]/20 text-[#15803D] dark:text-[#1DB954] text-[10.5px] font-bold inline-flex items-center gap-1"
                        >
                          <Shield className="w-3 h-3" />
                          Primary Super Admin
                        </span>
                      )}
                      {isSuspendedUser && (
                        <span className="px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-500/20 text-red-700 dark:text-red-400 text-[10.5px] font-bold">
                          SUSPENDED
                        </span>
                      )}
                    </div>
                    <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                      {maskEmail(u.email)} · {u.phone ? maskPhone(u.phone) : 'No phone'} · Last active: {formatTimestamp(u.lastLoginAt || u.updatedAt)}
                    </p>
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {userRoles.map((r) => (
                        <span key={r} className="px-2 py-0.5 rounded bg-slate-100 dark:bg-[#242424] border border-slate-200 dark:border-white/10 text-[11px] text-slate-800 dark:text-white font-medium">
                          {SYSTEM_ROLE_LABELS[r] || r}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {(canEdit || canManage) && (
                      <button
                        type="button"
                        onClick={() => openEdit(u)}
                        className="px-2.5 py-1.5 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] hover:bg-slate-100 dark:hover:bg-[#2A2A2A] text-slate-900 dark:text-white rounded-[6px] text-[12px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                    )}
                    {isBootstrapped && (
                      <span
                        title="Cannot suspend Super Admin"
                        className="px-2 py-1 text-[11px] font-medium text-slate-400 dark:text-[#8E8E8E]"
                      >
                        Protected
                      </span>
                    )}
                    {canManage && !isBootstrapped && (
                      <button
                        type="button"
                        onClick={() => handleToggleSuspend(u)}
                        className={`px-2.5 py-1.5 border rounded-[6px] text-[12px] inline-flex items-center gap-1 cursor-pointer ${
                          isSuspendedUser
                            ? 'border-emerald-300 dark:border-[#1DB954]/40 text-[#15803D] dark:text-[#1DB954] hover:bg-emerald-50 dark:hover:bg-[#1DB954]/10'
                            : 'border-amber-300 dark:border-[#F59E0B]/40 text-amber-800 dark:text-[#FDE68A] hover:bg-amber-50 dark:hover:bg-[#F59E0B]/10'
                        }`}
                      >
                        {isSuspendedUser ? <UserCheck className="w-3.5 h-3.5" /> : <UserX className="w-3.5 h-3.5" />}
                        <span>{isSuspendedUser ? 'Reactivate' : 'Suspend'}</span>
                      </button>
                    )}
                    {canDelete && !isBootstrapped && u.uid !== actorUid && (
                      confirmDeleteUid === u.uid ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(u)}
                          className="px-2.5 py-1.5 bg-red-600 text-white rounded-[6px] text-[12px] font-bold"
                        >
                          Confirm Delete
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteUid(u.uid)}
                          className="p-1.5 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-[6px]"
                          aria-label="Delete user"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
