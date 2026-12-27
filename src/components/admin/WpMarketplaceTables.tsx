import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Award,
  CheckCircle2,
  Edit2,
  Eye,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  createUserAccountViaSecondaryAuth,
  db,
  handleFirestoreError,
  OperationType,
  uploadMarketplaceFile,
} from '../../lib/firebase';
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
import { DEFAULT_COMMISSION_RATE } from '../../lib/checkoutMath';
import { convertWeightToKg, WEIGHT_UNIT_OPTIONS } from '../../data/categoryTemplates';
import { IMG_SMARTPHONE } from '../../data/seedCatalog';
import { computeListingDiff, computeSellerDiff } from '../../lib/sellerContinuity';
import { auditProductVariantsForAdmin } from '../../lib/variants';
import {
  Brand,
  Category,
  DocumentReviewStatus,
  HandlingTag,
  Order,
  PaymentStatus,
  Product,
  ProductWeightUnit,
  Review,
  RoleDefinition,
  Seller,
  SellerAccountType,
  SellerReview,
  Store,
  Suborder,
  SuborderStatus,
  SupportTicket,
  UserProfile,
} from '../../types/marketplace';
import {
  formatKES,
  formatTimestamp,
  getOrderModeSummary,
  matchesOrderSearch,
  matchesProductSearch,
  slugify,
} from '../../utils/format';
import { maskEmail, maskNationalId, maskPhone } from '../../utils/privacy';
import {
  cancelOrReturnSuborderTransaction,
  confirmOrderPaymentAndReleaseShipments,
  updateSuborderAndDeliveryStatus,
} from '../../services/orderService';
import { AccountBadges } from '../common/AccountBadges';
import { DocumentsGallery } from '../common/DocumentsGallery';
import { useConfirmAction } from '../../context/ConfirmActionContext';
import { RolesPermissionsTab } from './RolesPermissionsTab';
import { SupportManagementTab } from './SupportManagementTab';
import type { AdminAuditFn } from './UsersManagementTab';
import {
  WpBulkAction,
  WpConfirmModal,
  WpDataTable,
  WpDetailModal,
  WpPageHeader,
} from './WpDataTable';

export function WpStatusText({ status }: { status: string }) {
  const s = (status || 'unknown').toLowerCase();
  const isGood = ['active', 'approved', 'paid', 'confirmed', 'delivered', 'collected', 'verified', 'settled', 'published', 'resolved'].includes(s);
  const isWarn = ['pending', 'under_review', 'awaiting_verification', 'processing', 'in_transit', 'requested', 'open', 'in_progress', 'eligible', 'held'].includes(s);
  const isBad = ['suspended', 'rejected', 'failed', 'cancelled', 'returned', 'lost', 'damaged', 'expired'].includes(s);

  const dotClass = isGood
    ? 'bg-[#1DB954]'
    : isWarn
      ? 'bg-amber-500'
      : isBad
        ? 'bg-red-500'
        : 'bg-slate-400';

  const textClass = isGood
    ? 'text-[#15803D] dark:text-[#1DB954]'
    : isWarn
      ? 'text-amber-700 dark:text-amber-400'
      : isBad
        ? 'text-red-600 dark:text-red-400'
        : 'text-[#646970] dark:text-[#A0A5AA]';

  return (
    <span className={`inline-flex items-center gap-1.5 text-[12.5px] font-medium capitalize whitespace-nowrap ${textClass}`}>
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} />
      <span>{s.replace(/_/g, ' ')}</span>
    </span>
  );
}

const wpInput =
  'w-full h-[34px] px-2.5 bg-white dark:bg-[#1E1E1E] border border-[#8C8F94]/45 dark:border-white/15 rounded-[4px] text-[13px] text-[#1D2327] dark:text-white placeholder-[#646970] focus:outline-none focus:border-[#1DB954]';

const wpTextarea =
  'w-full p-2.5 bg-white dark:bg-[#1E1E1E] border border-[#8C8F94]/45 dark:border-white/15 rounded-[4px] text-[13px] text-[#1D2327] dark:text-white placeholder-[#646970] focus:outline-none focus:border-[#1DB954]';

const wpLabel = 'block text-[12px] font-semibold text-[#1D2327] dark:text-[#E5E7EB] mb-1';

// ============================================================================
// 1. USERS & ROLES PAGE
// ============================================================================
interface WpUsersPageProps {
  users: UserProfile[];
  roles: RoleDefinition[];
  actorUid: string;
  actorIsSuperAdmin: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canManage: boolean;
  canViewRoles: boolean;
  canCreateRoles: boolean;
  canEditRoles: boolean;
  canDeleteRoles: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function WpUsersPage({
  users,
  roles,
  actorUid,
  actorIsSuperAdmin,
  canCreate,
  canEdit,
  canDelete,
  canManage,
  canViewRoles,
  canCreateRoles,
  canEditRoles,
  canDeleteRoles,
  logAudit,
  showToast,
}: WpUsersPageProps) {
  const { confirmAction } = useConfirmAction();
  const [subTab, setSubTab] = useState<'users' | 'roles'>('users');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRoles, setNewRoles] = useState<string[]>(['customer']);
  const [creating, setCreating] = useState(false);

