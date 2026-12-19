import React, { useMemo, useState } from 'react';
import { Copy, Lock, Plus, Shield, Trash2 } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { ADMIN_MODULE_CATALOG, DEFAULT_ROLE_DEFINITIONS } from '../../lib/rbac';
import { RoleDefinition } from '../../types/marketplace';
import { slugify } from '../../utils/format';
import { useConfirmAction } from '../../context/ConfirmActionContext';
import type { AdminAuditFn } from './UsersManagementTab';

interface RolesPermissionsTabProps {
  roles: RoleDefinition[];
  actorUid: string;
  actorIsSuperAdmin: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function RolesPermissionsTab({
  roles,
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

  const [roleSearch, setRoleSearch] = useState('');
  const [permSearch, setPermSearch] = useState('');
  const [selectedRoleId, setSelectedRoleId] = useState<string>('admin');
  const [creating, setCreating] = useState(false);
  const [roleName, setRoleName] = useState('');
  const [roleDesc, setRoleDesc] = useState('');
  const [roleIsAdminTier, setRoleIsAdminTier] = useState(true);
  const [rolePerms, setRolePerms] = useState<string[]>(['overview:view']);

  const selectedRole = mergedRoles.find((r) => r.id === selectedRoleId) || mergedRoles[0];
  const filteredRoles = useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    if (!q) return mergedRoles;
    return mergedRoles.filter((r) => `${r.name} ${r.description} ${r.id}`.toLowerCase().includes(q));
  }, [mergedRoles, roleSearch]);
  const filteredModules = useMemo(() => {
    const q = permSearch.trim().toLowerCase();
    if (!q) return ADMIN_MODULE_CATALOG;
    return ADMIN_MODULE_CATALOG.filter((m) => `${m.label} ${m.description} ${m.key}`.toLowerCase().includes(q));
  }, [permSearch]);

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

    const payload = {
      name: roleName.trim() || selectedRole.name,
      slug: id,
      description: roleDesc.trim() || selectedRole.description,
      isSystem: creating ? false : selectedRole.isSystem,
      isAdminTier: roleIsAdminTier,
      permissions: rolePerms,
      createdBy: actorUid,
      updatedAt: serverTimestamp(),
    };

