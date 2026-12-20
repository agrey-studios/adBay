import React, { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  History,
  Lock,
  Plus,
  Search,
  Shield,
  Trash2,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  ADMIN_MODULE_CATALOG,
  DEFAULT_ROLE_DEFINITIONS,
  getRoleCategory,
  getUserRolesList,
  ROLE_CATEGORY_LABELS,
  RoleCategory,
  SYSTEM_PROTECTED_ROLE_IDS,
  SYSTEM_ROLE_LABELS,
} from '../../lib/rbac';
import { AuditLog, RoleDefinition, UserProfile } from '../../types/marketplace';
import { formatTimestamp, slugify } from '../../utils/format';
import { maskEmail } from '../../utils/privacy';
import { useConfirmAction } from '../../context/ConfirmActionContext';
import type { AdminAuditFn } from './UsersManagementTab';

interface RolesPermissionsTabProps {
  roles: RoleDefinition[];
  users?: UserProfile[];
  actorUid: string;
  actorIsSuperAdmin: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type RolesSubView = 'matrix' | 'assignments' | 'history';

const CATEGORY_FILTER_OPTIONS: Array<{ id: RoleCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All Roles' },
  { id: 'platform_admin', label: ROLE_CATEGORY_LABELS.platform_admin },
  { id: 'seller', label: ROLE_CATEGORY_LABELS.seller },
  { id: 'logistics', label: ROLE_CATEGORY_LABELS.logistics },
  { id: 'customer', label: ROLE_CATEGORY_LABELS.customer },
  { id: 'custom', label: ROLE_CATEGORY_LABELS.custom },
];

const RBAC_AUDIT_KEYWORDS = [
  'role',
  'perm',
  'suspend',
  'reactivate',
  'admin',
  'seller_approv',
  'seller_reject',
  'logistics_approv',
  'staff',
  'user_created',
  'create_user',
];

function isRbacAuditEntry(entry: AuditLog): boolean {
  const haystack = `${entry.action || ''} ${entry.targetCollection || ''} ${entry.details || ''}`.toLowerCase();
  if (entry.targetCollection === 'roles' || entry.targetCollection === 'admins') return true;
  return RBAC_AUDIT_KEYWORDS.some((kw) => haystack.includes(kw));
}

export function RolesPermissionsTab({
  roles,
  users = [],
  actorUid,
  actorIsSuperAdmin,
  canCreate,
  canEdit,
  canDelete,
  logAudit,
  showToast,
}: RolesPermissionsTabProps) {
  const { confirmAction } = useConfirmAction();

  const mergedRoles = useMemo(() => {
    const map = new Map<string, RoleDefinition>();
    for (const def of DEFAULT_ROLE_DEFINITIONS) map.set(def.id, def);
    for (const r of roles) map.set(r.id, r);
    return Array.from(map.values());
  }, [roles]);

  const roleMemberCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const u of users) {
      for (const rId of getUserRolesList(u)) {
        counts.set(rId, (counts.get(rId) || 0) + 1);
      }
    }
    return counts;
  }, [users]);

  const [subView, setSubView] = useState<RolesSubView>('matrix');
  const [categoryFilter, setCategoryFilter] = useState<RoleCategory | 'all'>('all');
  const [roleSearch, setRoleSearch] = useState('');
  const [permSearch, setPermSearch] = useState('');
  const [selectedRoleId, setSelectedRoleId] = useState<string>('admin');
  const [creating, setCreating] = useState(false);
  const [roleName, setRoleName] = useState('');
  const [roleDesc, setRoleDesc] = useState('');
  const [roleIsAdminTier, setRoleIsAdminTier] = useState(true);
  const [rolePerms, setRolePerms] = useState<string[]>(['overview:view']);

  // Assignments filters
  const [assignSearch, setAssignSearch] = useState('');
  const [assignRoleFilter, setAssignRoleFilter] = useState<string>('all');
  const [assignStatusFilter, setAssignStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');

  // Permission audit history (fetched on demand when tab opens)
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditSearch, setAuditSearch] = useState('');

  useEffect(() => {
    if (subView !== 'history') return;
    let cancelled = false;
    setAuditLoading(true);
    setAuditError(null);

    const q = query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(60));
    getDocs(q)
      .then((snap) => {
        if (cancelled) return;
        const list: AuditLog[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AuditLog, 'id'>),
        }));
        setAuditLogs(list.filter(isRbacAuditEntry));
      })
      .catch((err) => {
        if (cancelled) return;
        const msg =
          err instanceof Error && err.message.toLowerCase().includes('permission')
            ? 'You need audit:view or roles:view permission to inspect permission history.'
            : 'Unable to load permission history right now.';
        setAuditError(msg);
      })
      .finally(() => {
        if (!cancelled) setAuditLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [subView]);

  const selectedRole = mergedRoles.find((r) => r.id === selectedRoleId) || mergedRoles[0];

  const filteredRoles = useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    return mergedRoles.filter((r) => {
      const cat = getRoleCategory(r);
      if (categoryFilter !== 'all' && cat !== categoryFilter) return false;
      if (!q) return true;
      return `${r.name} ${r.description} ${r.id} ${ROLE_CATEGORY_LABELS[cat]}`.toLowerCase().includes(q);
    });
  }, [mergedRoles, categoryFilter, roleSearch]);

  const filteredModules = useMemo(() => {
    const q = permSearch.trim().toLowerCase();
    if (!q) return ADMIN_MODULE_CATALOG;
    return ADMIN_MODULE_CATALOG.filter((m) =>
      `${m.label} ${m.description} ${m.key}`.toLowerCase().includes(q)
    );
  }, [permSearch]);

  const filteredAssignments = useMemo(() => {
    const q = assignSearch.trim().toLowerCase();
    return users.filter((u) => {
      const userRoles = getUserRolesList(u);
      if (assignRoleFilter !== 'all' && !userRoles.includes(assignRoleFilter)) return false;
      const status = u.status === 'suspended' ? 'suspended' : 'active';
      if (assignStatusFilter !== 'all' && status !== assignStatusFilter) return false;
      if (!q) return true;
      return `${u.displayName} ${u.email} ${userRoles.join(' ')}`.toLowerCase().includes(q);
    });
  }, [users, assignSearch, assignRoleFilter, assignStatusFilter]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter((entry) =>
      `${entry.action} ${entry.targetCollection} ${entry.targetId} ${entry.actorEmail} ${entry.details}`
        .toLowerCase()
        .includes(q)
    );
  }, [auditLogs, auditSearch]);

  const loadRoleForEdit = (role: RoleDefinition) => {
    setSelectedRoleId(role.id);
    setCreating(false);
    setRoleName(role.name);
    setRoleDesc(role.description);
    setRoleIsAdminTier(role.isAdminTier);
    setRolePerms([...role.permissions]);
  };

  const handleCloneRole = (role: RoleDefinition) => {
    setCreating(true);
    setRoleName(`${role.name} Copy`);
    setRoleDesc(role.description);
    setRoleIsAdminTier(role.isAdminTier);
    setRolePerms(role.permissions.filter((p) => p !== '*:*'));
  };

  const togglePermission = (perm: string) => {
    setRolePerms((prev) => (prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]));
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating && !canCreate) {
      showToast('Permission denied to create roles', 'error');
      return;
    }
    if (!creating && !canEdit) {
      showToast('Permission denied to edit roles', 'error');
      return;
    }

    const id = creating ? slugify(roleName) || `role-${Date.now()}` : selectedRole.id;
    if (id === 'super_admin') {
      showToast('The Super Admin role is locked with unrestricted permissions.', 'error');
      return;
    }
    if ((id === 'admin' || rolePerms.includes('*:*')) && !actorIsSuperAdmin) {
      showToast('Only a Super Admin can modify administrator-level privileges.', 'error');
      return;
    }

    const sanitizedPerms = actorIsSuperAdmin ? rolePerms : rolePerms.filter((p) => p !== '*:*');

    const payload = {
      name: roleName.trim() || selectedRole.name,
      slug: id,
      description: roleDesc.trim() || selectedRole.description,
      isSystem: creating ? false : selectedRole.isSystem,
      isAdminTier: roleIsAdminTier,
      permissions: sanitizedPerms,
      createdBy: actorUid,
      updatedAt: serverTimestamp(),
    };

    const ok = await confirmAction({
      title: creating ? 'Create Custom Role?' : 'Save Role Permissions?',
      message: `${creating ? 'Create custom role' : 'Update permissions for'} "${payload.name}" (${payload.permissions.length} permission(s))? This change is logged in the audit trail.`,
      confirmLabel: creating ? 'Create Role' : 'Save Role',
    });
    if (!ok) return;

    try {
      await setDoc(doc(db, 'roles', id), payload, { merge: true });
      await logAudit(
        creating ? 'role_created' : 'role_updated',
        'roles',
        id,
        `${payload.name} (${payload.permissions.length} permissions)`,
        creating ? '' : JSON.stringify(selectedRole.permissions),
        JSON.stringify(payload.permissions)
      );
      setCreating(false);
      setSelectedRoleId(id);
      showToast(`Role "${payload.name}" saved`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `roles/${id}`);
    }
  };

  const handleDeleteRole = async (role: RoleDefinition) => {
    if (role.isSystem || SYSTEM_PROTECTED_ROLE_IDS.includes(role.id)) {
      showToast('System roles cannot be deleted', 'error');
      return;
    }
    const ok = await confirmAction({
      title: 'Delete Custom Role?',
      message: `Permanently delete custom role "${role.name}"? Existing accounts holding this role will lose its permissions.`,
      confirmLabel: 'Delete Role',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'roles', role.id));
      await logAudit('role_deleted', 'roles', role.id, `Deleted custom role ${role.name}`, role.name, 'deleted');
      setSelectedRoleId('admin');
      showToast(`Deleted custom role ${role.name}`, 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `roles/${role.id}`);
    }
  };

  const activeName = creating
    ? roleName
    : selectedRole?.id === selectedRoleId && roleName
    ? roleName
    : selectedRole?.name || '';
  const activeDesc = creating ? roleDesc : roleDesc || selectedRole?.description || '';
  const activePerms = creating
    ? rolePerms
    : selectedRole?.id === selectedRoleId && rolePerms.length > 0
    ? rolePerms
    : selectedRole?.permissions || [];
  const isLockedSuper = !creating && selectedRole?.id === 'super_admin';
  const isProtectedSystem = !creating && Boolean(selectedRole?.isSystem || SYSTEM_PROTECTED_ROLE_IDS.includes(selectedRole?.id || ''));

  return (
    <div className="bg-white border border-slate-200 rounded-[10px] p-4 sm:p-5 space-y-4 text-[13px] shadow-xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <h2 className="text-[17px] font-extrabold text-[#171717] flex items-center gap-2">
            <Shield className="w-5 h-5 text-[#171717] fill-[#9DFC03]" />
            <span>Roles, Permissions &amp; Access Control</span>
          </h2>
          <p className="text-[12px] text-[#666666] mt-0.5">
            Central registry for Platform Admin, Seller, Logistics, Customer, and custom roles with audit history.
          </p>
        </div>
        {canCreate && subView === 'matrix' && (
          <button
            type="button"
            onClick={() => {
              setCreating(true);
              setRoleName('');
              setRoleDesc('');
              setRoleIsAdminTier(true);
              setRolePerms(['overview:view', 'support:view']);
            }}
            className="px-3.5 py-2 bg-[#9DFC03] hover:bg-[#8de600] text-[#171717] text-[12.5px] font-bold rounded-[8px] inline-flex items-center gap-1.5 border border-[#171717]/15 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Custom Role</span>
          </button>
        )}
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2.5">
        <button
          type="button"
          onClick={() => setSubView('matrix')}
          className={`px-3 py-1.5 rounded-[7px] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            subView === 'matrix'
              ? 'bg-[#171717] text-[#9DFC03]'
              : 'bg-[#F3F5F2] text-[#171717] hover:bg-slate-200'
          }`}
        >
          <Shield className="w-3.5 h-3.5" />
          <span>Role Matrix ({mergedRoles.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubView('assignments')}
          className={`px-3 py-1.5 rounded-[7px] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            subView === 'assignments'
              ? 'bg-[#171717] text-[#9DFC03]'
              : 'bg-[#F3F5F2] text-[#171717] hover:bg-slate-200'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Role Assignments ({users.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubView('history')}
          className={`px-3 py-1.5 rounded-[7px] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            subView === 'history'
              ? 'bg-[#171717] text-[#9DFC03]'
              : 'bg-[#F3F5F2] text-[#171717] hover:bg-slate-200'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Permission History</span>
        </button>
      </div>

      {/* VIEW 1: ROLE MATRIX */}
      {subView === 'matrix' && (
        <div className="space-y-3">
          {/* Category Filter Chips */}
          <div className="flex flex-wrap gap-1.5">
            {CATEGORY_FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCategoryFilter(opt.id)}
                className={`px-2.5 py-1 rounded-[6px] text-[11.5px] font-semibold border cursor-pointer transition-colors ${
                  categoryFilter === opt.id
                    ? 'bg-[#9DFC03] text-[#171717] border-[#171717]'
                    : 'bg-white text-[#666666] border-slate-200 hover:border-[#171717] hover:text-[#171717]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-4 space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#666666] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={roleSearch}
                  onChange={(e) => setRoleSearch(e.target.value)}
                  placeholder="Filter roles..."
                  className="w-full h-9 pl-8 pr-2.5 border border-slate-300 rounded-[6px] bg-[#F3F5F2] text-[#171717] text-[12px] focus:outline-none focus:border-[#171717]"
                />
              </div>
              <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-0.5">
                {filteredRoles.map((r) => {
                  const cat = getRoleCategory(r);
                  const memberCount = roleMemberCounts.get(r.id) || 0;
                  const isSelected = !creating && selectedRoleId === r.id;
                  return (
                    <div
                      key={r.id}
                      onClick={() => loadRoleForEdit(r)}
                      className={`p-3 rounded-[8px] border cursor-pointer transition-colors ${
                        isSelected
                          ? 'border-[#171717] bg-[#F3F5F2] ring-1 ring-[#9DFC03]'
                          : 'border-slate-200 bg-white hover:border-slate-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#171717] flex items-center gap-1.5">
                          {r.id === 'super_admin' && <Lock className="w-3.5 h-3.5 text-[#171717]" />}
                          {r.name}
                        </span>
                        <span className="text-[10.5px] font-mono px-1.5 py-0.5 rounded bg-[#171717] text-[#9DFC03]">
                          {r.permissions.includes('*:*') ? 'ALL' : `${r.permissions.length}p`}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-1 text-[10.5px] text-[#666666]">
                        <span className="font-semibold text-[#171717]/80">{ROLE_CATEGORY_LABELS[cat]}</span>
                        <span>•</span>
                        <span>{memberCount} user{memberCount === 1 ? '' : 's'}</span>
                      </div>
                      <p className="text-[11.5px] text-[#666666] mt-1 line-clamp-2">{r.description}</p>
                      <div className="flex items-center gap-3 mt-2">
                        {canCreate && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCloneRole(r);
                            }}
                            className="text-[11px] font-semibold text-[#171717] hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            <span>Clone</span>
                          </button>
                        )}
                        {canDelete && !r.isSystem && !SYSTEM_PROTECTED_ROLE_IDS.includes(r.id) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteRole(r);
                            }}
                            className="text-[11px] font-semibold text-red-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {filteredRoles.length === 0 && (
                  <p className="text-[12px] text-[#666666] py-6 text-center border border-dashed border-slate-300 rounded-[8px]">
                    No roles match your current filter.
                  </p>
                )}
              </div>
            </div>

            <form
              onSubmit={handleSaveRole}
              className="lg:col-span-8 bg-[#F3F5F2] border border-slate-300 rounded-[10px] p-4 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-extrabold text-[#171717] text-[15px]">
                    {creating ? 'Create Custom Role' : `Edit Role: ${selectedRole?.name}`}
                  </h3>
                  {!creating && selectedRole && (
                    <p className="text-[11px] text-[#666666] font-mono">ID: {selectedRole.id}</p>
                  )}
                </div>
                {isLockedSuper ? (
                  <span className="inline-flex items-center gap-1 text-[11px] bg-[#171717] text-[#9DFC03] px-2.5 py-1 rounded-[6px] font-bold">
                    <Lock className="w-3 h-3" />
                    Unrestricted Protected Role
                  </span>
                ) : isProtectedSystem ? (
                  <span className="inline-flex items-center gap-1 text-[11px] bg-white text-[#171717] border border-slate-300 px-2.5 py-1 rounded-[6px] font-semibold">
                    System Role
                  </span>
                ) : null}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#171717] mb-1">Role Name</label>
                  <input
                    type="text"
                    required
                    disabled={isLockedSuper}
                    value={activeName}
                    onChange={(e) => setRoleName(e.target.value)}
                    placeholder="e.g. Regional Finance Auditor"
                    className="w-full h-9 px-3 border border-slate-300 rounded-[6px] bg-white text-[#171717] disabled:opacity-60 focus:outline-none focus:border-[#171717]"
                  />
                </div>
                <div className="flex items-end pb-1.5">
                  <label className="flex items-center gap-2 text-[12.5px] font-medium text-[#171717]">
                    <input
                      type="checkbox"
                      disabled={isLockedSuper || (!actorIsSuperAdmin && selectedRole?.id === 'admin')}
                      checked={creating ? roleIsAdminTier : roleIsAdminTier}
                      onChange={(e) => setRoleIsAdminTier(e.target.checked)}
                      className="accent-[#171717]"
                    />
                    <span>Admin Console access (Admin-tier role)</span>
                  </label>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11.5px] font-semibold text-[#171717] mb-1">Description</label>
                  <input
                    type="text"
                    required
                    disabled={isLockedSuper}
                    value={activeDesc}
                    onChange={(e) => setRoleDesc(e.target.value)}
                    placeholder="Describe department responsibilities and access scope..."
                    className="w-full h-9 px-3 border border-slate-300 rounded-[6px] bg-white text-[#171717] disabled:opacity-60 focus:outline-none focus:border-[#171717]"
                  />
                </div>
              </div>

              {/* Module Permission Matrix */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[12px] font-bold text-[#171717]">
                    Module Permission Matrix ({filteredModules.length})
                  </p>
                  <input
                    type="text"
                    value={permSearch}
                    onChange={(e) => setPermSearch(e.target.value)}
                    placeholder="Search module permission..."
                    className="h-8 px-2.5 border border-slate-300 rounded-[6px] bg-white text-[#171717] text-[12px] w-52 focus:outline-none focus:border-[#171717]"
                  />
                </div>
                <div className="divide-y divide-slate-200 border border-slate-300 rounded-[8px] bg-white max-h-[390px] overflow-y-auto">
                  {filteredModules.map((mod) => (
                    <div key={mod.key} className="p-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-[#171717] text-[12.5px]">{mod.label}</p>
                        <p className="text-[11px] text-[#666666]">{mod.description}</p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {mod.actions.map((act) => {
                          const perm = `${mod.key}:${act}`;
                          const checked = isLockedSuper || activePerms.includes(perm) || activePerms.includes('*:*');
                          return (
                            <button
                              key={perm}
                              type="button"
                              disabled={isLockedSuper || (!canEdit && !creating)}
                              onClick={() => {
                                if (!creating && rolePerms.length === 0 && selectedRole) {
                                  setRolePerms(
                                    selectedRole.permissions.includes(perm)
                                      ? selectedRole.permissions.filter((p) => p !== perm)
                                      : [...selectedRole.permissions, perm]
                                  );
                                } else {
                                  togglePermission(perm);
                                }
                              }}
                              className={`px-2 py-1 rounded-[5px] border text-[11px] font-bold capitalize cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                                checked
                                  ? 'bg-[#9DFC03] text-[#171717] border-[#171717]'
                                  : 'bg-[#F3F5F2] text-[#666666] border-slate-200 hover:border-[#171717] hover:text-[#171717]'
                              }`}
                            >
                              {act}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {!isLockedSuper && (canEdit || canCreate) && (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-[11.5px] text-[#666666]">
                    Confirm Actions is permanently enforced for role &amp; permission updates.
                  </span>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-[#171717] hover:bg-black text-[#9DFC03] font-bold rounded-[8px] cursor-pointer"
                  >
                    {creating ? 'Create Custom Role' : 'Save Role Permissions'}
                  </button>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* VIEW 2: ROLE ASSIGNMENTS */}
      {subView === 'assignments' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#666666] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={assignSearch}
                onChange={(e) => setAssignSearch(e.target.value)}
                placeholder="Search user name, email, or role..."
                className="w-full h-9 pl-8 pr-3 border border-slate-300 rounded-[6px] bg-[#F3F5F2] text-[#171717] text-[12px] focus:outline-none focus:border-[#171717]"
              />
            </div>
            <select
              value={assignRoleFilter}
              onChange={(e) => setAssignRoleFilter(e.target.value)}
              className="h-9 px-2.5 border border-slate-300 rounded-[6px] bg-white text-[#171717] text-[12px]"
            >
              <option value="all">All Roles</option>
              {mergedRoles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <select
              value={assignStatusFilter}
              onChange={(e) => setAssignStatusFilter(e.target.value as 'all' | 'active' | 'suspended')}
              className="h-9 px-2.5 border border-slate-300 rounded-[6px] bg-white text-[#171717] text-[12px]"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-[8px]">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead className="bg-[#171717] text-white">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">User</th>
                  <th className="px-3 py-2.5 font-semibold">Email</th>
                  <th className="px-3 py-2.5 font-semibold">Primary Role</th>
                  <th className="px-3 py-2.5 font-semibold">All Assigned Roles</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {filteredAssignments.slice(0, 120).map((u) => {
                  const userRoles = getUserRolesList(u);
                  const isSuspended = u.status === 'suspended';
                  return (
                    <tr key={u.uid} className="hover:bg-[#F3F5F2]/70">
                      <td className="px-3 py-2.5 font-semibold text-[#171717]">{u.displayName || 'Unnamed User'}</td>
                      <td className="px-3 py-2.5 text-[#666666] font-mono text-[11.5px]">{maskEmail(u.email)}</td>
                      <td className="px-3 py-2.5">
                        <span className="px-2 py-0.5 rounded bg-[#171717] text-[#9DFC03] font-semibold text-[11px]">
                          {SYSTEM_ROLE_LABELS[u.role] || u.role}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {userRoles.map((rId) => (
                            <span
                              key={rId}
                              className="px-1.5 py-0.5 rounded bg-[#F3F5F2] border border-slate-300 text-[#171717] text-[10.5px] font-medium"
                            >
                              {SYSTEM_ROLE_LABELS[rId] || rId}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        {isSuspended ? (
                          <span className="inline-flex items-center gap-1 text-red-700 font-semibold text-[11px]">
                            <UserX className="w-3.5 h-3.5" />
                            Suspended
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold text-[11px]">
                            <UserCheck className="w-3.5 h-3.5" />
                            Active
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filteredAssignments.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-[#666666]">
                      No user assignments match your filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {users.length > 0 && (
            <p className="text-[11px] text-[#666666]">
              Showing {Math.min(filteredAssignments.length, 120)} of {filteredAssignments.length} matched account(s). Switch to the All Users tab to modify individual roles, suspend accounts, or create staff.
            </p>
          )}
        </div>
      )}

      {/* VIEW 3: PERMISSION & ROLE AUDIT HISTORY */}
      {subView === 'history' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-md">
              <Search className="w-3.5 h-3.5 text-[#666666] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Search role upgrades, suspensions, actors..."
                className="w-full h-9 pl-8 pr-3 border border-slate-300 rounded-[6px] bg-[#F3F5F2] text-[#171717] text-[12px] focus:outline-none focus:border-[#171717]"
              />
            </div>
            <span className="text-[11px] text-[#666666]">Immutable trail (latest 60 entries)</span>
          </div>

          {auditLoading ? (
            <div className="py-10 text-center text-[#666666] text-[12.5px]">Loading permission history...</div>
          ) : auditError ? (
            <div className="p-4 border border-amber-300 bg-amber-50 rounded-[8px] text-amber-900 text-[12px]">
              {auditError}
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-[8px]">
              <table className="w-full text-left border-collapse text-[12px]">
                <thead className="bg-[#171717] text-white">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Time</th>
                    <th className="px-3 py-2.5 font-semibold">Action</th>
                    <th className="px-3 py-2.5 font-semibold">Actor</th>
                    <th className="px-3 py-2.5 font-semibold">Target</th>
                    <th className="px-3 py-2.5 font-semibold">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {filteredAuditLogs.map((entry) => (
                    <tr key={entry.id} className="hover:bg-[#F3F5F2]/70">
                      <td className="px-3 py-2.5 whitespace-nowrap text-[#666666] text-[11px]">
                        {formatTimestamp(entry.createdAt)}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="px-2 py-0.5 rounded bg-[#F3F5F2] border border-slate-300 text-[#171717] font-mono text-[10.5px]">
                          {entry.action}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-[#171717] text-[11.5px]">
                        {entry.actorEmail ? maskEmail(entry.actorEmail) : entry.actorId}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-[#666666]">
                        {entry.targetCollection}/{entry.targetId}
                      </td>
                      <td className="px-3 py-2.5 text-[#171717] text-[11.5px] max-w-xs truncate" title={entry.details}>
                        {entry.details}
                      </td>
                    </tr>
                  ))}
                  {filteredAuditLogs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-3 py-8 text-center text-[#666666]">
                        No role or permission audit events recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