  const [viewUser, setViewUser] = useState<UserProfile | null>(null);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRoles, setEditRoles] = useState<string[]>([]);
  const [editStatus, setEditStatus] = useState<'active' | 'suspended'>('active');
  const [editEmailVerified, setEditEmailVerified] = useState(true);
  const [editCustomPerms, setEditCustomPerms] = useState<string[]>([]);
  const [editRevokedPerms, setEditRevokedPerms] = useState<string[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<UserProfile | null>(null);
  const [deleting, setDeleting] = useState(false);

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
      allRoleDefs
        .filter((r) => r.isAdminTier || ADMIN_TIER_ROLE_IDS.includes(r.id))
        .map((r) => r.id)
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
    const ok = await confirmAction({
      title: 'Create User Account?',
      message: `Create user account for ${newEmail.trim()} with role(s): ${cleanRoles.join(', ')}?`,
      confirmLabel: 'Create User',
    });
    if (!ok) return;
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
      await logAudit('user_created', 'users', created.uid, `Created user ${created.email} with roles [${cleanRoles.join(', ')}]`);
      showToast(`User account created for ${created.email}`);
      setNewName('');
      setNewEmail('');
      setNewPhone('');
      setNewPassword('');
      setNewRoles(['customer']);
      setShowCreateModal(false);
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
    const ok = await confirmAction({
      title: 'Save User Changes?',
      message: `Update profile, status (${editStatus}), and permissions for ${editingUser.email}?`,
      confirmLabel: 'Save Changes',
    });
    if (!ok) return;

    setSavingEdit(true);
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
      await logAudit('user_updated', 'users', editingUser.uid, `Updated profile & roles for ${editingUser.email}`);
      showToast(`Updated ${editName.trim()}`);
      setEditingUser(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${editingUser.uid}`);
    } finally {
      setSavingEdit(false);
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
    const ok = await confirmAction({
      title: nextStatus === 'suspended' ? 'Suspend User?' : 'Activate User?',
      message: `${nextStatus === 'suspended' ? 'Suspend' : 'Activate'} account for ${u.email}?`,
      confirmLabel: nextStatus === 'suspended' ? 'Suspend User' : 'Activate User',
      destructive: nextStatus === 'suspended',
    });
    if (!ok) return;
    try {
      await updateDoc(doc(db, 'users', u.uid), { status: nextStatus, updatedAt: serverTimestamp() });
      await syncAdminDocForRoles(u.uid, u.email, getUserRolesList(u), nextStatus, u.customPermissions || [], u.revokedPermissions || []);
      await logAudit(nextStatus === 'suspended' ? 'user_suspended' : 'user_reactivated', 'users', u.uid, `${u.email} -> ${nextStatus}`);
      showToast(`${u.email} is now ${nextStatus}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${u.uid}`);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const guard = canActorModifyTarget({
      actorUid,
      actorIsSuperAdmin,
      targetUser: deleteTarget,
      nextStatus: 'suspended',
      allUsers: users,
    });
    if (!guard.allowed || deleteTarget.uid === actorUid) {
      showToast(guard.reason || 'Cannot delete protected or active account', 'error');
      setDeleteTarget(null);
      return;
    }
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'users', deleteTarget.uid));
      await deleteDoc(doc(db, 'admins', deleteTarget.uid)).catch(() => {});
      await logAudit('user_deleted', 'users', deleteTarget.uid, `Deleted user ${deleteTarget.email}`);
      showToast(`Deleted user ${deleteTarget.email}`, 'info');
      setDeleteTarget(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${deleteTarget.uid}`);
    } finally {
      setDeleting(false);
    }
  };

  const bulkActions: WpBulkAction[] = useMemo(() => {
    const acts: WpBulkAction[] = [];
    if (canManage) {
      acts.push({ key: 'activate', label: 'Activate Selected' });
      acts.push({ key: 'suspend', label: 'Suspend Selected', destructive: true });
    }
    if (canDelete) {
      acts.push({ key: 'delete', label: 'Delete Selected', destructive: true });
    }
    return acts;
  }, [canManage, canDelete]);

  const handleBulk = async (actionKey: string, selectedRows: UserProfile[]) => {
    const ok = await confirmAction({
      title: `Apply "${actionKey}" to Selected Users?`,
      message: `Apply bulk action "${actionKey}" to ${selectedRows.length} selected user(s)?`,
      confirmLabel: 'Confirm Bulk Action',
      destructive: actionKey !== 'activate',
    });
    if (!ok) return;
    let changed = 0;
    for (const u of selectedRows) {
      if (isProtectedSuperAdminEmail(u.email) || u.uid === actorUid) continue;
      if (actionKey === 'activate' || actionKey === 'suspend') {
        const nextStatus = actionKey === 'activate' ? 'active' : 'suspended';
        const guard = canActorModifyTarget({ actorUid, actorIsSuperAdmin, targetUser: u, nextStatus, allUsers: users });
        if (!guard.allowed) continue;
        await updateDoc(doc(db, 'users', u.uid), { status: nextStatus, updatedAt: serverTimestamp() });
        await syncAdminDocForRoles(u.uid, u.email, getUserRolesList(u), nextStatus, u.customPermissions || [], u.revokedPermissions || []);
        changed++;
      } else if (actionKey === 'delete' && canDelete) {
        const guard = canActorModifyTarget({ actorUid, actorIsSuperAdmin, targetUser: u, nextStatus: 'suspended', allUsers: users });
        if (!guard.allowed) continue;
        await deleteDoc(doc(db, 'users', u.uid));
        await deleteDoc(doc(db, 'admins', u.uid)).catch(() => {});
        changed++;
      }
    }
    await logAudit(`users_bulk_${actionKey}`, 'users', 'bulk', `Processed ${changed} user record(s)`);
    showToast(`Applied "${actionKey}" to ${changed} user(s)`);
  };

  return (
    <div className="space-y-4">
      <WpPageHeader
        title="Users & Access Control"
        description="Manage customer, seller, courier, support, and administrator accounts across Bonlee."
        primaryActionLabel={subTab === 'users' && canCreate ? '+ Add User' : undefined}
        onPrimaryAction={() => setShowCreateModal(true)}
        subTabs={
          canViewRoles
            ? [
                { id: 'users', label: 'All Users', count: users.length },
                { id: 'roles', label: 'Roles & Permissions', count: allRoleDefs.length },
              ]
            : undefined
        }
        activeSubTab={subTab}
        onSubTabChange={(id) => setSubTab(id as 'users' | 'roles')}
      />

      {subTab === 'roles' && canViewRoles ? (
        <RolesPermissionsTab
          roles={roles}
          users={users}
          actorUid={actorUid}
          actorIsSuperAdmin={actorIsSuperAdmin}
          canCreate={canCreateRoles}
          canEdit={canEditRoles}
          canDelete={canDeleteRoles}
          logAudit={logAudit}
          showToast={showToast}
        />
      ) : (
        <WpDataTable
          rows={filteredUsers}
          getRowId={(u) => u.uid}
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search name, email, phone..."
          filters={[
            {
              key: 'role',
              label: 'Filter by role',
              value: roleFilter,
              onChange: setRoleFilter,
              options: [
                { value: 'all', label: 'All Roles' },
                ...allRoleDefs.map((r) => ({ value: r.id, label: r.name })),
              ],
            },
            {
              key: 'status',
              label: 'Filter by status',
              value: statusFilter,
              onChange: (v) => setStatusFilter(v as typeof statusFilter),
              options: [
                { value: 'all', label: 'All Statuses' },
                { value: 'active', label: 'Active' },
                { value: 'suspended', label: 'Suspended' },
              ],
            },
          ]}
          bulkActions={bulkActions}
          onBulkAction={handleBulk}
          columns={[
            {
              key: 'name',
              label: 'User',
              sortValue: (u) => u.displayName || u.email,
              render: (u) => (
                <div className="min-w-0">
                  <div className="font-semibold text-[#1D2327] dark:text-white truncate">
                    {u.displayName || 'Unnamed User'}
                  </div>
                  <div className="text-[12px] text-[#646970] dark:text-[#A0A5AA] truncate">
                    {maskEmail(u.email)} {u.phone ? `· ${maskPhone(u.phone)}` : ''}
                  </div>
                </div>
              ),
            },
            {
              key: 'role',
              label: 'Role',
              sortValue: (u) => getUserRolesList(u).join(','),
              render: (u) => (
                <span className="text-[12.5px] text-[#2C3338] dark:text-[#D4D4D4]">
                  {getUserRolesList(u).map((r) => SYSTEM_ROLE_LABELS[r] || r).join(', ')}
                </span>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              sortValue: (u) => u.status || 'active',
              render: (u) => <WpStatusText status={u.status || 'active'} />,
            },
            {
              key: 'joined',
              label: 'Last Active',
              render: (u) => (
                <span className="text-[12px] text-[#646970] dark:text-[#A0A5AA] tabular-nums whitespace-nowrap">
                  {formatTimestamp(u.lastLoginAt || u.updatedAt || u.createdAt)}
                </span>
              ),
            },
          ]}
          renderRowActions={(u) => {
            const isBootstrapped = isProtectedSuperAdminEmail(u.email);
            const isSuspendedUser = u.status === 'suspended';
            return (
              <>
                <button
                  type="button"
                  onClick={() => setViewUser(u)}
                  className="text-[#15803D] dark:text-[#1DB954] hover:underline font-medium cursor-pointer"
                >
                  View
                </button>
                {(canEdit || canManage) && (
                  <button
                    type="button"
                    onClick={() => openEdit(u)}
                    className="text-[#1D2327] dark:text-white hover:underline font-medium cursor-pointer"
                  >
                    Edit
                  </button>
                )}
                {canManage && !isBootstrapped && (
                  <button
                    type="button"
                    onClick={() => handleToggleSuspend(u)}
                    className="text-amber-700 dark:text-amber-400 hover:underline font-medium cursor-pointer"
                  >
                    {isSuspendedUser ? 'Activate' : 'Suspend'}
                  </button>
                )}
                {canDelete && !isBootstrapped && u.uid !== actorUid && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(u)}
                    className="text-red-600 dark:text-red-400 hover:underline font-medium cursor-pointer"
                  >
                    Delete
                  </button>
                )}
              </>
            );
          }}
        />
      )}

      {/* View User Modal */}
      <WpDetailModal
        open={Boolean(viewUser)}
        title={viewUser?.displayName || 'User Details'}
        subtitle={viewUser ? maskEmail(viewUser.email) : undefined}
        onClose={() => setViewUser(null)}
      >
        {viewUser && (
          <div className="space-y-2.5 text-[13px]">
            <div className="grid grid-cols-2 gap-2 p-3 bg-[#F6F7F7] dark:bg-[#242424] rounded-[4px] border border-[#C3C4C7] dark:border-white/10">
              <div>
                <span className="text-[#646970] dark:text-[#A0A5AA] block text-[11.5px]">UID</span>
                <span className="font-mono text-[12px]">{viewUser.uid}</span>
              </div>
              <div>
                <span className="text-[#646970] dark:text-[#A0A5AA] block text-[11.5px]">Status</span>
                <WpStatusText status={viewUser.status || 'active'} />
              </div>
              <div>
                <span className="text-[#646970] dark:text-[#A0A5AA] block text-[11.5px]">Roles</span>
                <span>{getUserRolesList(viewUser).map((r) => SYSTEM_ROLE_LABELS[r] || r).join(', ')}</span>
              </div>
              <div>
                <span className="text-[#646970] dark:text-[#A0A5AA] block text-[11.5px]">Phone</span>
                <span>{viewUser.phone ? maskPhone(viewUser.phone) : 'Not set'}</span>
              </div>
            </div>
          </div>
        )}
      </WpDetailModal>

      {/* Create User Modal */}
      <WpDetailModal
        open={showCreateModal}
        title="Add New User Account"
        subtitle="Create a new user account with assigned portal roles and permissions."
        onClose={() => setShowCreateModal(false)}
      >
        <form onSubmit={handleCreateUser} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={wpLabel}>Full Name</label>
              <input type="text" required value={newName} onChange={(e) => setNewName(e.target.value)} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>Email Address</label>
              <input type="email" required value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>Phone (optional)</label>
              <input type="tel" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>Temporary Password (min 6 chars)</label>
              <input type="password" required minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={wpInput} />
            </div>
          </div>
          <div>
            <label className={wpLabel}>Assign Roles</label>
            <div className="flex flex-wrap gap-2">
              {allRoleDefs.map((r) => {
                const allowed = canActorAssignRole(actorIsSuperAdmin, r.id);
                const checked = newRoles.includes(r.id);
                return (
                  <label key={r.id} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] border text-[12px] ${!allowed ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer border-[#C3C4C7] dark:border-white/15'}`}>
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
          <div className="flex justify-end gap-2 pt-2 border-t border-[#EAEAEA] dark:border-white/10">
            <button type="button" onClick={() => setShowCreateModal(false)} className="h-[34px] px-3.5 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] text-[13px] cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={creating} className="h-[34px] px-4 bg-[#1DB954] hover:bg-[#19a64b] text-[#051B0C] font-bold rounded-[4px] text-[13px] cursor-pointer">
              {creating ? 'Creating...' : 'Create User'}
            </button>
          </div>
        </form>
      </WpDetailModal>

      {/* Edit User Modal */}
      <WpDetailModal
        open={Boolean(editingUser)}
        title={`Edit User: ${editingUser?.displayName || ''}`}
        subtitle={editingUser ? maskEmail(editingUser.email) : undefined}
        onClose={() => setEditingUser(null)}
      >
        {editingUser && (
          <form onSubmit={handleSaveEdit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={wpLabel}>Display Name</label>
                <input type="text" required value={editName} onChange={(e) => setEditName(e.target.value)} className={wpInput} />
              </div>
              <div>
                <label className={wpLabel}>Phone</label>
                <input type="tel" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} className={wpInput} />
              </div>
              {canManage && !isProtectedSuperAdminEmail(editingUser.email) && (
                <div>
                  <label className={wpLabel}>Account Status</label>
                  <select value={editStatus} onChange={(e) => setEditStatus(e.target.value as 'active' | 'suspended')} className={wpInput}>
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
              )}
              <div className="flex items-end pb-1.5">
                <label className="inline-flex items-center gap-2 text-[12.5px] cursor-pointer">
                  <input type="checkbox" checked={editEmailVerified} onChange={(e) => setEditEmailVerified(e.target.checked)} className="accent-[#1DB954]" />
                  <span>Email Verified</span>
                </label>
              </div>
            </div>

            {canManage && (
              <>
                <div>
                  <label className={wpLabel}>Assigned Roles</label>
                  <div className="flex flex-wrap gap-2">
                    {allRoleDefs.map((r) => {
                      const prevHad = getUserRolesList(editingUser).includes(r.id);
                      const allowed = prevHad || canActorAssignRole(actorIsSuperAdmin, r.id);
                      const checked = editRoles.includes(r.id);
                      return (
                        <label key={r.id} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] border text-[12px] ${!allowed ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer border-[#C3C4C7] dark:border-white/15'}`}>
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
                <div>
                  <label className={wpLabel}>Custom Permission Grants</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto p-2.5 bg-[#F6F7F7] dark:bg-[#242424] rounded-[4px] border border-[#C3C4C7] dark:border-white/10">
                    {ADMIN_MODULE_CATALOG.map((mod) => (
                      <div key={mod.key} className="space-y-1 text-[11px]">
                        <p className="font-semibold text-[#1D2327] dark:text-white">{mod.label}</p>
                        <div className="flex flex-wrap gap-1">
                          {mod.actions.map((act) => {
                            const perm = `${mod.key}:${act}`;
                            const granted = editCustomPerms.includes(perm);
                            return (
                              <button
                                key={perm}
                                type="button"
                                onClick={() =>
                                  setEditCustomPerms((prev) =>
                                    prev.includes(perm) ? prev.filter((x) => x !== perm) : [...prev, perm]
                                  )
                                }
                                className={`px-1.5 py-0.5 rounded-[3px] border cursor-pointer ${
                                  granted
                                    ? 'bg-[#1DB954] text-[#051B0C] border-[#1DB954] font-bold'
                                    : 'bg-white dark:bg-[#181818] text-[#646970] dark:text-[#B3B3B3] border-[#C3C4C7] dark:border-white/10'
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

            <div className="flex justify-end gap-2 pt-2 border-t border-[#EAEAEA] dark:border-white/10">
              <button type="button" onClick={() => setEditingUser(null)} className="h-[34px] px-3.5 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] text-[13px] cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={savingEdit} className="h-[34px] px-4 bg-[#1DB954] hover:bg-[#19a64b] text-[#051B0C] font-bold rounded-[4px] text-[13px] cursor-pointer">
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </WpDetailModal>

      <WpConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete user ${deleteTarget?.displayName || deleteTarget?.email || ''}?`}
        message="This permanently removes the user document from Firestore."
        confirmLabel="Delete User"
        destructive
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}

// ============================================================================
// 2. SELLERS APPROVAL & KYC PAGE
// ============================================================================
interface WpSellersPageProps {
  sellers: Seller[];
  stores: Store[];
  products: Product[];
  defaultCommissionRate: number;
  canEdit: boolean;
  canApprove: boolean;
  canDelete: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function WpSellersPage({
  sellers,
  stores,
  products,
  defaultCommissionRate,
  canEdit,
  canApprove,
  canDelete,
  logAudit,
  showToast,
}: WpSellersPageProps) {
  const { confirmAction } = useConfirmAction();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | Seller['status']>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | SellerAccountType>('all');
  const [docFilter, setDocFilter] = useState<'all' | DocumentReviewStatus>('all');

  const [reviewSeller, setReviewSeller] = useState<Seller | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [rateDraft, setRateDraft] = useState('');
  const [editingSeller, setEditingSeller] = useState<Seller | null>(null);
  const [editForm, setEditForm] = useState<{
    accountType: SellerAccountType;
    fullName: string;
    storeName: string;
    email: string;
    phone: string;
    location: string;
    description: string;
    commissionRate: string;
  }>({
    accountType: 'seller',
    fullName: '',
    storeName: '',
    email: '',
    phone: '',
    location: '',
    description: '',
    commissionRate: String(defaultCommissionRate),
  });
  const [deleteTarget, setDeleteTarget] = useState<Seller | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filteredSellers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sellers.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      const acct = s.accountType || 'seller';
      if (typeFilter !== 'all' && acct !== typeFilter) return false;
      const docSt = s.documentReviewStatus || 'none';
      if (docFilter !== 'all' && docSt !== docFilter) return false;
      if (q && !`${s.storeName} ${s.fullName} ${s.location} ${s.email}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [sellers, search, statusFilter, typeFilter, docFilter]);

  const syncStoreFields = (batch: ReturnType<typeof writeBatch>, seller: Seller, patch: Record<string, unknown>) => {
    const existingStore = stores.find((st) => st.id === seller.id);
    if (existingStore) {
      batch.update(doc(db, 'stores', seller.id), { ...patch, updatedAt: serverTimestamp() });
    } else {
      batch.set(
        doc(db, 'stores', seller.id),
        {
          ownerId: seller.ownerId,
          accountType: seller.accountType || 'seller',
          storeName: seller.storeName,
          slug: seller.slug,
          description: seller.description,
          location: seller.location,
          status: seller.status,
          verified: Boolean(seller.verified),
          isOfficial: Boolean(seller.isOfficial),
          commissionRate: seller.commissionRate ?? defaultCommissionRate,
          ratingAvg: seller.ratingAvg ?? 5,
          totalSalesKES: seller.totalSalesKES ?? 0,
          isDemo: Boolean(seller.isDemo),
          ...patch,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  };

  const handleSellerDecision = async (seller: Seller, status: Seller['status']) => {
    if (!canApprove) {
      showToast('Permission denied', 'error');
      return;
    }
    const ok = await confirmAction({
      title: `Mark Seller "${status.replace(/_/g, ' ')}"?`,
      message: `Update "${seller.storeName}" seller status to "${status}"?`,
      confirmLabel: status === 'approved' ? 'Approve Seller' : 'Confirm Status',
      destructive: status === 'rejected' || status === 'suspended',
    });
    if (!ok) return;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'sellers', seller.id), {
        status,
        ...(status === 'approved' ? { everApproved: true } : {}),
        updatedAt: serverTimestamp(),
      });
      syncStoreFields(batch, seller, {
        status,
        ...(status === 'approved' ? { everApproved: true } : {}),
      });
      batch.set(doc(db, 'users', seller.ownerId, 'notifications', `notif-${Date.now()}`), {
        userId: seller.ownerId,
        title: status === 'approved' ? 'Account Approved to Sell' : `Account Status: ${status.toUpperCase()}`,
        body:
          status === 'approved'
            ? `Your partner account "${seller.storeName}" is approved.`
            : `Your partner account "${seller.storeName}" status is now ${status}.`,
        type: 'seller',
        link: '/seller',
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      await logAudit(`seller_${status}`, 'sellers', seller.id, `${seller.storeName} -> ${status}`, seller.status, status);
      showToast(`${seller.storeName} marked ${status}`);
      setReviewSeller((prev) => (prev?.id === seller.id ? { ...prev, status } : prev));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `sellers/${seller.id}`);
    }
  };

  const handleApproveSellerPendingChanges = async (seller: Seller) => {
    if (!canApprove || !seller.pending_data) return;
    const p = seller.pending_data;
    const ok = await confirmAction({
      title: 'Approve Pending Shop Changes?',
      message: `Publish "${String(p.storeName || seller.storeName)}" pending edits live right now?`,
      confirmLabel: 'Approve & Go Live',
    });
    if (!ok) return;
    try {
      const nextLive = { ...(seller.live_data || {}), ...p };
      const sellerPatch: Record<string, unknown> = {
        ...(typeof p.fullName === 'string' && p.fullName ? { fullName: p.fullName } : {}),
        ...(typeof p.storeName === 'string' && p.storeName ? { storeName: p.storeName } : {}),
        ...(typeof p.slug === 'string' && p.slug ? { slug: p.slug } : {}),
        ...(typeof p.phone === 'string' && p.phone ? { phone: p.phone } : {}),
        ...(typeof p.whatsapp === 'string' ? { whatsapp: p.whatsapp } : {}),
        ...(typeof p.location === 'string' && p.location ? { location: p.location } : {}),
        ...(typeof p.description === 'string' && p.description ? { description: p.description } : {}),
        ...(typeof p.payoutAccountMasked === 'string' && p.payoutAccountMasked
          ? { payoutAccountMasked: p.payoutAccountMasked }
          : {}),
        live_data: nextLive,
        pending_data: null,
        hasPendingChanges: false,
        pendingRejectionReason: '',
        everApproved: true,
        status: 'approved',
        updatedAt: serverTimestamp(),
      };
      const storePatch: Record<string, unknown> = {
        ...(typeof p.storeName === 'string' && p.storeName ? { storeName: p.storeName } : {}),
        ...(typeof p.slug === 'string' && p.slug ? { slug: p.slug } : {}),
        ...(typeof p.location === 'string' && p.location ? { location: p.location } : {}),
        ...(typeof p.description === 'string' && p.description ? { description: p.description } : {}),
        ...(typeof p.logoUrl === 'string' ? { logoUrl: p.logoUrl } : {}),
        ...(typeof p.bannerUrl === 'string' ? { bannerUrl: p.bannerUrl } : {}),
        live_data: nextLive,
        pending_data: null,
        hasPendingChanges: false,
        everApproved: true,
        status: 'approved',
      };
      const batch = writeBatch(db);
      batch.update(doc(db, 'sellers', seller.id), sellerPatch);
      syncStoreFields(batch, seller, storePatch);
      batch.set(doc(db, 'users', seller.ownerId, 'notifications', `notif-${Date.now()}`), {
        userId: seller.ownerId,
        title: 'Your changes are now live',
        body: `Your updates to "${String(p.storeName || seller.storeName)}" have been approved and are now live.`,
        type: 'seller',
        link: '/seller',
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      await logAudit('seller_pending_approved', 'sellers', seller.id, `Approved pending edits for ${seller.storeName}`);
      showToast('Changes approved and published live');
      setReviewSeller(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `sellers/${seller.id}`);
    }
  };

  const handleRejectSellerPendingChanges = async (seller: Seller) => {
    if (!canApprove) return;
    const reason = reviewNote.trim() || 'Requested edits did not meet marketplace guidelines.';
    const ok = await confirmAction({
      title: 'Reject Pending Shop Changes?',
      message: `Discard pending edits for "${seller.storeName}"? Their live shop will STAY APPROVED and unchanged.`,
      confirmLabel: 'Reject Changes',
      destructive: true,
    });
    if (!ok) return;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'sellers', seller.id), {
        pending_data: null,
        hasPendingChanges: false,
        pendingRejectionReason: reason.slice(0, 300),
        everApproved: true,
        status: 'approved',
        updatedAt: serverTimestamp(),
      });
      syncStoreFields(batch, seller, {
        pending_data: null,
        hasPendingChanges: false,
        everApproved: true,
        status: 'approved',
      });
      batch.set(doc(db, 'users', seller.ownerId, 'notifications', `notif-${Date.now()}`), {
        userId: seller.ownerId,
        title: 'Pending shop changes not approved',
        body: `Your recent edits were rejected: ${reason}. Your existing shop remains live.`,
        type: 'seller',
        link: '/seller',
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      await logAudit('seller_pending_rejected', 'sellers', seller.id, `Rejected pending edits: ${reason}`);
      showToast('Pending changes discarded — seller remains live');
      setReviewSeller(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `sellers/${seller.id}`);
    }
  };

  const handleVerificationDecision = async (
    seller: Seller,
    verified: boolean,
    verificationStatus: 'verified' | 'rejected' | 'unsubmitted'
  ) => {
    if (!canApprove) return;
    const ok = await confirmAction({
      title: verified ? 'Grant Verified Badge?' : 'Revoke Verified Badge?',
      message: `${verified ? 'Grant Verified badge to' : 'Revoke Verified badge from'} "${seller.storeName}"?`,
      confirmLabel: verified ? 'Grant Verified' : 'Revoke Verified',
      destructive: !verified,
    });
    if (!ok) return;
    const note = reviewNote.trim().slice(0, 280);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'sellers', seller.id), {
        verified,
        verificationStatus,
        ...(note ? { verificationNote: note } : {}),
        updatedAt: serverTimestamp(),
      });
      syncStoreFields(batch, seller, { verified });
      for (const p of products.filter((prod) => prod.sellerId === seller.id)) {
        batch.update(doc(db, 'products', p.id), { sellerVerified: verified, updatedAt: serverTimestamp() });
      }
      await batch.commit();
      await logAudit(`seller_verification_${verificationStatus}`, 'sellers', seller.id, `${seller.storeName} -> ${verificationStatus}`);
      showToast(`${seller.storeName} verification ${verificationStatus}`);
      setReviewSeller((prev) => (prev?.id === seller.id ? { ...prev, verified, verificationStatus } : prev));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sellers/${seller.id}`);
    }
  };

  const handleDocumentReviewDecision = async (
    seller: Seller,
    reviewStatus: Extract<DocumentReviewStatus, 'approved' | 'rejected'>
  ) => {
    if (!canApprove) return;
    const ok = await confirmAction({
      title: reviewStatus === 'approved' ? 'Approve KYC Documents?' : 'Reject KYC Documents?',
      message: `${reviewStatus === 'approved' ? 'Approve' : 'Reject'} submitted KYC documents for "${seller.storeName}"?`,
      confirmLabel: reviewStatus === 'approved' ? 'Approve Docs' : 'Reject Docs',
      destructive: reviewStatus === 'rejected',
    });
    if (!ok) return;
    const note = reviewNote.trim().slice(0, 280);
    try {
      await updateDoc(doc(db, 'sellers', seller.id), {
        documentReviewStatus: reviewStatus,
        ...(note ? { documentReviewNote: note } : {}),
        updatedAt: serverTimestamp(),
      });
      await logAudit(`seller_docs_${reviewStatus}`, 'sellers', seller.id, `${seller.storeName} documents ${reviewStatus}`);
      showToast(`Documents ${reviewStatus} for ${seller.storeName}`);
      setReviewSeller((prev) => (prev?.id === seller.id ? { ...prev, documentReviewStatus: reviewStatus } : prev));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sellers/${seller.id}`);
    }
  };

  const handleToggleOfficial = async (seller: Seller) => {
    if (!canApprove && !canEdit) return;
    const nextOfficial = !seller.isOfficial;
    const ok = await confirmAction({
      title: nextOfficial ? 'Mark Seller Official?' : 'Remove Official Badge?',
      message: `${nextOfficial ? 'Grant Official Partner badge to' : 'Remove Official Partner badge from'} "${seller.storeName}"?`,
      confirmLabel: nextOfficial ? 'Mark Official' : 'Remove Official',
      destructive: !nextOfficial,
    });
    if (!ok) return;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'sellers', seller.id), { isOfficial: nextOfficial, updatedAt: serverTimestamp() });
      syncStoreFields(batch, seller, { isOfficial: nextOfficial });
      await batch.commit();
      await logAudit('seller_official_toggle', 'sellers', seller.id, `${seller.storeName} isOfficial=${nextOfficial}`);
      showToast(`${seller.storeName} ${nextOfficial ? 'marked Official' : 'removed Official badge'}`);
      setReviewSeller((prev) => (prev?.id === seller.id ? { ...prev, isOfficial: nextOfficial } : prev));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sellers/${seller.id}`);
    }
  };

  const openEdit = (s: Seller) => {
    setEditingSeller(s);
    setEditForm({
      accountType: s.accountType || 'seller',
      fullName: s.fullName,
      storeName: s.storeName,
      email: s.email,
      phone: s.phone,
      location: s.location,
      description: s.description,
      commissionRate: String(s.commissionRate ?? defaultCommissionRate),
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSeller || !canEdit) return;
    const ok = await confirmAction({
      title: 'Save Seller Changes?',
      message: `Save updated profile and commission settings for "${editForm.storeName.trim()}"?`,
      confirmLabel: 'Save Changes',
    });
    if (!ok) return;
    const rate = Number(editForm.commissionRate);
    const cleanSlug = slugify(editForm.storeName) || editingSeller.slug;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'sellers', editingSeller.id), {
        accountType: editForm.accountType,
        fullName: editForm.fullName.trim(),
        storeName: editForm.storeName.trim(),
        slug: cleanSlug,
        email: editForm.email.trim(),
        phone: editForm.phone.trim(),
        location: editForm.location.trim(),
        description: editForm.description.trim(),
        commissionRate: Number.isFinite(rate) ? rate : defaultCommissionRate,
        updatedAt: serverTimestamp(),
      });
      syncStoreFields(batch, editingSeller, {
        accountType: editForm.accountType,
        storeName: editForm.storeName.trim(),
        slug: cleanSlug,
        location: editForm.location.trim(),
        description: editForm.description.trim(),
        commissionRate: Number.isFinite(rate) ? rate : defaultCommissionRate,
      });
      await batch.commit();
      await logAudit('seller_edited', 'sellers', editingSeller.id, `Updated details for ${editForm.storeName.trim()}`);
      showToast(`Saved changes to ${editForm.storeName.trim()}`);
      setEditingSeller(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sellers/${editingSeller.id}`);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canDelete) return;
    setDeleting(true);
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'sellers', deleteTarget.id));
      if (stores.some((st) => st.id === deleteTarget.id)) {
        batch.delete(doc(db, 'stores', deleteTarget.id));
      }
      await batch.commit();
      await logAudit('seller_deleted', 'sellers', deleteTarget.id, `Deleted seller ${deleteTarget.storeName}`);
      showToast(`Deleted ${deleteTarget.storeName}`, 'info');
      setDeleteTarget(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `sellers/${deleteTarget.id}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleBulk = async (actionKey: string, selectedRows: Seller[]) => {
    if (!canApprove) return;
    const status = actionKey === 'approve' ? 'approved' : 'suspended';
    const ok = await confirmAction({
      title: `${status === 'approved' ? 'Approve' : 'Suspend'} Selected Sellers?`,
      message: `Update ${selectedRows.length} selected seller(s) to "${status}"?`,
      confirmLabel: status === 'approved' ? 'Approve Selected' : 'Suspend Selected',
      destructive: status === 'suspended',
    });
    if (!ok) return;
    const batch = writeBatch(db);
    for (const s of selectedRows) {
      batch.update(doc(db, 'sellers', s.id), { status, updatedAt: serverTimestamp() });
      syncStoreFields(batch, s, { status });
    }
    await batch.commit();
    await logAudit(`sellers_bulk_${status}`, 'sellers', 'bulk', `Updated ${selectedRows.length} seller(s) -> ${status}`);
    showToast(`Marked ${selectedRows.length} seller(s) as ${status}`);
  };

  return (
    <div className="space-y-4">
      <WpPageHeader
        title="Sellers & KYC Verification"
        description="Inspect KYC documents, approve vendor accounts, manage verification badges, and set commission rates."
      />

      <WpDataTable
        rows={filteredSellers}
        getRowId={(s) => s.id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search store, owner, location..."
        filters={[
          {
            key: 'type',
            label: 'Filter by type',
            value: typeFilter,
            onChange: (v) => setTypeFilter(v as typeof typeFilter),
            options: [
              { value: 'all', label: 'All Types' },
              { value: 'seller', label: 'Sellers' },
              { value: 'company', label: 'Companies' },
              { value: 'brand', label: 'Brands' },
            ],
          },
          {
            key: 'docs',
            label: 'Filter by docs',
            value: docFilter,
            onChange: (v) => setDocFilter(v as typeof docFilter),
            options: [
              { value: 'all', label: 'All Docs' },
              { value: 'awaiting_review', label: 'Docs Awaiting Review' },
              { value: 'approved', label: 'Docs Approved' },
              { value: 'rejected', label: 'Docs Rejected' },
            ],
          },
          {
            key: 'status',
            label: 'Filter by status',
            value: statusFilter,
            onChange: (v) => setStatusFilter(v as typeof statusFilter),
            options: [
              { value: 'all', label: 'All Statuses' },
              { value: 'approved_with_pending_changes', label: 'Changes Pending (Live)' },
              { value: 'pending', label: 'Pending First Approval' },
              { value: 'under_review', label: 'Under Review' },
              { value: 'approved', label: 'Approved' },
              { value: 'rejected', label: 'Rejected' },
              { value: 'suspended', label: 'Suspended' },
            ],
          },
        ]}
        bulkActions={
          canApprove
            ? [
                { key: 'approve', label: 'Approve Selected' },
                { key: 'suspend', label: 'Suspend Selected', destructive: true },
              ]
            : []
        }
        onBulkAction={handleBulk}
        columns={[
          {
            key: 'store',
            label: 'Store & Owner',
            sortValue: (s) => s.storeName,
            render: (s) => (
              <div>
                <div className="font-semibold text-[#1D2327] dark:text-white">{s.storeName}</div>
                <div className="text-[12px] text-[#646970] dark:text-[#A0A5AA]">
                  {s.fullName} · {s.location}
                </div>
              </div>
            ),
          },
          {
            key: 'type',
            label: 'Type',
            sortValue: (s) => s.accountType || 'seller',
            render: (s) => <span className="capitalize">{s.accountType || 'seller'}</span>,
          },
          {
            key: 'verification',
            label: 'Verification / Docs',
            render: (s) => (
              <div className="text-[12px]">
                <span className={s.verified ? 'text-[#15803D] dark:text-[#1DB954] font-semibold' : 'text-[#646970] dark:text-[#A0A5AA]'}>
                  {s.verified ? 'Verified' : s.verificationStatus === 'awaiting_verification' ? 'Awaiting Check' : 'Unverified'}
                </span>
                {s.isOfficial ? ' · Official' : ''}
                {s.documentReviewStatus && s.documentReviewStatus !== 'none' ? (
                  <div className="text-[11px] text-[#646970] dark:text-[#A0A5AA] capitalize">
                    Docs: {s.documentReviewStatus.replace(/_/g, ' ')}
                  </div>
                ) : null}
              </div>
            ),
          },
          {
            key: 'commission',
            label: 'Commission',
            align: 'right',
            sortValue: (s) => s.commissionRate ?? defaultCommissionRate,
            render: (s) => <span>{s.commissionRate ?? defaultCommissionRate}%</span>,
          },
          {
            key: 'status',
            label: 'Status',
            sortValue: (s) => s.status,
            render: (s) => <WpStatusText status={s.status} />,
          },
        ]}
        renderRowActions={(s) => (
          <>
            <button
              type="button"
              onClick={() => {
                setReviewSeller(s);
                setReviewNote('');
                setRateDraft(String(s.commissionRate ?? defaultCommissionRate));
              }}
              className="text-[#15803D] dark:text-[#1DB954] hover:underline font-medium cursor-pointer"
            >
              Review KYC
            </button>
            {canEdit && (
              <button type="button" onClick={() => openEdit(s)} className="text-[#1D2327] dark:text-white hover:underline font-medium cursor-pointer">
                Edit
              </button>
            )}
            {canApprove && s.status !== 'approved' && (
              <button type="button" onClick={() => handleSellerDecision(s, 'approved')} className="text-[#15803D] dark:text-[#1DB954] hover:underline font-medium cursor-pointer">
                Approve
              </button>
            )}
            {canApprove && s.status === 'approved' && (
              <button type="button" onClick={() => handleSellerDecision(s, 'suspended')} className="text-amber-700 dark:text-amber-400 hover:underline font-medium cursor-pointer">
                Suspend
              </button>
            )}
            {canDelete && (
              <button type="button" onClick={() => setDeleteTarget(s)} className="text-red-600 dark:text-red-400 hover:underline font-medium cursor-pointer">
                Delete
              </button>
            )}
          </>
        )}
      />

      {/* Review KYC & Documents Modal */}
      <WpDetailModal
        open={Boolean(reviewSeller)}
        title={reviewSeller ? `Seller Review: ${reviewSeller.storeName}` : 'Seller Review'}
        subtitle={reviewSeller ? `${reviewSeller.fullName} · ${maskEmail(reviewSeller.email)} · ${maskPhone(reviewSeller.phone)}` : undefined}
        onClose={() => setReviewSeller(null)}
        maxWidthClass="max-w-3xl"
      >
        {reviewSeller && (
          <div className="space-y-4">
            <div className="p-3 bg-[#F6F7F7] dark:bg-[#242424] border border-[#C3C4C7] dark:border-white/10 rounded-[4px] space-y-2">
              <AccountBadges
                accountType={reviewSeller.accountType || 'seller'}
                status={reviewSeller.status}
                verified={Boolean(reviewSeller.verified)}
                isOfficial={Boolean(reviewSeller.isOfficial)}
                documentReviewStatus={reviewSeller.documentReviewStatus}
                verificationStatus={reviewSeller.verificationStatus}
              />
              <p className="text-[12.5px] text-[#50575E] dark:text-[#B3B3B3]">
                ID / Reg Ref: <span className="font-mono">{maskNationalId(reviewSeller.idDocumentRef)}</span> · Location: {reviewSeller.location}
              </p>
              <p className="text-[12.5px] text-[#1D2327] dark:text-white">{reviewSeller.description}</p>
            </div>

            {reviewSeller.hasPendingChanges && reviewSeller.pending_data && (() => {
              const diffRows = computeSellerDiff(
                (reviewSeller.live_data as Record<string, unknown>) || (reviewSeller as unknown as Record<string, unknown>),
                reviewSeller.pending_data
              );
              return (
                <div className="p-3 bg-amber-50/70 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 rounded-[6px] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-[13px] font-bold text-amber-900 dark:text-amber-200">
                      Pending Profile / Shop Changes (Shop Remains Live)
                    </h4>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-[#15803D] text-[10.5px] font-bold">
                      Old Version Live
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[12px] border-collapse">
                      <thead>
                        <tr className="border-b border-amber-200 dark:border-amber-500/20 text-left">
                          <th className="py-1.5 pr-2 font-bold">Field</th>
                          <th className="py-1.5 px-2 font-bold text-slate-600 dark:text-[#B3B3B3]">Old Live Value</th>
                          <th className="py-1.5 pl-2 font-bold text-[#15803D] dark:text-[#4ADE80]">New Pending Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-amber-200/70 dark:divide-amber-500/15">
                        {diffRows.map((row) => (
                          <tr key={row.key}>
                            <td className="py-1.5 pr-2 font-semibold whitespace-nowrap">{row.label}</td>
                            <td className="py-1.5 px-2 text-slate-600 dark:text-[#B3B3B3]">
                              {row.isImage && row.oldValue !== '—' ? (
                                <img src={row.oldValue} alt={`Old ${row.label}`} className="w-10 h-10 object-cover rounded border" />
                              ) : (
                                row.oldValue
                              )}
                            </td>
                            <td className="py-1.5 pl-2 font-semibold text-[#15803D] dark:text-[#4ADE80]">
                              {row.isImage && row.newValue !== '—' ? (
                                <img src={row.newValue} alt={`New ${row.label}`} className="w-10 h-10 object-cover rounded border border-emerald-400" />
                              ) : (
                                row.newValue
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {canApprove && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleApproveSellerPendingChanges(reviewSeller)}
                        className="h-[32px] px-3.5 bg-[#00C853] hover:bg-[#00B248] text-white font-bold rounded-[4px] text-[12px] cursor-pointer"
                      >
                        Approve Changes (Go Live)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRejectSellerPendingChanges(reviewSeller)}
                        className="h-[32px] px-3 border border-red-400 text-red-700 dark:text-red-300 font-semibold rounded-[4px] text-[12px] cursor-pointer"
                      >
                        Reject Changes (Keep Live)
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

            {canEdit && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[12.5px] font-semibold">Commission %:</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step="0.5"
                  value={rateDraft}
                  onChange={(e) => setRateDraft(e.target.value)}
                  className="w-20 h-[32px] px-2 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] bg-white dark:bg-[#1E1E1E] tabular-nums"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const rate = Number(rateDraft);
                    if (!Number.isFinite(rate) || rate < 0 || rate > 50) return;
                    const ok = await confirmAction({
                      title: 'Update Commission Rate?',
                      message: `Set commission rate for "${reviewSeller.storeName}" to ${rate}%?`,
                      confirmLabel: 'Save Rate',
                    });
                    if (!ok) return;
                    const batch = writeBatch(db);
                    batch.update(doc(db, 'sellers', reviewSeller.id), { commissionRate: rate, updatedAt: serverTimestamp() });
                    syncStoreFields(batch, reviewSeller, { commissionRate: rate });
                    await batch.commit();
                    await logAudit('seller_commission_rate', 'sellers', reviewSeller.id, `Commission rate set to ${rate}%`);
                    showToast(`${reviewSeller.storeName} commission set to ${rate}%`);
                  }}
                  className="h-[32px] px-3 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] font-medium cursor-pointer"
                >
                  Save Rate
                </button>
              </div>
            )}

            <div className="p-3 border border-[#C3C4C7] dark:border-white/10 rounded-[4px] space-y-2">
              <DocumentsGallery
                title="Application & Official Documents / Photos"
                documentUrl={reviewSeller.documentUrl}
                documentUrls={reviewSeller.documentUrls}
                photoUrl={reviewSeller.photoUrl}
                photoUrls={reviewSeller.photoUrls}
                compact
              />
              {canApprove && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleDocumentReviewDecision(reviewSeller, 'approved')}
                    className="h-[30px] px-3 bg-[#1DB954]/15 text-[#15803D] dark:text-[#1DB954] rounded-[4px] text-[12px] font-semibold cursor-pointer"
                  >
                    Approve Docs
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDocumentReviewDecision(reviewSeller, 'rejected')}
                    className="h-[30px] px-3 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[4px] text-[12px] cursor-pointer"
                  >
                    Reject Docs
                  </button>
                </div>
              )}
            </div>

            {(Boolean(reviewSeller.verificationDocUrls?.length || reviewSeller.verificationPhotoUrls?.length) ||
              reviewSeller.verificationStatus === 'awaiting_verification') && (
              <div className="p-3 border border-sky-200 dark:border-sky-500/20 rounded-[4px] space-y-2">
                <DocumentsGallery
                  title="Badge Verification Supporting Documents"
                  documentUrls={reviewSeller.verificationDocUrls}
                  photoUrls={reviewSeller.verificationPhotoUrls}
                  compact
                />
              </div>
            )}

            {canApprove && (
              <div className="space-y-2.5 pt-2 border-t border-[#EAEAEA] dark:border-white/10">
                <input
                  type="text"
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Optional admin note or rejection reason..."
                  className={wpInput}
                />
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => handleSellerDecision(reviewSeller, 'approved')} className="h-[34px] px-3.5 bg-[#1DB954] text-[#051B0C] font-bold rounded-[4px] text-[12.5px] cursor-pointer">
                    Approve Selling
                  </button>
                  <button type="button" onClick={() => handleSellerDecision(reviewSeller, 'under_review')} className="h-[34px] px-3 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] text-[12.5px] cursor-pointer">
                    Under Review
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleVerificationDecision(
                        reviewSeller,
                        !reviewSeller.verified,
                        !reviewSeller.verified ? 'verified' : 'unsubmitted'
                      )
                    }
                    className="h-[34px] px-3 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] text-[12.5px] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{reviewSeller.verified ? 'Revoke Verified' : 'Grant Verified'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleOfficial(reviewSeller)}
                    className="h-[34px] px-3 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] text-[12.5px] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Award className="w-3.5 h-3.5" />
                    <span>{reviewSeller.isOfficial ? 'Remove Official' : 'Mark Official'}</span>
                  </button>
                  <button type="button" onClick={() => handleSellerDecision(reviewSeller, 'rejected')} className="h-[34px] px-3 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[4px] text-[12.5px] cursor-pointer">
                    Reject
                  </button>
                  <button type="button" onClick={() => handleSellerDecision(reviewSeller, 'suspended')} className="h-[34px] px-3 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[4px] text-[12.5px] cursor-pointer">
                    Suspend
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </WpDetailModal>

      {/* Edit Seller Modal */}
      <WpDetailModal
        open={Boolean(editingSeller)}
        title={`Edit Partner: ${editingSeller?.storeName || ''}`}
        onClose={() => setEditingSeller(null)}
      >
        <form onSubmit={handleSaveEdit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={wpLabel}>Account Type</label>
              <select value={editForm.accountType} onChange={(e) => setEditForm((p) => ({ ...p, accountType: e.target.value as SellerAccountType }))} className={wpInput}>
                <option value="seller">Seller</option>
                <option value="company">Company / Business</option>
                <option value="brand">Official Brand</option>
              </select>
            </div>
            <div>
              <label className={wpLabel}>Store / Business Name</label>
              <input type="text" required value={editForm.storeName} onChange={(e) => setEditForm((p) => ({ ...p, storeName: e.target.value }))} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>Owner Full Name</label>
              <input type="text" required value={editForm.fullName} onChange={(e) => setEditForm((p) => ({ ...p, fullName: e.target.value }))} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>Email</label>
              <input type="email" required value={editForm.email} onChange={(e) => setEditForm((p) => ({ ...p, email: e.target.value }))} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>Phone</label>
              <input type="tel" required value={editForm.phone} onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>Location</label>
              <input type="text" required value={editForm.location} onChange={(e) => setEditForm((p) => ({ ...p, location: e.target.value }))} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>Commission %</label>
              <input type="number" min={0} max={50} step="0.5" value={editForm.commissionRate} onChange={(e) => setEditForm((p) => ({ ...p, commissionRate: e.target.value }))} className={wpInput} />
            </div>
          </div>
          <div>
            <label className={wpLabel}>Business Description</label>
            <textarea rows={3} required value={editForm.description} onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))} className={wpTextarea} />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#EAEAEA] dark:border-white/10">
            <button type="button" onClick={() => setEditingSeller(null)} className="h-[34px] px-3.5 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] cursor-pointer">
              Cancel
            </button>
            <button type="submit" className="h-[34px] px-4 bg-[#1DB954] text-[#051B0C] font-bold rounded-[4px] cursor-pointer">
              Save Changes
            </button>
          </div>
        </form>
      </WpDetailModal>

      <WpConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete seller ${deleteTarget?.storeName || ''}?`}
        message="This deletes the seller profile and matching storefront record."
        confirmLabel="Delete Seller"
        destructive
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}

// ============================================================================
// 3. STORES PAGE
// ============================================================================
interface WpStoresPageProps {
  stores: Store[];
  sellers: Seller[];
  users: UserProfile[];
  defaultCommissionRate: number;
  canCreate: boolean;
  canEdit: boolean;
  canApprove: boolean;
  canDelete: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function WpStoresPage({
  stores,
  sellers,
  users,
  defaultCommissionRate,
  canCreate,
  canEdit,
  canApprove,
  canDelete,
  logAudit,
  showToast,
}: WpStoresPageProps) {
  const { confirmAction } = useConfirmAction();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | Store['status']>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | SellerAccountType>('all');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [storeName, setStoreName] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [accountType, setAccountType] = useState<SellerAccountType>('seller');
  const [location, setLocation] = useState('Nairobi CBD');
  const [description, setDescription] = useState('');
  const [commRate, setCommRate] = useState(String(defaultCommissionRate));
  const [createOfficial, setCreateOfficial] = useState(false);

  const [editingStore, setEditingStore] = useState<Store | null>(null);
  const [editName, setEditName] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editAccountType, setEditAccountType] = useState<SellerAccountType>('seller');
  const [editCommRate, setEditCommRate] = useState(String(defaultCommissionRate));
  const [editStatus, setEditStatus] = useState<Store['status']>('approved');
  const [editVerified, setEditVerified] = useState(false);
  const [editOfficial, setEditOfficial] = useState(false);
  const [transferOwnerId, setTransferOwnerId] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<Store | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filteredStores = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stores.filter((st) => {
      if (statusFilter !== 'all' && st.status !== statusFilter) return false;
      const acct = st.accountType || 'seller';
      if (typeFilter !== 'all' && acct !== typeFilter) return false;
      if (q && !`${st.storeName} ${st.slug} ${st.location} ${st.ownerId}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [stores, search, statusFilter, typeFilter]);

  const handleCreateStore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreate) return;
    const ok = await confirmAction({
      title: 'Create New Storefront?',
      message: `Create storefront "${storeName.trim()}" in ${location.trim()}?`,
      confirmLabel: 'Create Store',
    });
    if (!ok) return;
    const targetOwner = users.find((u) => u.uid === ownerId);
    const id = ownerId || `store-${slugify(storeName)}-${Date.now().toString().slice(-4)}`;
    const slug = slugify(storeName) || id;

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'stores', id), {
        ownerId: ownerId || id,
        accountType,
        storeName: storeName.trim(),
        slug,
        description: description.trim(),
        location: location.trim(),
        status: 'approved',
        verified: false,
        isOfficial: createOfficial,
        commissionRate: Number(commRate),
        ratingAvg: 5,
        totalSalesKES: 0,
        isDemo: false,
        updatedAt: serverTimestamp(),
      });
      if (targetOwner) {
        batch.set(
          doc(db, 'sellers', id),
          {
            ownerId: targetOwner.uid,
            accountType,
            fullName: targetOwner.displayName || storeName.trim(),
            storeName: storeName.trim(),
            slug,
            email: targetOwner.email,
            phone: targetOwner.phone || '0700000000',
            description: description.trim(),
            location: location.trim(),
            idDocumentRef: 'ADMIN-CREATED',
            payoutMethod: 'mpesa',
            payoutAccountMasked: 'Pending M-Pesa',
            agreedPolicy: true,
            status: 'approved',
            verified: false,
            isOfficial: createOfficial,
            verificationStatus: 'unsubmitted',
            documentReviewStatus: 'none',
            commissionRate: Number(commRate),
            ratingAvg: 5,
            totalSalesKES: 0,
            isDemo: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }
      await batch.commit();
      await logAudit('store_created', 'stores', id, `Created store "${storeName.trim()}"`);
      setStoreName('');
      setDescription('');
      setCreateOfficial(false);
      setShowCreateModal(false);
      showToast(`Store "${storeName.trim()}" created`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `stores/${id}`);
    }
  };

  const openEditStore = (st: Store) => {
    setEditingStore(st);
    setEditName(st.storeName);
    setEditLocation(st.location);
    setEditDescription(st.description);
    setEditAccountType(st.accountType || 'seller');
    setEditCommRate(String(st.commissionRate ?? defaultCommissionRate));
    setEditStatus(st.status);
    setEditVerified(Boolean(st.verified));
    setEditOfficial(Boolean(st.isOfficial));
    setTransferOwnerId(st.ownerId);
  };

  const handleSaveStoreEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStore || !canEdit) return;
    const ok = await confirmAction({
      title: 'Save Storefront Changes?',
      message: `Save changes to "${editName.trim()}" (status: ${editStatus})?`,
      confirmLabel: 'Save Changes',
    });
    if (!ok) return;
    const rate = Number(editCommRate);
    const cleanSlug = slugify(editName) || editingStore.slug;
    const nextOwnerUser = users.find((u) => u.uid === transferOwnerId);
    try {
      const batch = writeBatch(db);
      batch.set(
        doc(db, 'stores', editingStore.id),
        {
          storeName: editName.trim(),
          slug: cleanSlug,
          location: editLocation.trim(),
          description: editDescription.trim(),
          accountType: editAccountType,
          commissionRate: Number.isFinite(rate) ? rate : defaultCommissionRate,
          status: editStatus,
          verified: editVerified,
          isOfficial: editOfficial,
          ownerId: transferOwnerId || editingStore.ownerId,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      if (sellers.some((s) => s.id === editingStore.id)) {
        batch.update(doc(db, 'sellers', editingStore.id), {
          storeName: editName.trim(),
          slug: cleanSlug,
          location: editLocation.trim(),
          description: editDescription.trim(),
          accountType: editAccountType,
          commissionRate: Number.isFinite(rate) ? rate : defaultCommissionRate,
          status: editStatus,
          verified: editVerified,
          isOfficial: editOfficial,
          ownerId: transferOwnerId || editingStore.ownerId,
          ...(nextOwnerUser?.email ? { email: nextOwnerUser.email } : {}),
          verificationStatus: editVerified ? 'verified' : 'unsubmitted',
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await logAudit('store_updated', 'stores', editingStore.id, `Updated store "${editName.trim()}"`);
      showToast(`Updated ${editName.trim()}`);
      setEditingStore(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `stores/${editingStore.id}`);
    }
  };

  const handleStatusChange = async (st: Store, status: Store['status']) => {
    const ok = await confirmAction({
      title: status === 'approved' ? 'Approve Storefront?' : `Mark Store "${status}"?`,
      message: `Update "${st.storeName}" storefront status to "${status}"?`,
      confirmLabel: status === 'approved' ? 'Approve Store' : 'Confirm Status',
      destructive: status === 'suspended' || status === 'rejected',
    });
    if (!ok) return;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'stores', st.id), { status, updatedAt: serverTimestamp() }, { merge: true });
      if (sellers.some((s) => s.id === st.id)) {
        batch.update(doc(db, 'sellers', st.id), { status, updatedAt: serverTimestamp() });
      }
      await batch.commit();
      await logAudit(`store_${status}`, 'stores', st.id, `${st.storeName} -> ${status}`);
      showToast(`${st.storeName} marked ${status}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `stores/${st.id}`);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canDelete) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'stores', deleteTarget.id));
      await logAudit('store_deleted', 'stores', deleteTarget.id, `Deleted store "${deleteTarget.storeName}"`);
      showToast(`Deleted store ${deleteTarget.storeName}`, 'info');
      setDeleteTarget(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `stores/${deleteTarget.id}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleBulk = async (actionKey: string, selectedRows: Store[]) => {
    if (!canApprove) return;
    const status = actionKey === 'approve' ? 'approved' : 'suspended';
    const ok = await confirmAction({
      title: `${status === 'approved' ? 'Approve' : 'Suspend'} Selected Stores?`,
      message: `Update ${selectedRows.length} selected storefront(s) to "${status}"?`,
      confirmLabel: status === 'approved' ? 'Approve Selected' : 'Suspend Selected',
      destructive: status === 'suspended',
    });
    if (!ok) return;
    const batch = writeBatch(db);
    for (const st of selectedRows) {
      batch.set(doc(db, 'stores', st.id), { status, updatedAt: serverTimestamp() }, { merge: true });
      if (sellers.some((s) => s.id === st.id)) {
        batch.update(doc(db, 'sellers', st.id), { status, updatedAt: serverTimestamp() });
      }
    }
    await batch.commit();
    await logAudit(`stores_bulk_${status}`, 'stores', 'bulk', `Updated ${selectedRows.length} store(s)`);
    showToast(`Updated ${selectedRows.length} storefront(s)`);
  };

  return (
    <div className="space-y-4">
      <WpPageHeader
        title="Stores & Ownership"
        description="Manage merchant storefronts, official & verified flags, commission rates, and ownership."
        primaryActionLabel={canCreate ? '+ Add Store' : undefined}
        onPrimaryAction={() => setShowCreateModal(true)}
      />

      <WpDataTable
        rows={filteredStores}
        getRowId={(st) => st.id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search store name, slug, location..."
        filters={[
          {
            key: 'type',
            label: 'Filter by type',
            value: typeFilter,
            onChange: (v) => setTypeFilter(v as typeof typeFilter),
            options: [
              { value: 'all', label: 'All Types' },
              { value: 'seller', label: 'Sellers' },
              { value: 'company', label: 'Companies' },
              { value: 'brand', label: 'Brands' },
            ],
          },
          {
            key: 'status',
            label: 'Filter by status',
            value: statusFilter,
            onChange: (v) => setStatusFilter(v as typeof statusFilter),
            options: [
              { value: 'all', label: 'All Statuses' },
              { value: 'pending', label: 'Pending' },
              { value: 'under_review', label: 'Under Review' },
              { value: 'approved', label: 'Approved' },
              { value: 'rejected', label: 'Rejected' },
              { value: 'suspended', label: 'Suspended' },
            ],
          },
        ]}
        bulkActions={
          canApprove
            ? [
                { key: 'approve', label: 'Approve Selected' },
                { key: 'suspend', label: 'Suspend Selected', destructive: true },
              ]
            : []
        }
        onBulkAction={handleBulk}
        columns={[
          {
            key: 'storeName',
            label: 'Store',
            sortValue: (st) => st.storeName,
            render: (st) => (
              <div>
                <div className="font-semibold text-[#1D2327] dark:text-white">{st.storeName}</div>
                <div className="text-[12px] text-[#646970] dark:text-[#A0A5AA]">
                  {st.location} · Owner <span className="font-mono">{st.ownerId.slice(0, 8)}</span>
                </div>
              </div>
            ),
          },
          {
            key: 'type',
            label: 'Type',
            sortValue: (st) => st.accountType || 'seller',
            render: (st) => (
              <span className="capitalize">
                {st.accountType || 'seller'}
                {st.verified ? ' · Verified' : ''}
                {st.isOfficial ? ' · Official' : ''}
              </span>
            ),
          },
          {
            key: 'commission',
            label: 'Commission',
            align: 'right',
            sortValue: (st) => st.commissionRate ?? defaultCommissionRate,
            render: (st) => <span>{st.commissionRate ?? defaultCommissionRate}%</span>,
          },
          {
            key: 'status',
            label: 'Status',
            sortValue: (st) => st.status,
            render: (st) => <WpStatusText status={st.status} />,
          },
        ]}
        renderRowActions={(st) => (
          <>
            {canEdit && (
              <button type="button" onClick={() => openEditStore(st)} className="text-[#1D2327] dark:text-white hover:underline font-medium cursor-pointer">
                Edit
              </button>
            )}
            {canApprove && st.status !== 'approved' && (
              <button type="button" onClick={() => handleStatusChange(st, 'approved')} className="text-[#15803D] dark:text-[#1DB954] hover:underline font-medium cursor-pointer">
                Approve
              </button>
            )}
            {canApprove && st.status === 'approved' && (
              <button type="button" onClick={() => handleStatusChange(st, 'suspended')} className="text-amber-700 dark:text-amber-400 hover:underline font-medium cursor-pointer">
                Suspend
              </button>
            )}
            {canDelete && (
              <button type="button" onClick={() => setDeleteTarget(st)} className="text-red-600 dark:text-red-400 hover:underline font-medium cursor-pointer">
                Delete
              </button>
            )}
          </>
        )}
      />

      {/* Create Store Modal */}
      <WpDetailModal open={showCreateModal} title="Add New Storefront" onClose={() => setShowCreateModal(false)}>
        <form onSubmit={handleCreateStore} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={wpLabel}>Store Name</label>
              <input type="text" required value={storeName} onChange={(e) => setStoreName(e.target.value)} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>Account Type</label>
              <select value={accountType} onChange={(e) => setAccountType(e.target.value as SellerAccountType)} className={wpInput}>
                <option value="seller">Seller Account</option>
                <option value="company">Company / Business</option>
                <option value="brand">Official Brand</option>
              </select>
            </div>
            <div>
              <label className={wpLabel}>Store Owner</label>
              <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)} className={wpInput}>
                <option value="">Select Store Owner</option>
                {users.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName} ({maskEmail(u.email)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={wpLabel}>Location</label>
              <input type="text" required value={location} onChange={(e) => setLocation(e.target.value)} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>Commission %</label>
              <input type="number" min={0} max={50} value={commRate} onChange={(e) => setCommRate(e.target.value)} className={wpInput} />
            </div>
            <div className="flex items-end pb-1.5">
              <label className="inline-flex items-center gap-2 text-[12.5px] cursor-pointer">
                <input type="checkbox" checked={createOfficial} onChange={(e) => setCreateOfficial(e.target.checked)} className="accent-[#1DB954]" />
                <span>Mark as Official Partner</span>
              </label>
            </div>
          </div>
          <div>
            <label className={wpLabel}>Store Description</label>
            <textarea rows={2} required value={description} onChange={(e) => setDescription(e.target.value)} className={wpTextarea} />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#EAEAEA] dark:border-white/10">
            <button type="button" onClick={() => setShowCreateModal(false)} className="h-[34px] px-3.5 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] cursor-pointer">
              Cancel
            </button>
            <button type="submit" className="h-[34px] px-4 bg-[#1DB954] text-[#051B0C] font-bold rounded-[4px] cursor-pointer">
              Create Store
            </button>
          </div>
        </form>
      </WpDetailModal>

      {/* Edit Store Modal */}
      <WpDetailModal open={Boolean(editingStore)} title={`Edit Store: ${editingStore?.storeName || ''}`} onClose={() => setEditingStore(null)}>
        <form onSubmit={handleSaveStoreEdit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={wpLabel}>Store Name</label>
              <input type="text" required value={editName} onChange={(e) => setEditName(e.target.value)} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>Location</label>
              <input type="text" required value={editLocation} onChange={(e) => setEditLocation(e.target.value)} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>Account Type</label>
              <select value={editAccountType} onChange={(e) => setEditAccountType(e.target.value as SellerAccountType)} className={wpInput}>
                <option value="seller">Seller</option>
                <option value="company">Company</option>
                <option value="brand">Brand</option>
              </select>
            </div>
            <div>
              <label className={wpLabel}>Commission %</label>
              <input type="number" min={0} max={50} step="0.5" value={editCommRate} onChange={(e) => setEditCommRate(e.target.value)} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>Status</label>
              <select value={editStatus} onChange={(e) => setEditStatus(e.target.value as Store['status'])} className={wpInput}>
                <option value="pending">Pending</option>
                <option value="under_review">Under Review</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
            <div>
              <label className={wpLabel}>Transfer Ownership</label>
              <select value={transferOwnerId} onChange={(e) => setTransferOwnerId(e.target.value)} className={wpInput}>
                <option value={editingStore?.ownerId || ''}>Keep Current Owner</option>
                {users.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName} ({maskEmail(u.email)})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex gap-4">
            <label className="inline-flex items-center gap-1.5 text-[12.5px] cursor-pointer">
              <input type="checkbox" checked={editVerified} onChange={(e) => setEditVerified(e.target.checked)} className="accent-[#1DB954]" />
              <span>Verified</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-[12.5px] cursor-pointer">
              <input type="checkbox" checked={editOfficial} onChange={(e) => setEditOfficial(e.target.checked)} className="accent-[#1DB954]" />
              <span>Official Partner</span>
            </label>
          </div>
          <div>
            <label className={wpLabel}>Description</label>
            <textarea rows={2} required value={editDescription} onChange={(e) => setEditDescription(e.target.value)} className={wpTextarea} />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#EAEAEA] dark:border-white/10">
            <button type="button" onClick={() => setEditingStore(null)} className="h-[34px] px-3.5 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] cursor-pointer">
              Cancel
            </button>
            <button type="submit" className="h-[34px] px-4 bg-[#1DB954] text-[#051B0C] font-bold rounded-[4px] cursor-pointer">
              Save Changes
            </button>
          </div>
        </form>
      </WpDetailModal>

      <WpConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete store "${deleteTarget?.storeName || ''}"?`}
        message="This permanently removes the storefront record from Firestore."
        confirmLabel="Delete Store"
        destructive
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}

// ============================================================================
// 4. PRODUCTS PAGE (WORDPRESS TABLE + ADD/EDIT MODAL)
// ============================================================================
const HANDLING_TAG_OPTIONS: Array<{ value: HandlingTag; label: string }> = [
  { value: 'bulky', label: 'Bulky' },
  { value: 'fragile', label: 'Fragile' },
  { value: 'heavy', label: 'Heavy' },
  { value: 'oversized', label: 'Oversized' },
  { value: 'perishable', label: 'Perishable' },
  { value: 'liquid', label: 'Liquid' },
];

interface WpProductsPageProps {
  products: Product[];
  categories: Category[];
  brands: Brand[];
  sellers: Seller[];
  stores: Store[];
  actorUid: string;
  canCreate: boolean;
  canEdit: boolean;
  canApprove: boolean;
  canDelete: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function WpProductsPage({
  products,
  categories,
  brands,
  sellers,
  stores,
  actorUid,
  canCreate,
  canEdit,
  canApprove,
  canDelete,
  logAudit,
  showToast,
}: WpProductsPageProps) {
  const { confirmAction } = useConfirmAction();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending_changes' | Product['status']>('all');
  const [catFilter, setCatFilter] = useState('all');
  const [pendingRejectNote, setPendingRejectNote] = useState('');

  const [viewProduct, setViewProduct] = useState<Product | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Form fields
  const [sellerId, setSellerId] = useState('');
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [subcategory, setSubcategory] = useState('');
  const [brand, setBrand] = useState('');
  const [priceKES, setPriceKES] = useState('');
  const [originalPriceKES, setOriginalPriceKES] = useState('');
  const [stock, setStock] = useState('10');
  const [condition, setCondition] = useState<'new' | 'refurbished'>('new');
  const [description, setDescription] = useState('');
  const [imagesText, setImagesText] = useState(IMG_SMARTPHONE);
  const [variationsText, setVariationsText] = useState('');
  const [specsText, setSpecsText] = useState('');
  const [weightValue, setWeightValue] = useState('');
  const [weightUnit, setWeightUnit] = useState<ProductWeightUnit>('kg');
  const [dimensionsCm, setDimensionsCm] = useState('');
  const [shippingInfo, setShippingInfo] = useState('');
  const [handlingTags, setHandlingTags] = useState<HandlingTag[]>([]);
  const [expressDeliveryEnabled, setExpressDeliveryEnabled] = useState(true);
  const [expressDeliveryFeeKES, setExpressDeliveryFeeKES] = useState('550');
  const [deliveryFeeKES, setDeliveryFeeKES] = useState('250');
  const [isFlashDeal, setIsFlashDeal] = useState(false);
  const [isFeatured, setIsFeatured] = useState(false);
  const [status, setStatus] = useState<Product['status']>('active');

  const categoryNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of categories) m.set(c.id, c.name);
    return m;
  }, [categories]);

  const sellerOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string; verified: boolean }>();
    for (const s of sellers) map.set(s.id, { id: s.id, name: s.storeName, verified: Boolean(s.verified) });
    for (const st of stores) if (!map.has(st.id)) map.set(st.id, { id: st.id, name: st.storeName, verified: Boolean(st.verified) });
    if (!map.has(actorUid)) map.set(actorUid, { id: actorUid, name: 'Bonlee Direct', verified: true });
    return Array.from(map.values());
  }, [sellers, stores, actorUid]);

  const activeCategory = useMemo(
    () => categories.find((c) => c.id === categoryId) || categories[0],
    [categories, categoryId]
  );

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (statusFilter === 'pending_changes' && !p.hasPendingChanges) return false;
      if (statusFilter !== 'all' && statusFilter !== 'pending_changes' && p.status !== statusFilter) return false;
      if (catFilter !== 'all' && p.categoryId !== catFilter) return false;
      return matchesProductSearch(p, search);
    });
  }, [products, search, statusFilter, catFilter]);

  const openCreate = () => {
    setEditingId(null);
    setSellerId(sellerOptions[0]?.id || actorUid);
    setName('');
    setSku(`ADB-${Date.now().toString().slice(-5)}`);
    setCategoryId(categories[0]?.id || 'electronics');
    setSubcategory('');
    setBrand('');
    setPriceKES('');
    setOriginalPriceKES('');
    setStock('10');
    setCondition('new');
    setDescription('');
    setImagesText(IMG_SMARTPHONE);
    setVariationsText('');
    setSpecsText('');
    setWeightValue('');
    setWeightUnit('kg');
    setDimensionsCm('');
    setShippingInfo('');
    setHandlingTags([]);
    setExpressDeliveryEnabled(true);
    setExpressDeliveryFeeKES('550');
    setDeliveryFeeKES('250');
    setIsFlashDeal(false);
    setIsFeatured(false);
    setStatus('active');
    setShowModal(true);
  };

  const openEdit = (p: Product) => {
    setEditingId(p.id);
    setSellerId(p.sellerId);
    setName(p.name);
    setSku(p.sku);
    setCategoryId(p.categoryId);
    setSubcategory(p.subcategory || '');
    setBrand(p.brand || '');
    setPriceKES(String(p.priceKES));
    setOriginalPriceKES(p.originalPriceKES ? String(p.originalPriceKES) : '');
    setStock(String(p.stock));
    setCondition(p.condition);
    setDescription(p.description);
    setImagesText(p.images.join('\n'));
    setVariationsText((p.variations || []).map((v) => `${v.name}: ${v.options.join(', ')}`).join(' | '));
    setSpecsText(Object.entries(p.specs || {}).map(([k, v]) => `${k}: ${v}`).join('\n'));
    setWeightValue(p.weightValue !== undefined ? String(p.weightValue) : p.weightKg !== undefined ? String(p.weightKg) : '');
    setWeightUnit(p.weightUnit || 'kg');
    setDimensionsCm(p.dimensionsCm || '');
    setShippingInfo(p.shippingInfo || '');
    setHandlingTags(Array.isArray(p.handlingTags) ? p.handlingTags : []);
    setExpressDeliveryEnabled(p.expressDeliveryEnabled !== false);
    setExpressDeliveryFeeKES(String(p.expressDeliveryFeeKES ?? 550));
    setDeliveryFeeKES(String(p.deliveryFeeKES ?? 250));
    setIsFlashDeal(Boolean(p.isFlashDeal));
    setIsFeatured(Boolean(p.isFeatured));
    setStatus(p.status);
    setShowModal(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadMarketplaceFile(`products/${actorUid}`, file);
      setImagesText((prev) => {
        const lines = prev.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
        return [...lines, url].slice(0, 8).join('\n');
      });
      showToast('Product image uploaded');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingId && !canEdit) return;
    if (!editingId && !canCreate) return;
    const cleanName = name.trim();
    const cleanSku = sku.trim().toUpperCase();
    const cleanDesc = description.trim();
    const numericPrice = Number(priceKES);
    const numericOrig = Number(originalPriceKES);
    const numericStock = Math.max(0, Math.floor(Number(stock) || 0));
    const images = imagesText.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean).slice(0, 8);

    if (cleanName.length < 3 || cleanSku.length < 2 || cleanDesc.length < 10 || !(numericPrice > 0) || images.length === 0) {
      showToast('Enter valid name, SKU, description (min 10 chars), price > 0, and at least 1 image.', 'error');
      return;
    }

    const chosenSeller = sellerOptions.find((s) => s.id === sellerId) || sellerOptions[0];
    const docId = editingId || `prod-${slugify(cleanName).slice(0, 32) || 'item'}-${Date.now().toString().slice(-5)}`;
    const slug = slugify(cleanName) || docId;
    const discountPercent = numericOrig > numericPrice ? Math.min(95, Math.round(((numericOrig - numericPrice) / numericOrig) * 100)) : 0;

    const variations = variationsText
      .split('|')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [vName, rest] = part.split(':');
        return { name: (vName || '').trim(), options: (rest || '').split(',').map((o) => o.trim()).filter(Boolean) };
      })
      .filter((v) => v.name && v.options.length > 0)
      .slice(0, 12);

    const payload: Record<string, unknown> = {
      sellerId: chosenSeller.id,
      storeId: chosenSeller.id,
      sellerName: chosenSeller.name,
      sellerVerified: chosenSeller.verified,
      name: cleanName.slice(0, 180),
      slug: slug.slice(0, 190),
      sku: cleanSku.slice(0, 64),
      categoryId: categoryId || activeCategory?.id || 'electronics',
      subcategory: subcategory.trim().slice(0, 80),
      brand: brand.trim().slice(0, 80),
      description: cleanDesc.slice(0, 4000),
      priceKES: numericPrice,
      stock: numericStock,
      images,
      condition,
      freeDelivery: false,
      deliveryFeeKES: Math.max(0, Number(deliveryFeeKES) || 0),
      expressDeliveryEnabled,
      ...(expressDeliveryEnabled ? { expressDeliveryFeeKES: Math.max(0, Number(expressDeliveryFeeKES) || 0) } : {}),
      handlingTags,
      isFlashDeal,
      isFeatured,
      status,
      updatedAt: serverTimestamp(),
    };
    const parsedSpecs: Record<string, string> = {};
    specsText.split('\n').map((l) => l.trim()).filter(Boolean).forEach((line) => {
      const sep = line.indexOf(':');
      if (sep > 0) parsedSpecs[line.slice(0, sep).trim().slice(0, 80)] = line.slice(sep + 1).trim().slice(0, 200);
    });
    if (Object.keys(parsedSpecs).length > 0) payload.specs = parsedSpecs;
    if (numericOrig > 0) payload.originalPriceKES = numericOrig;
    if (discountPercent > 0) payload.discountPercent = discountPercent;
    if (variations.length > 0) payload.variations = variations;
    if (weightValue && Number(weightValue) > 0) {
      const valNum = Number(weightValue);
      payload.weightValue = valNum;
      payload.weightUnit = weightUnit;
      payload.weightKg = convertWeightToKg(valNum, weightUnit);
    }
    if (dimensionsCm.trim()) payload.dimensionsCm = dimensionsCm.trim().slice(0, 80);
    if (shippingInfo.trim()) payload.shippingInfo = shippingInfo.trim().slice(0, 300);

    const ok = await confirmAction({
      title: editingId ? 'Save Product Changes?' : 'Publish New Product?',
      message: `${editingId ? 'Save changes to' : 'Publish'} "${cleanName}" (${formatKES(numericPrice)})?`,
      confirmLabel: editingId ? 'Save Product' : 'Publish Product',
    });
    if (!ok) return;

    setSaving(true);
    try {
      if (editingId) {
        await updateDoc(doc(db, 'products', editingId), payload);
        await logAudit('product_updated', 'products', editingId, `Updated product ${cleanName}`);
        showToast(`Updated "${cleanName}"`);
      } else {
        await setDoc(doc(db, 'products', docId), {
          ...payload,
          ratingAvg: 5,
          reviewCount: 0,
          salesCount: 0,
          isDemo: false,
          createdAt: serverTimestamp(),
        });
        await logAudit('product_created', 'products', docId, `Created product ${cleanName}`);
        showToast(`Created "${cleanName}"`);
      }
      setShowModal(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `products/${docId}`);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canDelete) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'products', deleteTarget.id));
      await logAudit('product_deleted', 'products', deleteTarget.id, `Removed ${deleteTarget.name}`);
      showToast(`Removed ${deleteTarget.name}`, 'info');
      setDeleteTarget(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `products/${deleteTarget.id}`);
    } finally {
      setDeleting(false);
    }
  };

  const bulkActions: WpBulkAction[] = useMemo(() => {
    const list: WpBulkAction[] = [];
    if (canApprove) {
      list.push({ key: 'active', label: 'Publish / Activate' });
      list.push({ key: 'suspended', label: 'Suspend Selected', destructive: true });
    }
    if (canDelete) list.push({ key: 'delete', label: 'Delete Selected', destructive: true });
    return list;
  }, [canApprove, canDelete]);

  const handleBulk = async (actionKey: string, selectedRows: Product[]) => {
    const ok = await confirmAction({
      title: `Apply "${actionKey}" to Selected Products?`,
      message: `Apply bulk action "${actionKey}" to ${selectedRows.length} selected product(s)?`,
      confirmLabel: 'Confirm Bulk Action',
      destructive: actionKey !== 'active',
    });
    if (!ok) return;
    const batch = writeBatch(db);
    for (const p of selectedRows) {
      if (actionKey === 'delete' && canDelete) {
        batch.delete(doc(db, 'products', p.id));
      } else if (actionKey === 'active' || actionKey === 'suspended') {
        batch.update(doc(db, 'products', p.id), { status: actionKey, updatedAt: serverTimestamp() });
      }
    }
    await batch.commit();
    await logAudit(`products_bulk_${actionKey}`, 'products', 'bulk', `Updated ${selectedRows.length} product(s)`);
    showToast(`Applied "${actionKey}" to ${selectedRows.length} product(s)`);
  };

  return (
    <div className="space-y-4">
      <WpPageHeader
        title="Products"
        description="Manage marketplace SKUs, inventory levels, pricing, handling tags, and listing approvals."
        primaryActionLabel={canCreate ? '+ Add Product' : undefined}
        onPrimaryAction={openCreate}
      />

      <WpDataTable
        rows={filteredProducts}
        getRowId={(p) => p.id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search product, SKU, seller..."
        filters={[
          {
            key: 'category',
            label: 'Filter by category',
            value: catFilter,
            onChange: setCatFilter,
            options: [
              { value: 'all', label: 'All Categories' },
              ...categories.map((c) => ({ value: c.id, label: c.name })),
            ],
          },
          {
            key: 'status',
            label: 'Filter by status',
            value: statusFilter,
            onChange: (v) => setStatusFilter(v as typeof statusFilter),
            options: [
              { value: 'all', label: 'All Statuses' },
              { value: 'pending_changes', label: 'Pending Edits (Live)' },
              { value: 'active', label: 'Active' },
              { value: 'pending', label: 'Pending New' },
              { value: 'draft', label: 'Draft' },
              { value: 'suspended', label: 'Suspended' },
            ],
          },
        ]}
        bulkActions={bulkActions}
        onBulkAction={handleBulk}
        columns={[
          {
            key: 'product',
            label: 'Product',
            sortValue: (p) => p.name,
            render: (p) => (
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={p.images[0] || IMG_SMARTPHONE}
                  alt={p.name}
                  className="w-8 h-8 rounded-[3px] object-cover border border-[#C3C4C7] dark:border-white/10 shrink-0"
                />
                <div className="min-w-0">
                  <div className="font-semibold text-[#1D2327] dark:text-white truncate max-w-[260px]">
                    {p.name}
                  </div>
                  <div className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA] font-mono">
                    SKU: {p.sku}
                  </div>
                </div>
              </div>
            ),
          },
          {
            key: 'seller',
            label: 'Seller',
            sortValue: (p) => p.sellerName,
            render: (p) => <span>{p.sellerName}</span>,
          },
          {
            key: 'category',
            label: 'Category',
            sortValue: (p) => categoryNameMap.get(p.categoryId) || p.categoryId,
            render: (p) => <span>{categoryNameMap.get(p.categoryId) || p.categoryId}</span>,
          },
          {
            key: 'price',
            label: 'Price',
            align: 'right',
            sortValue: (p) => p.priceKES,
            render: (p) => <span className="font-medium text-[#1D2327] dark:text-white">{formatKES(p.priceKES)}</span>,
          },
          {
            key: 'stock',
            label: 'Stock',
            align: 'right',
            sortValue: (p) => p.stock,
            render: (p) => (
              <span className={p.stock <= 3 ? 'text-red-600 dark:text-red-400 font-semibold' : ''}>
                {p.stock}
              </span>
            ),
          },
          {
            key: 'status',
            label: 'Status',
            sortValue: (p) => p.status,
            render: (p) => {
              const variantAudit = auditProductVariantsForAdmin(p);
              return (
                <div className="flex flex-col items-start gap-0.5">
                  <WpStatusText status={p.status} />
                  {p.hasPendingChanges && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 text-[10px] font-bold">
                      Edit Pending
                    </span>
                  )}
                  {variantAudit.flagged && (
                    <span
                      title={variantAudit.issues.map((i) => i.message).join(' | ')}
                      className="px-1.5 py-0.5 rounded bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300 text-[10px] font-bold"
                    >
                      Variant Flag ({variantAudit.issues.length})
                    </span>
                  )}
                </div>
              );
            },
          },
        ]}
        renderRowActions={(p) => (
          <>
            <button type="button" onClick={() => setViewProduct(p)} className="text-[#15803D] dark:text-[#1DB954] hover:underline font-medium cursor-pointer">
              View
            </button>
            {canEdit && (
              <button type="button" onClick={() => openEdit(p)} className="text-[#1D2327] dark:text-white hover:underline font-medium cursor-pointer">
                Edit
              </button>
            )}
            {canApprove && (
              <button
                type="button"
                onClick={async () => {
                  const nextStatus = p.status === 'active' ? 'suspended' : 'active';
                  const ok = await confirmAction({
                    title: nextStatus === 'suspended' ? 'Suspend Product?' : 'Activate Product?',
                    message: `${nextStatus === 'suspended' ? 'Suspend' : 'Activate'} "${p.name}" on the storefront?`,
                    confirmLabel: nextStatus === 'suspended' ? 'Suspend' : 'Activate',
                    destructive: nextStatus === 'suspended',
                  });
                  if (!ok) return;
                  await updateDoc(doc(db, 'products', p.id), { status: nextStatus, updatedAt: serverTimestamp() });
                  await logAudit('product_status_change', 'products', p.id, `${p.name} -> ${nextStatus}`);
                  showToast(`${p.name} marked ${nextStatus}`);
                }}
                className="text-amber-700 dark:text-amber-400 hover:underline font-medium cursor-pointer"
              >
                {p.status === 'active' ? 'Suspend' : 'Activate'}
              </button>
            )}
            {canDelete && (
              <button type="button" onClick={() => setDeleteTarget(p)} className="text-red-600 dark:text-red-400 hover:underline font-medium cursor-pointer">
                Delete
              </button>
            )}
          </>
        )}
      />

      {/* View Product Modal */}
      <WpDetailModal
        open={Boolean(viewProduct)}
        title={viewProduct?.name || 'Product'}
        subtitle={viewProduct ? `SKU: ${viewProduct.sku} · Seller: ${viewProduct.sellerName}` : undefined}
        onClose={() => setViewProduct(null)}
      >
        {viewProduct && (
          <div className="space-y-3">
            <div className="flex gap-3 items-start">
              <img src={viewProduct.images[0] || IMG_SMARTPHONE} alt={viewProduct.name} className="w-20 h-20 rounded-[4px] object-cover border border-[#C3C4C7] dark:border-white/10 shrink-0" />
              <div className="space-y-1 text-[12.5px]">
                <p><strong>Price:</strong> {formatKES(viewProduct.priceKES)} · <strong>Stock:</strong> {viewProduct.stock}</p>
                <p><strong>Category:</strong> {categoryNameMap.get(viewProduct.categoryId) || viewProduct.categoryId} {viewProduct.subcategory ? `> ${viewProduct.subcategory}` : ''}</p>
                <p><strong>Delivery Fee:</strong> {formatKES(viewProduct.deliveryFeeKES ?? 250)}</p>
                {viewProduct.handlingTags?.length ? <p><strong>Handling:</strong> {viewProduct.handlingTags.join(', ')}</p> : null}
              </div>
            </div>
            <p className="text-[12.5px] text-[#50575E] dark:text-[#B3B3B3] whitespace-pre-line">{viewProduct.description}</p>
            {viewProduct.hasPendingChanges && viewProduct.pending_data && (() => {
              const diffRows = computeListingDiff(
                (viewProduct.live_data as Record<string, unknown>) || (viewProduct as unknown as Record<string, unknown>),
                viewProduct.pending_data
              );
              const handleApproveProductPending = async () => {
                if (!canApprove || !viewProduct.pending_data) return;
                const pd = viewProduct.pending_data;
                const nextLive = { ...(viewProduct.live_data || {}), ...pd };
                const batch = writeBatch(db);
                batch.update(doc(db, 'products', viewProduct.id), {
                  ...(typeof pd.name === 'string' && pd.name ? { name: pd.name } : {}),
                  ...(typeof pd.slug === 'string' && pd.slug ? { slug: pd.slug } : {}),
                  ...(typeof pd.priceKES === 'number' && pd.priceKES > 0 ? { priceKES: pd.priceKES } : {}),
                  ...(pd.originalPriceKES !== undefined ? { originalPriceKES: pd.originalPriceKES } : {}),
                  ...(pd.discountPercent !== undefined ? { discountPercent: pd.discountPercent } : {}),
                  ...(typeof pd.categoryId === 'string' && pd.categoryId ? { categoryId: pd.categoryId } : {}),
                  ...(typeof pd.subcategory === 'string' ? { subcategory: pd.subcategory } : {}),
                  ...(Array.isArray(pd.images) && pd.images.length > 0 ? { images: pd.images } : {}),
                  live_data: nextLive,
                  pending_data: null,
                  hasPendingChanges: false,
                  pendingRejectionReason: '',
                  everApproved: true,
                  status: 'active',
                  updatedAt: serverTimestamp(),
                });
                batch.set(doc(db, 'users', viewProduct.sellerId, 'notifications', `notif-${Date.now()}`), {
                  userId: viewProduct.sellerId,
                  title: 'Your changes are now live',
                  body: `Edits to "${String(pd.name || viewProduct.name)}" are now live.`,
                  type: 'seller',
                  link: '/seller',
                  read: false,
                  createdAt: serverTimestamp(),
                });
                await batch.commit();
                await logAudit('product_pending_approved', 'products', viewProduct.id, `Approved pending edits for ${viewProduct.name}`);
                showToast('Listing changes approved and live');
                setViewProduct(null);
              };
              const handleRejectProductPending = async () => {
                if (!canApprove) return;
                const reason = pendingRejectNote.trim() || 'Listing edits did not meet marketplace guidelines.';
                const batch = writeBatch(db);
                batch.update(doc(db, 'products', viewProduct.id), {
                  pending_data: null,
                  hasPendingChanges: false,
                  pendingRejectionReason: reason.slice(0, 300),
                  updatedAt: serverTimestamp(),
                });
                batch.set(doc(db, 'users', viewProduct.sellerId, 'notifications', `notif-${Date.now()}`), {
                  userId: viewProduct.sellerId,
                  title: 'Listing changes not approved',
                  body: `Edits to "${viewProduct.name}" rejected: ${reason}. Old version remains live.`,
                  type: 'seller',
                  link: '/seller',
                  read: false,
                  createdAt: serverTimestamp(),
                });
                await batch.commit();
                await logAudit('product_pending_rejected', 'products', viewProduct.id, `Rejected pending edits: ${reason}`);
                showToast('Pending listing changes discarded — old version remains live');
                setPendingRejectNote('');
                setViewProduct(null);
              };
              return (
                <div className="p-3 bg-amber-50/70 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 rounded-[6px] space-y-2">
                  <h4 className="text-[12.5px] font-bold text-amber-900 dark:text-amber-200">
                    Pending Listing Edits (Old Version Live)
                  </h4>
                  <table className="w-full text-[12px] border-collapse">
                    <thead>
                      <tr className="border-b border-amber-200 text-left">
                        <th className="py-1 pr-2">Field</th>
                        <th className="py-1 px-2 text-slate-600">Old Live</th>
                        <th className="py-1 pl-2 text-[#15803D]">New Pending</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-amber-200/70">
                      {diffRows.map((row) => (
                        <tr key={row.key}>
                          <td className="py-1 pr-2 font-semibold">{row.label}</td>
                          <td className="py-1 px-2 text-slate-600">
                            {row.isImageList ? (
                              <div className="flex gap-1 flex-wrap">
                                {(row.oldImages || []).map((src, i) => (
                                  <img key={i} src={src} alt="" className="w-9 h-9 object-cover rounded border" />
                                ))}
                              </div>
                            ) : (
                              row.oldValue
                            )}
                          </td>
                          <td className="py-1 pl-2 font-semibold text-[#15803D]">
                            {row.isImageList ? (
                              <div className="flex gap-1 flex-wrap">
                                {(row.newImages || []).map((src, i) => (
                                  <img key={i} src={src} alt="" className="w-9 h-9 object-cover rounded border border-emerald-400" />
                                ))}
                              </div>
                            ) : (
                              row.newValue
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {canApprove && (
                    <div className="space-y-2 pt-1">
                      <input
                        type="text"
                        value={pendingRejectNote}
                        onChange={(e) => setPendingRejectNote(e.target.value)}
                        placeholder="Rejection reason (optional)..."
                        className={wpInput}
                      />
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={handleApproveProductPending} className="h-[32px] px-3 bg-[#00C853] hover:bg-[#00B248] text-white font-bold rounded-[4px] text-[12px] cursor-pointer">
                          Approve Changes (Go Live)
                        </button>
                        <button type="button" onClick={handleRejectProductPending} className="h-[32px] px-3 border border-red-400 text-red-700 font-semibold rounded-[4px] text-[12px] cursor-pointer">
                          Reject Changes (Keep Live)
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </WpDetailModal>

      {/* Add / Edit Product Modal */}
      <WpDetailModal
        open={showModal}
        title={editingId ? `Edit Product: ${name}` : 'Add New Product'}
        onClose={() => setShowModal(false)}
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {!editingId && (
              <div>
                <label className={wpLabel}>Seller / Store</label>
                <select value={sellerId} onChange={(e) => setSellerId(e.target.value)} className={wpInput}>
                  {sellerOptions.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className={wpLabel}>Product Title</label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>SKU</label>
              <input type="text" required value={sku} onChange={(e) => setSku(e.target.value)} className={`${wpInput} font-mono uppercase`} />
            </div>
            <div>
              <label className={wpLabel}>Category</label>
              <select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setSubcategory(''); }} className={wpInput}>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className={wpLabel}>Subcategory</label>
              <select value={subcategory} onChange={(e) => setSubcategory(e.target.value)} className={wpInput}>
                <option value="">Optional</option>
                {(activeCategory?.subcategories || []).map((sub) => <option key={sub} value={sub}>{sub}</option>)}
              </select>
            </div>
            <div>
              <label className={wpLabel}>Brand</label>
              <input type="text" list="wp-brand-list" value={brand} onChange={(e) => setBrand(e.target.value)} className={wpInput} />
              <datalist id="wp-brand-list">
                {brands.map((b) => <option key={b.id} value={b.name} />)}
              </datalist>
            </div>
            <div>
              <label className={wpLabel}>Price (KES)</label>
              <input type="number" required min={1} value={priceKES} onChange={(e) => setPriceKES(e.target.value)} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>Compare-at Price (KES)</label>
              <input type="number" min={0} value={originalPriceKES} onChange={(e) => setOriginalPriceKES(e.target.value)} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>Stock Quantity</label>
              <input type="number" required min={0} value={stock} onChange={(e) => setStock(e.target.value)} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>Condition</label>
              <select value={condition} onChange={(e) => setCondition(e.target.value as 'new' | 'refurbished')} className={wpInput}>
                <option value="new">New</option>
                <option value="refurbished">Refurbished</option>
              </select>
            </div>
            <div>
              <label className={wpLabel}>Status</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as Product['status'])} className={wpInput}>
                <option value="active">Active</option>
                <option value="pending">Pending Review</option>
                <option value="draft">Draft</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
            <div>
              <label className={wpLabel}>Weight</label>
              <div className="flex gap-1.5">
                <input type="number" step="any" min={0} value={weightValue} onChange={(e) => setWeightValue(e.target.value)} className={wpInput} />
                <select value={weightUnit} onChange={(e) => setWeightUnit(e.target.value as ProductWeightUnit)} className="h-[34px] px-2 border border-[#8C8F94]/45 dark:border-white/15 rounded-[4px] bg-white dark:bg-[#1E1E1E] text-[12.5px]">
                  {WEIGHT_UNIT_OPTIONS.map((u) => <option key={u.value} value={u.value}>{u.value}</option>)}
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className={wpLabel}>Delivery Fee (KES)</label>
              <input
                type="number"
                min={0}
                value={deliveryFeeKES}
                onChange={(e) => setDeliveryFeeKES(e.target.value)}
                className={`${wpInput} tabular-nums`}
              />
            </div>
            <div>
              <label className={wpLabel}>Variations (e.g. Color: Black, White | Size: M, L)</label>
              <input type="text" value={variationsText} onChange={(e) => setVariationsText(e.target.value)} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>Dimensions cm / Shipping Note</label>
              <input type="text" value={dimensionsCm} onChange={(e) => setDimensionsCm(e.target.value)} placeholder="e.g. 30x20x10" className={wpInput} />
            </div>
          </div>

          <div>
            <label className={wpLabel}>Description (min 10 chars)</label>
            <textarea rows={3} required value={description} onChange={(e) => setDescription(e.target.value)} className={wpTextarea} />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[12px] font-semibold">Images (one URL per line)</label>
              <label className="h-[28px] px-2.5 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] text-[11.5px] inline-flex items-center gap-1 cursor-pointer">
                <UploadCloud className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                <span>{uploading ? 'Uploading...' : 'Upload Image'}</span>
                <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
              </label>
            </div>
            <textarea rows={2} required value={imagesText} onChange={(e) => setImagesText(e.target.value)} className={`${wpTextarea} font-mono text-[12px]`} />
          </div>

          <div className="flex flex-wrap gap-3 pt-1">
            {HANDLING_TAG_OPTIONS.map((tag) => (
              <label key={tag.value} className="inline-flex items-center gap-1.5 text-[12px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={handlingTags.includes(tag.value)}
                  onChange={() =>
                    setHandlingTags((prev) =>
                      prev.includes(tag.value) ? prev.filter((x) => x !== tag.value) : [...prev, tag.value]
                    )
                  }
                  className="accent-[#1DB954]"
                />
                <span>{tag.label}</span>
              </label>
            ))}
            <label className="inline-flex items-center gap-1.5 text-[12px] cursor-pointer">
              <input type="checkbox" checked={isFlashDeal} onChange={(e) => setIsFlashDeal(e.target.checked)} className="accent-[#1DB954]" />
              <span>Flash Deal</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-[12px] cursor-pointer">
              <input type="checkbox" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} className="accent-[#1DB954]" />
              <span>Featured</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#EAEAEA] dark:border-white/10">
            <button type="button" onClick={() => setShowModal(false)} className="h-[34px] px-3.5 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="h-[34px] px-4 bg-[#1DB954] text-[#051B0C] font-bold rounded-[4px] cursor-pointer">
              {saving ? 'Saving...' : editingId ? 'Save Product' : 'Publish Product'}
            </button>
          </div>
        </form>
      </WpDetailModal>

      <WpConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.name || ''}"?`}
        message="This permanently removes the product from Firestore."
        confirmLabel="Delete Product"
        destructive
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}

// ============================================================================
// 5. CATEGORIES & SUBCATEGORIES PAGE
// ============================================================================
interface WpCategoriesPageProps {
  mode: 'categories' | 'subcategories';
  categories: Category[];
  products: Product[];
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function WpCategoriesPage({
  mode,
  categories,
  products,
  canCreate,
  canEdit,
  canDelete,
  logAudit,
  showToast,
}: WpCategoriesPageProps) {
  const { confirmAction } = useConfirmAction();
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [subTags, setSubTags] = useState('');
  const [commRate, setCommRate] = useState(String(DEFAULT_COMMISSION_RATE));

  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [reassignTo, setReassignTo] = useState('');
  const [deleting, setDeleting] = useState(false);

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    [categories]
  );

  const displayedCategories = useMemo(() => {
    const base =
      mode === 'subcategories'
        ? sortedCategories.filter((c) => Boolean(c.parentId) || c.subcategories.length > 0)
        : sortedCategories;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((c) =>
      `${c.name} ${c.slug} ${c.subcategories.join(' ')} ${c.description || ''}`.toLowerCase().includes(q)
    );
  }, [sortedCategories, mode, search]);

  const computeLevel = (pId: string): number => {
    if (!pId) return 0;
    const parent = categories.find((c) => c.id === pId);
    return parent ? (parent.level ?? 0) + 1 : 1;
  };

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setParentId(mode === 'subcategories' && sortedCategories[0] ? sortedCategories[0].id : '');
    setDescription('');
    setImageUrl('');
    setSubTags('');
    setCommRate(String(DEFAULT_COMMISSION_RATE));
    setShowModal(true);
  };

  const openEdit = (c: Category) => {
    setEditingId(c.id);
    setName(c.name);
    setParentId(c.parentId || '');
    setDescription(c.description || '');
    setImageUrl(c.imageUrl || '');
    setSubTags(c.subcategories.join(', '));
    setCommRate(String(c.commissionRate));
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const slug = editingId || slugify(name);
    if (!slug) return;
    if (editingId && !canEdit) return;
    if (!editingId && !canCreate) return;
    const ok = await confirmAction({
      title: editingId ? 'Update Category?' : 'Create Category?',
      message: `${editingId ? 'Save changes to' : 'Create'} category "${name.trim()}" (${commRate}% commission)?`,
      confirmLabel: editingId ? 'Save Category' : 'Create Category',
    });
    if (!ok) return;
    const level = computeLevel(parentId);
    const payload = {
      name: name.trim(),
      slug,
      iconName: 'Tag',
      parentId: parentId || null,
      level,
      description: description.trim(),
      imageUrl: imageUrl.trim(),
      subcategories: subTags.split(',').map((s) => s.trim()).filter(Boolean),
      commissionRate: Number(commRate),
      sortOrder: editingId
        ? categories.find((c) => c.id === editingId)?.sortOrder ?? categories.length + 1
        : categories.length + 1,
      active: true,
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'categories', slug), payload, { merge: true });
      await logAudit(editingId ? 'category_updated' : 'category_created', 'categories', slug, `${payload.name} (${payload.commissionRate}%)`);
      setShowModal(false);
      showToast(`Saved ${payload.name}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `categories/${slug}`);
    }
  };

  const handleMove = async (cat: Category, dir: -1 | 1) => {
    const idx = sortedCategories.findIndex((c) => c.id === cat.id);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= sortedCategories.length) return;
    const ok = await confirmAction({
      title: 'Reorder Category?',
      message: `Move "${cat.name}" ${dir === -1 ? 'up' : 'down'} in category sort order?`,
      confirmLabel: 'Confirm Reorder',
    });
    if (!ok) return;
    const other = sortedCategories[swapIdx];
    const batch = writeBatch(db);
    batch.update(doc(db, 'categories', cat.id), { sortOrder: other.sortOrder, updatedAt: serverTimestamp() });
    batch.update(doc(db, 'categories', other.id), { sortOrder: cat.sortOrder, updatedAt: serverTimestamp() });
    await batch.commit();
    showToast('Category order updated');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canDelete) return;
    const linkedProducts = products.filter((p) => p.categoryId === deleteTarget.id);
    const childCats = categories.filter((c) => c.parentId === deleteTarget.id);
    if (childCats.length > 0) {
      showToast(`Cannot delete "${deleteTarget.name}" while ${childCats.length} child subcategory(ies) reference it.`, 'error');
      return;
    }
    if (linkedProducts.length > 0 && !reassignTo) {
      showToast(`Select a target category to reassign ${linkedProducts.length} product(s).`, 'error');
      return;
    }
    setDeleting(true);
    try {
      if (linkedProducts.length > 0 && reassignTo) {
        const batch = writeBatch(db);
        for (const p of linkedProducts) {
          batch.update(doc(db, 'products', p.id), { categoryId: reassignTo, updatedAt: serverTimestamp() });
        }
        batch.delete(doc(db, 'categories', deleteTarget.id));
        await batch.commit();
      } else {
        await deleteDoc(doc(db, 'categories', deleteTarget.id));
      }
      await logAudit('category_deleted', 'categories', deleteTarget.id, `Deleted "${deleteTarget.name}"`);
      showToast(`Deleted "${deleteTarget.name}"`, 'info');
      setDeleteTarget(null);
      setReassignTo('');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `categories/${deleteTarget.id}`);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <WpPageHeader
        title={mode === 'subcategories' ? 'Subcategories' : 'Categories'}
        description={
          mode === 'subcategories'
            ? 'Organize nested child categories and subcategory filter tags.'
            : 'Manage top-level categories, hierarchy order, and category commission rates.'
        }
        primaryActionLabel={canCreate ? (mode === 'subcategories' ? '+ Add Subcategory' : '+ Add Category') : undefined}
        onPrimaryAction={openCreate}
      />

      <WpDataTable
        rows={displayedCategories}
        getRowId={(c) => c.id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search category, slug, tags..."
        columns={[
          {
            key: 'name',
            label: 'Name',
            sortValue: (c) => c.name,
            render: (c) => (
              <div>
                <div className="font-semibold text-[#1D2327] dark:text-white">
                  {'↳ '.repeat(c.level ?? (c.parentId ? 1 : 0))}{c.name}
                </div>
                <div className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA] truncate max-w-[260px]">
                  {c.subcategories.join(', ') || c.slug}
                </div>
              </div>
            ),
          },
          {
            key: 'parent',
            label: 'Parent',
            render: (c) => {
              const parentName = c.parentId ? categories.find((x) => x.id === c.parentId)?.name : null;
              return <span>{parentName || 'Top-Level'}</span>;
            },
          },
          {
            key: 'products',
            label: 'Products',
            align: 'right',
            sortValue: (c) => products.filter((p) => p.categoryId === c.id).length,
            render: (c) => <span>{products.filter((p) => p.categoryId === c.id).length}</span>,
          },
          {
            key: 'commission',
            label: 'Commission',
            align: 'right',
            sortValue: (c) => c.commissionRate,
            render: (c) => <span>{c.commissionRate}%</span>,
          },
          {
            key: 'sort',
            label: 'Order',
            align: 'right',
            sortValue: (c) => c.sortOrder ?? 0,
            render: (c) => <span>{c.sortOrder ?? 0}</span>,
          },
        ]}
        renderRowActions={(c) => (
          <>
            {canEdit && (
              <>
                <button type="button" onClick={() => handleMove(c, -1)} aria-label="Move up" className="text-[#646970] hover:text-[#1D2327] dark:hover:text-white cursor-pointer">
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => handleMove(c, 1)} aria-label="Move down" className="text-[#646970] hover:text-[#1D2327] dark:hover:text-white cursor-pointer">
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => openEdit(c)} className="text-[#1D2327] dark:text-white hover:underline font-medium cursor-pointer">
                  Edit
                </button>
              </>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => {
                  setDeleteTarget(c);
                  setReassignTo('');
                }}
                className="text-red-600 dark:text-red-400 hover:underline font-medium cursor-pointer"
              >
                Delete
              </button>
            )}
          </>
        )}
      />

      <WpDetailModal open={showModal} title={editingId ? `Edit Category: ${name}` : 'Add Category'} onClose={() => setShowModal(false)}>
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={wpLabel}>Name</label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>Parent Category</label>
              <select value={parentId} onChange={(e) => setParentId(e.target.value)} className={wpInput}>
                <option value="">Top-Level Category</option>
                {sortedCategories
                  .filter((c) => c.id !== editingId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {'— '.repeat(c.level ?? 0)}{c.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className={wpLabel}>Commission %</label>
              <input type="number" min={0} max={50} step="0.5" value={commRate} onChange={(e) => setCommRate(e.target.value)} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>Image URL (optional)</label>
              <input type="text" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} className={wpInput} />
            </div>
          </div>
          <div>
            <label className={wpLabel}>Subcategory Tags (comma-separated)</label>
            <input type="text" value={subTags} onChange={(e) => setSubTags(e.target.value)} className={wpInput} />
          </div>
          <div>
            <label className={wpLabel}>Description</label>
            <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} className={wpInput} />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#EAEAEA] dark:border-white/10">
            <button type="button" onClick={() => setShowModal(false)} className="h-[34px] px-3.5 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] cursor-pointer">
              Cancel
            </button>
            <button type="submit" className="h-[34px] px-4 bg-[#1DB954] text-[#051B0C] font-bold rounded-[4px] cursor-pointer">
              Save Category
            </button>
          </div>
        </form>
      </WpDetailModal>

      <WpDetailModal
        open={Boolean(deleteTarget)}
        title={`Delete Category "${deleteTarget?.name || ''}"`}
        onClose={() => setDeleteTarget(null)}
      >
        {deleteTarget && (
          <div className="space-y-3">
            <p className="text-[13px] text-[#50575E] dark:text-[#B3B3B3]">
              {products.filter((p) => p.categoryId === deleteTarget.id).length > 0
                ? `${products.filter((p) => p.categoryId === deleteTarget.id).length} product(s) are assigned to this category. Choose a replacement category before deleting.`
                : 'This permanently deletes the category from Firestore.'}
            </p>
            {products.filter((p) => p.categoryId === deleteTarget.id).length > 0 && (
              <div>
                <label className={wpLabel}>Reassign Products To</label>
                <select value={reassignTo} onChange={(e) => setReassignTo(e.target.value)} className={wpInput}>
                  <option value="">Select category...</option>
                  {sortedCategories.filter((x) => x.id !== deleteTarget.id).map((x) => (
                    <option key={x.id} value={x.id}>{x.name}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t border-[#EAEAEA] dark:border-white/10">
              <button type="button" onClick={() => setDeleteTarget(null)} className="h-[34px] px-3.5 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] cursor-pointer">
                Cancel
              </button>
              <button type="button" disabled={deleting} onClick={handleConfirmDelete} className="h-[34px] px-4 bg-red-600 text-white font-semibold rounded-[4px] cursor-pointer">
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        )}
      </WpDetailModal>
    </div>
  );
}

// ============================================================================
// 6. ORDERS, SUBORDERS & SUPPORT PAGE
// ============================================================================
const ORDER_STATUSES: Order['status'][] = ['pending', 'confirmed', 'processing', 'in_transit', 'delivered', 'cancelled'];
const PAYMENT_STATUSES: PaymentStatus[] = ['pending', 'processing', 'awaiting_verification', 'paid', 'failed', 'cancelled', 'refunded'];

interface WpOrdersPageProps {
  orders: Order[];
  suborders: Suborder[];
  tickets: SupportTicket[];
  reviews: Review[];
  sellerReviews: SellerReview[];
  liveProductIds: Set<string>;
  actorUid: string;
  actorEmail: string;
  canManage: boolean;
  canEdit: boolean;
  canViewSupport: boolean;
  canManageSupport: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function WpOrdersPage({
  orders,
  suborders,
  tickets,
  reviews,
  sellerReviews,
  liveProductIds,
  actorUid,
  actorEmail,
  canManage,
  canEdit,
  canViewSupport,
  canManageSupport,
  logAudit,
  showToast,
}: WpOrdersPageProps) {
  const { confirmAction } = useConfirmAction();
  const [subTab, setSubTab] = useState<'orders' | 'suborders' | 'support'>('orders');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | Order['status']>('all');
  const [orderPayFilter, setOrderPayFilter] = useState<'all' | PaymentStatus>('all');
  const [subSearch, setSubSearch] = useState('');
  const [subStatusFilter, setSubStatusFilter] = useState<'all' | SuborderStatus>('all');

  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [releasingOrderId, setReleasingOrderId] = useState<string | null>(null);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim();
    return orders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
      if (orderPayFilter !== 'all' && o.paymentStatus !== orderPayFilter) return false;
      if (!q) return true;
      return matchesOrderSearch(
        { orderNumber: o.orderNumber, deliveryCounty: o.deliveryCounty, paymentRef: o.paymentRef, extraFields: [o.customerName, o.customerEmail, o.customerPhone, o.deliveryTown] },
        q
      );
    });
  }, [orders, orderSearch, orderStatusFilter, orderPayFilter]);

  const filteredSuborders = useMemo(() => {
    const q = subSearch.trim();
    return suborders.filter((s) => {
      if (subStatusFilter !== 'all' && s.status !== subStatusFilter) return false;
      if (!q) return true;
      return matchesOrderSearch(
        { orderNumber: s.orderNumber, sellerName: s.sellerName, deliveryCounty: s.deliveryCounty, trackingCode: s.trackingCode, extraFields: [s.customerName, s.deliveryTown] },
        q
      );
    });
  }, [suborders, subSearch, subStatusFilter]);

  const handleConfirmPaymentAndRelease = async (order: Order) => {
    if (!canManage && !canEdit) return;
    const ok = await confirmAction({
      title: 'Verify Payment & Release Shipments?',
      message: `Confirm payment for ${order.orderNumber} (${formatKES(order.totalKES)}) and unlock seller shipments for dispatch?`,
      confirmLabel: 'Verify & Release',
    });
    if (!ok) return;
    setReleasingOrderId(order.id);
    try {
      const releasedCount = await confirmOrderPaymentAndReleaseShipments({
        order,
        verifiedByUid: actorUid,
        verifiedByEmail: actorEmail,
        paymentReference: order.paymentRef || `ADM-${order.orderNumber}`,
      });
      await logAudit('order_payment_verified_and_shipments_released', 'orders', order.id, `Verified ${order.orderNumber}; released ${releasedCount} shipment(s).`);
      showToast(`Payment verified & ${releasedCount} shipment(s) released.`);
      setSelectedOrder((prev) => (prev?.id === order.id ? { ...prev, paymentStatus: 'paid', status: 'confirmed' } : prev));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to verify payment.', 'error');
    } finally {
      setReleasingOrderId(null);
    }
  };

  const handleUpdateOrderStatus = async (order: Order, nextStatus: Order['status']) => {
    if (!canManage && !canEdit) return;
    const ok = await confirmAction({
      title: 'Change Order Status?',
      message: `Update order ${order.orderNumber} status to "${nextStatus}"?`,
      confirmLabel: 'Update Status',
      destructive: nextStatus === 'cancelled',
    });
    if (!ok) return;
    try {
      await updateDoc(doc(db, 'orders', order.id), { status: nextStatus, updatedAt: serverTimestamp() });
      await logAudit('order_status_updated', 'orders', order.id, `${order.orderNumber} -> ${nextStatus}`);
      showToast(`Order ${order.orderNumber} updated to ${nextStatus}`);
      setSelectedOrder((prev) => (prev?.id === order.id ? { ...prev, status: nextStatus } : prev));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleSuborderRefundCancel = async (sub: Suborder, targetStatus: 'Cancelled' | 'Returned') => {
    if (!canManage) return;
    const ok = await confirmAction({
      title: `Mark Suborder ${targetStatus}?`,
      message: `Mark ${sub.orderNumber} (${sub.sellerName}) as ${targetStatus} and restore item stock?`,
      confirmLabel: `Mark ${targetStatus}`,
      destructive: true,
    });
    if (!ok) return;
    try {
      await cancelOrReturnSuborderTransaction({
        suborder: sub,
        targetStatus,
        actorId: actorUid,
        liveProductIds,
        restoreStock: true,
      });
      await logAudit(`suborder_${targetStatus.toLowerCase()}`, 'suborders', sub.id, `${sub.orderNumber} (${sub.sellerName}) -> ${targetStatus}`);
      showToast(`Suborder marked ${targetStatus} and stock restored.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update suborder.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <WpPageHeader
        title="Orders & Fulfilment Gate"
        description="Inspect parent checkout orders, verify prepaid payment release gates, and manage seller suborder splits."
        subTabs={[
          { id: 'orders', label: 'Parent Orders', count: orders.length },
          { id: 'suborders', label: 'Seller Suborders', count: suborders.length },
          ...(canViewSupport ? [{ id: 'support', label: 'Support & Reviews', count: tickets.filter((t) => t.status !== 'resolved').length }] : []),
        ]}
        activeSubTab={subTab}
        onSubTabChange={(id) => setSubTab(id as typeof subTab)}
      />

      {subTab === 'support' && canViewSupport ? (
        <SupportManagementTab
          tickets={tickets}
          reviews={reviews}
          sellerReviews={sellerReviews}
          suborders={suborders}
          canManage={canManageSupport}
          logAudit={logAudit}
          showToast={showToast}
        />
      ) : subTab === 'suborders' ? (
        <WpDataTable
          rows={filteredSuborders}
          getRowId={(s) => s.id}
          searchValue={subSearch}
          onSearchChange={setSubSearch}
          searchPlaceholder="Search order #, seller, tracking..."
          filters={[
            {
              key: 'subStatus',
              label: 'Suborder status',
              value: subStatusFilter,
              onChange: (v) => setSubStatusFilter(v as typeof subStatusFilter),
              options: [
                { value: 'all', label: 'All Suborder Statuses' },
                ...(['Pending', 'Confirmed', 'Processing', 'Ready for Pickup', 'Assigned to Courier', 'In Transit', 'Delivered', 'Picked by Buyer', 'Returned', 'Cancelled'] as SuborderStatus[]).map((st) => ({
                  value: st,
                  label: st,
                })),
              ],
            },
          ]}
          columns={[
            {
              key: 'order',
              label: 'Order / Seller',
              sortValue: (s) => s.orderNumber,
              render: (s) => (
                <div>
                  <div className="font-mono font-semibold text-[#1D2327] dark:text-white">{s.orderNumber}</div>
                  <div className="text-[12px] text-[#646970] dark:text-[#A0A5AA]">{s.sellerName}</div>
                </div>
              ),
            },
            {
              key: 'tracking',
              label: 'Tracking',
              render: (s) => <span className="font-mono text-[12px]">{s.trackingCode || s.id.slice(0, 10)}</span>,
            },
            {
              key: 'dest',
              label: 'Destination',
              render: (s) => <span>{s.deliveryTown ? `${s.deliveryTown}, ` : ''}{s.deliveryCounty}</span>,
            },
            {
              key: 'net',
              label: 'Seller Net',
              align: 'right',
              sortValue: (s) => s.sellerEarningKES,
              render: (s) => <span>{formatKES(s.sellerEarningKES)}</span>,
            },
            {
              key: 'status',
              label: 'Status',
              sortValue: (s) => s.status,
              render: (s) => <WpStatusText status={s.status} />,
            },
          ]}
          renderRowActions={(s) =>
            canManage && !['Cancelled', 'Returned', 'Delivered', 'Picked by Buyer'].includes(s.status) ? (
              <>
                <button type="button" onClick={() => handleSuborderRefundCancel(s, 'Returned')} className="text-amber-700 dark:text-amber-400 hover:underline font-medium cursor-pointer">
                  Return
                </button>
                <button type="button" onClick={() => handleSuborderRefundCancel(s, 'Cancelled')} className="text-red-600 dark:text-red-400 hover:underline font-medium cursor-pointer">
                  Cancel
                </button>
              </>
            ) : (
              <span className="text-[12px] text-[#646970] dark:text-[#A0A5AA]">Closed</span>
            )
          }
        />
      ) : (
        <WpDataTable
          rows={filteredOrders}
          getRowId={(o) => o.id}
          searchValue={orderSearch}
          onSearchChange={setOrderSearch}
          searchPlaceholder="Search order #, customer, county..."
          filters={[
            {
              key: 'pay',
              label: 'Filter by payment',
              value: orderPayFilter,
              onChange: (v) => setOrderPayFilter(v as typeof orderPayFilter),
              options: [
                { value: 'all', label: 'All Payments' },
                ...PAYMENT_STATUSES.map((st) => ({ value: st, label: st.replace(/_/g, ' ') })),
              ],
            },
            {
              key: 'status',
              label: 'Filter by order status',
              value: orderStatusFilter,
              onChange: (v) => setOrderStatusFilter(v as typeof orderStatusFilter),
              options: [
                { value: 'all', label: 'All Statuses' },
                ...ORDER_STATUSES.map((st) => ({ value: st, label: st.replace(/_/g, ' ') })),
              ],
            },
          ]}
          columns={[
            {
              key: 'orderNumber',
              label: 'Order #',
              sortValue: (o) => o.orderNumber,
              render: (o) => <span className="font-mono font-semibold text-[#1D2327] dark:text-white">{o.orderNumber}</span>,
            },
            {
              key: 'customer',
              label: 'Customer',
              sortValue: (o) => o.customerName,
              render: (o) => (
                <div>
                  <div className="font-medium text-[#1D2327] dark:text-white">{o.customerName}</div>
                  <div className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA]">{maskPhone(o.customerPhone)}</div>
                </div>
              ),
            },
            {
              key: 'county',
              label: 'Destination',
              sortValue: (o) => o.deliveryCounty,
              render: (o) => (
                <div>
                  <div>{o.deliveryTown ? `${o.deliveryTown}, ` : ''}{o.deliveryCounty}</div>
                  <div className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA]">{getOrderModeSummary(o).shippingModeLabel}</div>
                </div>
              ),
            },
            {
              key: 'total',
              label: 'Total',
              align: 'right',
              sortValue: (o) => o.totalKES,
              render: (o) => <span className="font-semibold text-[#1D2327] dark:text-white">{formatKES(o.totalKES)}</span>,
            },
            {
              key: 'payment',
              label: 'Payment',
              sortValue: (o) => o.paymentStatus,
              render: (o) => <WpStatusText status={o.paymentStatus} />,
            },
            {
              key: 'status',
              label: 'Order Status',
              sortValue: (o) => o.status,
              render: (o) => <WpStatusText status={o.status} />,
            },
            {
              key: 'date',
              label: 'Date',
              render: (o) => (
                <span className="text-[12px] text-[#646970] dark:text-[#A0A5AA] tabular-nums whitespace-nowrap">
                  {formatTimestamp(o.createdAt)}
                </span>
              ),
            },
          ]}
          renderRowActions={(o) => (
            <>
              <button type="button" onClick={() => setSelectedOrder(o)} className="text-[#15803D] dark:text-[#1DB954] hover:underline font-medium cursor-pointer">
                Inspect
              </button>
              {o.paymentStatus !== 'paid' && (canManage || canEdit) && (
                <button
                  type="button"
                  disabled={releasingOrderId === o.id}
                  onClick={() => handleConfirmPaymentAndRelease(o)}
                  className="text-[#15803D] dark:text-[#1DB954] hover:underline font-semibold cursor-pointer"
                >
                  {releasingOrderId === o.id ? 'Releasing...' : 'Verify & Release'}
                </button>
              )}
            </>
          )}
        />
      )}

      {/* Order Dossier Modal */}
      <WpDetailModal
        open={Boolean(selectedOrder)}
        title={selectedOrder ? `Order ${selectedOrder.orderNumber}` : 'Order Details'}
        subtitle={selectedOrder ? `${selectedOrder.customerName} · ${maskEmail(selectedOrder.customerEmail || '')} · ${maskPhone(selectedOrder.customerPhone)}` : undefined}
        onClose={() => setSelectedOrder(null)}
        maxWidthClass="max-w-3xl"
      >
        {selectedOrder && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 bg-[#F6F7F7] dark:bg-[#242424] border border-[#C3C4C7] dark:border-white/10 rounded-[4px]">
              <div>
                <span className="text-[11px] text-[#646970] dark:text-[#A0A5AA] block">Subtotal</span>
                <strong className="tabular-nums">{formatKES(selectedOrder.subtotalKES)}</strong>
              </div>
              <div>
                <span className="text-[11px] text-[#646970] dark:text-[#A0A5AA] block">Delivery Fee</span>
                <strong className="tabular-nums">{formatKES(selectedOrder.deliveryFeeKES)}</strong>
              </div>
              <div>
                <span className="text-[11px] text-[#646970] dark:text-[#A0A5AA] block">Total</span>
                <strong className="tabular-nums text-[#15803D] dark:text-[#1DB954]">{formatKES(selectedOrder.totalKES)}</strong>
              </div>
              <div>
                <span className="text-[11px] text-[#646970] dark:text-[#A0A5AA] block">Payment</span>
                <WpStatusText status={selectedOrder.paymentStatus} />
              </div>
            </div>

            {(canManage || canEdit) && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 border border-[#C3C4C7] dark:border-white/10 rounded-[4px]">
                <div className="flex items-center gap-2">
                  <span className="text-[12.5px] font-semibold">Order Status:</span>
                  <select
                    value={selectedOrder.status}
                    onChange={(e) => handleUpdateOrderStatus(selectedOrder, e.target.value as Order['status'])}
                    className="h-[32px] px-2.5 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] bg-white dark:bg-[#1E1E1E]"
                  >
                    {ORDER_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                </div>
                {selectedOrder.paymentStatus !== 'paid' ? (
                  <button
                    type="button"
                    disabled={releasingOrderId === selectedOrder.id}
                    onClick={() => handleConfirmPaymentAndRelease(selectedOrder)}
                    className="h-[34px] px-3.5 bg-[#1DB954] text-[#051B0C] font-bold rounded-[4px] text-[12.5px] cursor-pointer"
                  >
                    {releasingOrderId === selectedOrder.id ? 'Releasing...' : 'Verify Payment & Release Shipments'}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[#15803D] dark:text-[#1DB954] font-semibold text-[12.5px]">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Shipments Released</span>
                  </span>
                )}
              </div>
            )}

            <div className="space-y-2">
              <h4 className="font-bold text-[13px]">Seller Order Splits ({suborders.filter((s) => s.orderId === selectedOrder.id).length})</h4>
              <div className="divide-y divide-[#EAEAEA] dark:divide-white/10 border border-[#C3C4C7] dark:border-white/10 rounded-[4px]">
                {suborders
                  .filter((s) => s.orderId === selectedOrder.id)
                  .map((sub) => {
                    const productAmt = Math.max(0, (sub.subtotalKES ?? 0) - (sub.discountKES ?? 0));
                    const deliveryAmt = Math.max(0, sub.deliveryFeeKES ?? 0);
                    const totalPaid = productAmt + deliveryAmt;
                    const prodRatePct = sub.commissionRate ?? 6;
                    const shipRatePct = 6;
                    const prodComm = Math.round(productAmt * (prodRatePct / 100));
                    const shipComm = Math.round(deliveryAmt * (shipRatePct / 100));
                    const totalComm = prodComm + shipComm;
                    const sellerNet = Math.max(0, totalPaid - totalComm);
                    const escrowStatus = ['Cancelled', 'Returned'].includes(sub.status)
                      ? 'Refunded'
                      : ['Delivered', 'Picked by Buyer'].includes(sub.status)
                        ? 'Released'
                        : 'Held';
                    return (
                    <div key={sub.id} className="p-3 space-y-2 text-[12.5px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-[#1D2327] dark:text-white">Sold by {sub.sellerName}</div>
                          <div className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA] tabular-nums">
                            {sub.items.length} item(s) · Product {formatKES(productAmt)} + Delivery {formatKES(deliveryAmt)} = Buyer Paid {formatKES(totalPaid)}
                          </div>
                          <div className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA] tabular-nums">
                            Less {prodRatePct}% product ({formatKES(prodComm)}) + {shipRatePct}% shipping ({formatKES(shipComm)}) = Bonlee Comm {formatKES(totalComm)} · Seller Net <strong className="text-[#15803D] dark:text-[#4ADE80]">{formatKES(sellerNet)}</strong> · Escrow: <strong>{escrowStatus}</strong>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <WpStatusText status={sub.status} />
                          {canManage && !['Cancelled', 'Returned', 'Delivered', 'Picked by Buyer'].includes(sub.status) && (
                            <button type="button" onClick={() => handleSuborderRefundCancel(sub, 'Cancelled')} className="text-red-600 dark:text-red-400 hover:underline text-[12px] cursor-pointer">
                              Cancel &amp; Restore Stock
                            </button>
                          )}
                        </div>
                      </div>
                      {(canManage || canEdit) && !['Cancelled', 'Returned', 'Delivered', 'Picked by Buyer'].includes(sub.status) && (
                        <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-[#EAEAEA] dark:border-white/5 text-[11.5px]">
                          <span className="font-semibold text-[#646970] dark:text-[#A0A5AA]">Delivery Method:</span>
                          <select
                            defaultValue={sub.deliveryMethod === 'pickup' ? 'pickup' : 'standard'}
                            onChange={async (e) => {
                              const nextDelivery = e.target.value as 'standard' | 'pickup';
                              const nextFulfil =
                                nextDelivery === 'pickup'
                                  ? 'pickup_station'
                                  : sub.fulfilmentMethod === 'pickup_station'
                                    ? 'adbay_courier'
                                    : sub.fulfilmentMethod || 'adbay_courier';
                              try {
                                await updateSuborderAndDeliveryStatus({
                                  suborder: sub,
                                  nextStatus: sub.status,
                                  actorRole: 'admin',
                                  actorUid,
                                  actorName: actorEmail,
                                  deliveryMethod: nextDelivery,
                                  fulfilmentMethod: nextFulfil,
                                });
                                await logAudit('suborder_delivery_method_updated', 'suborders', sub.id, `${sub.orderNumber} -> ${nextDelivery}`);
                                showToast('Suborder delivery method updated');
                              } catch (err) {
                                showToast(err instanceof Error ? err.message : 'Unable to update delivery method.', 'error');
                              }
                            }}
                            className="h-[28px] px-2 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] bg-white dark:bg-[#1E1E1E] text-[11.5px]"
                          >
                            <option value="standard">Home Delivery</option>
                            <option value="pickup">Pick-Up Station</option>
                          </select>
                          <span className="font-semibold text-[#646970] dark:text-[#A0A5AA] ml-1">Fulfilment:</span>
                          <select
                            defaultValue={sub.fulfilmentMethod || 'adbay_courier'}
                            onChange={async (e) => {
                              const nextFulfil = e.target.value as NonNullable<Suborder['fulfilmentMethod']>;
                              try {
                                await updateSuborderAndDeliveryStatus({
                                  suborder: sub,
                                  nextStatus: sub.status,
                                  actorRole: 'admin',
                                  actorUid,
                                  actorName: actorEmail,
                                  fulfilmentMethod: nextFulfil,
                                });
                                await logAudit('suborder_fulfilment_updated', 'suborders', sub.id, `${sub.orderNumber} -> ${nextFulfil}`);
                                showToast('Suborder fulfilment method updated');
                              } catch (err) {
                                showToast(err instanceof Error ? err.message : 'Unable to update fulfilment method.', 'error');
                              }
                            }}
                            className="h-[28px] px-2 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] bg-white dark:bg-[#1E1E1E] text-[11.5px]"
                          >
                            <option value="adbay_courier">Bonlee Managed Courier</option>
                            <option value="seller_managed">Seller Managed</option>
                            <option value="logistics_partner">Logistics Partner</option>
                            <option value="pickup_station">Pick-Up Station</option>
                            <option value="third_party">Third-Party Carrier</option>
                          </select>
                        </div>
                      )}
                    </div>
                    );
                  })}
              </div>
            </div>
          </div>
        )}
      </WpDetailModal>
    </div>
  );
}