    const ok = await confirmAction({
      title: creating ? 'Create Custom Role?' : 'Save Role Permissions?',
      message: `${creating ? 'Create custom role' : 'Update permissions for'} "${payload.name}" (${payload.permissions.length} permission(s))?`,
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
    if (role.isSystem) {
      showToast('System roles cannot be deleted', 'error');
      return;
    }
    const ok = await confirmAction({
      title: 'Delete Custom Role?',
      message: `Permanently delete custom role "${role.name}"?`,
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

  const activeName = creating ? roleName : selectedRole?.id === selectedRoleId && roleName ? roleName : selectedRole?.name || '';
  const activeDesc = creating ? roleDesc : roleDesc || selectedRole?.description || '';
  const activePerms = creating ? rolePerms : selectedRole?.id === selectedRoleId && rolePerms.length > 0 ? rolePerms : selectedRole?.permissions || [];
  const isLockedSuper = !creating && selectedRole?.id === 'super_admin';

  return (
    <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4 text-[13px] shadow-xs dark:shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">Roles &amp; Permission Matrix</h2>
          <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
            Configure granular module access for Super Admin, Admin, Support Staff, and custom roles.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => {
              setCreating(true);
              setRoleName('');
              setRoleDesc('');
              setRoleIsAdminTier(true);
              setRolePerms(['overview:view', 'support:view']);
            }}
            className="px-3.5 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[12.5px] font-bold rounded-[6px] inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>New Custom Role</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-4 space-y-1.5">
          <input
            type="text"
            value={roleSearch}
            onChange={(e) => setRoleSearch(e.target.value)}
            placeholder="Filter roles..."
            className="w-full h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px]"
          />
          {filteredRoles.map((r) => (
            <div
              key={r.id}
              className={`p-3 rounded-[6px] border cursor-pointer transition-colors ${
                !creating && selectedRoleId === r.id
                  ? 'border-[#1DB954] bg-[#1DB954]/10'
                  : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] hover:border-slate-300 dark:hover:border-white/25'
              }`}
              onClick={() => loadRoleForEdit(r)}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  {r.id === 'super_admin' && <Shield className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />}
                  {r.name}
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-[#B3B3B3]">
                  {r.permissions.includes('*:*') ? 'ALL' : `${r.permissions.length} perms`}
                </span>
              </div>
              <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mt-0.5 line-clamp-2">{r.description}</p>
              <div className="flex items-center gap-2 mt-2">
                {canCreate && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCloneRole(r);
                    }}
                    className="text-[11px] text-[#15803D] dark:text-[#1DB954] hover:underline inline-flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Clone</span>
                  </button>
                )}
                {canDelete && !r.isSystem && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteRole(r);
                    }}
                    className="text-[11px] text-red-600 dark:text-red-400 hover:underline inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Delete</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleSaveRole} className="lg:col-span-8 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900 dark:text-white">
              {creating ? 'Create Custom Role' : `Edit Role: ${selectedRole?.name}`}
            </h3>
            {isLockedSuper && (
              <span className="inline-flex items-center gap-1 text-[11.5px] text-[#15803D] dark:text-[#1DB954] font-semibold">
                <Lock className="w-3.5 h-3.5" />
                Unrestricted Protected Role
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Role Name</label>
              <input
                type="text"
                required
                disabled={isLockedSuper}
                value={activeName}
                onChange={(e) => setRoleName(e.target.value)}
                placeholder="e.g. Finance Auditor"
                className="w-full h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white disabled:opacity-50"
              />
            </div>
            <div className="flex items-end pb-1">
              <label className="flex items-center gap-2 text-[12.5px] text-slate-700 dark:text-[#B3B3B3]">
                <input
                  type="checkbox"
                  disabled={isLockedSuper}
                  checked={creating ? roleIsAdminTier : selectedRole?.isAdminTier}
                  onChange={(e) => setRoleIsAdminTier(e.target.checked)}
                  className="accent-[#1DB954]"
                />
                <span>Grant Admin Console access (Admin-tier role)</span>
              </label>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Description</label>
              <input
                type="text"
                required
                disabled={isLockedSuper}
                value={activeDesc}
                onChange={(e) => setRoleDesc(e.target.value)}
                placeholder="Describe responsibilities..."
                className="w-full h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white disabled:opacity-50"
              />
            </div>
          </div>

          {/* Module Permission Matrix */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12px] font-semibold text-slate-700 dark:text-[#B3B3B3]">
                Module Permission Matrix ({filteredModules.length})
              </p>
              <input
                type="text"
                value={permSearch}
                onChange={(e) => setPermSearch(e.target.value)}
                placeholder="Search module permission..."
                className="h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white text-[12px] w-48"
              />
            </div>
            <div className="divide-y divide-slate-200 dark:divide-white/10 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] max-h-[380px] overflow-y-auto">
              {filteredModules.map((mod) => (
                <div key={mod.key} className="p-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white text-[12.5px]">{mod.label}</p>
                    <p className="text-[11px] text-slate-600 dark:text-[#B3B3B3]">{mod.description}</p>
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
                              setRolePerms(selectedRole.permissions.includes(perm)
                                ? selectedRole.permissions.filter((p) => p !== perm)
                                : [...selectedRole.permissions, perm]);
                            } else {
                              togglePermission(perm);
                            }
                          }}
                          className={`px-2 py-1 rounded-[4px] border text-[11px] font-semibold capitalize ${
                            checked
                              ? 'bg-[#1DB954] text-black border-[#1DB954]'
                              : 'bg-slate-50 dark:bg-[#242424] text-slate-600 dark:text-[#B3B3B3] border-slate-200 dark:border-white/10 hover:text-slate-900 dark:hover:text-white'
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
            <button type="submit" className="px-5 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px]">
              {creating ? 'Create Custom Role' : 'Save Role Permissions'}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
