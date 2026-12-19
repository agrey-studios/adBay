import React, { useEffect, useMemo, useState } from 'react';
import { Check, Search, Shield, Trash2, UserCheck, UserPlus, Users } from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { useConfirmAction } from '../../context/ConfirmActionContext';
import {
  getPortalPermissionLabel,
  getPortalRoleMeta,
  getPortalRolePermissions,
  getPortalRoles,
} from '../../lib/portalRbac';
import type { PickupStation } from '../../types/logistics';
import { PortalMembership, PortalType } from '../../types/marketplace';

interface PortalTeamTabProps {
  portalType: PortalType;
  entityId: string;
  entityName: string;
  ownerId: string;
  ownerName?: string;
  ownerEmail?: string;
  isPlatformAdmin?: boolean;
  canManageTeam: boolean;
  currentUserUid: string;
  currentUserName: string;
  stations?: PickupStation[];
  showToast: (text: string, type?: 'success' | 'error' | 'info') => void;
  onStaffUidsChanged?: (uids: string[]) => Promise<void> | void;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export function PortalTeamTab({
  portalType,
  entityId,
  entityName,
  ownerId,
  ownerName,
  ownerEmail,
  isPlatformAdmin = false,
  canManageTeam,
  currentUserUid,
  currentUserName,
  stations = [],
  showToast,
  onStaffUidsChanged,
}: PortalTeamTabProps) {
  const { confirmAction } = useConfirmAction();
  const availableRoles = useMemo(
    () => getPortalRoles(portalType).filter((r) => r.id !== 'owner'),
    [portalType]
  );

  const [memberships, setMemberships] = useState<PortalMembership[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');

  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberUidInput, setMemberUidInput] = useState('');
  const [selectedRoleId, setSelectedRoleId] = useState<string>(availableRoles[0]?.id || '');
  const [selectedStationIds, setSelectedStationIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!availableRoles.some((r) => r.id === selectedRoleId)) {
      setSelectedRoleId(availableRoles[0]?.id || '');
    }
  }, [availableRoles, selectedRoleId]);

  useEffect(() => {
    if (!entityId || !currentUserUid) {
      setMemberships([]);
      return;
    }

    const qRef =
      isPlatformAdmin || entityId === currentUserUid
        ? query(collection(db, 'portalMemberships'), where('entityId', '==', entityId))
        : ownerId === currentUserUid
          ? query(
              collection(db, 'portalMemberships'),
              where('entityId', '==', entityId),
              where('ownerId', '==', currentUserUid)
            )
          : query(
              collection(db, 'portalMemberships'),
              where('entityId', '==', entityId),
              where('memberUid', '==', currentUserUid)
            );

    const unsub = onSnapshot(
      qRef,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PortalMembership, 'id'>) }))
          .filter((m) => m.portalType === portalType)
          .sort((a, b) => a.memberName.localeCompare(b.memberName));
        setMemberships(list);
      },
      (err) => {
        if ((err as { code?: string }).code === 'permission-denied') {
          handleFirestoreError(err, OperationType.LIST, 'portalMemberships');
        }
      }
    );

    return () => unsub();
  }, [entityId, portalType, ownerId, currentUserUid, isPlatformAdmin]);

  const selectedRoleMeta = useMemo(
    () => getPortalRoleMeta(portalType, selectedRoleId) || availableRoles[0],
    [portalType, selectedRoleId, availableRoles]
  );

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return memberships.filter((m) => {
      if (roleFilter !== 'all' && m.roleId !== roleFilter) return false;
      if (!q) return true;
      return `${m.memberName} ${m.memberEmail} ${m.roleLabel} ${m.memberUid || ''}`.toLowerCase().includes(q);
    });
  }, [memberships, search, roleFilter]);

  const syncStationsWithMembers = async (nextMembers: PortalMembership[]) => {
    if (portalType !== 'logistics' || stations.length === 0) return;
    await Promise.allSettled(
      stations.flatMap((st) =>
        nextMembers
          .filter(
            (m) =>
              m.status === 'active' &&
              Array.isArray(m.assignedStationIds) &&
              m.assignedStationIds.includes(st.id)
          )
          .map((m) =>
            setDoc(
              doc(db, 'pickup_station_staff', `${st.id}_${m.id}`),
              {
                stationId: st.id,
                stationName: st.name,
                companyId: st.companyId || entityId,
                ownerUid: ownerId,
                memberEmail: m.memberEmail,
                memberName: m.memberName,
                ...(m.memberUid ? { memberUid: m.memberUid } : {}),
                roleId: m.roleId === 'station_clerk' ? 'station_clerk' : 'station_manager',
                roleLabel: m.roleLabel,
                permissions: ['org:overview', 'station:receiving', 'station:inventory', 'station:collection'],
                status: 'active',
                invitedByUid: currentUserUid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            ).catch(() => {})
          )
      )
    );
  };

  const emitStaffSync = async (nextMembers: PortalMembership[]) => {
    const uids = Array.from(
      new Set(
        nextMembers
          .filter((m) => m.status === 'active' && m.memberUid && VALID_ID_RE.test(m.memberUid))
          .map((m) => m.memberUid as string)
      )
    ).slice(0, 25);
    if (onStaffUidsChanged) {
      await onStaffUidsChanged(uids);
    }
    await syncStationsWithMembers(nextMembers);
  };

  const handleAssignMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageTeam) {
      showToast('Your role does not allow managing team assignments.', 'error');
      return;
    }

    const cleanName = memberName.trim();
    const cleanEmail = memberEmail.trim().toLowerCase();
    const cleanUid = memberUidInput.trim();
    const roleMeta = selectedRoleMeta;

    if (cleanName.length < 2 || cleanName.length > 120) {
      showToast('Enter a team member full name (2–120 characters).', 'error');
      return;
    }
    if (!cleanEmail.includes('@') || cleanEmail.length < 3 || cleanEmail.length > 200) {
      showToast('Enter a valid email address for the team member.', 'error');
      return;
    }
    if (cleanUid && !VALID_ID_RE.test(cleanUid)) {
      showToast('User UID must only contain letters, numbers, hyphens, or underscores.', 'error');
      return;
    }
    if (!roleMeta) {
      showToast('Select a valid role.', 'error');
      return;
    }
    if (memberships.some((m) => m.memberEmail === cleanEmail && m.status === 'active')) {
      showToast('An active team assignment already exists for this email.', 'error');
      return;
    }

    const safeEntityPart = entityId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 36) || 'entity';
    const membershipId = `${portalType}_${safeEntityPart}_${Date.now().toString(36)}`;
    const permissions = getPortalRolePermissions(portalType, roleMeta.id);
    const cleanedStationIds =
      portalType === 'logistics' ? selectedStationIds.filter((id) => VALID_ID_RE.test(id)).slice(0, 40) : [];

    const confirmed = await confirmAction({
      title: 'Assign Portal Team Member',
      message: `Grant ${cleanName} (${cleanEmail}) the "${roleMeta.label}" role on ${entityName}?`,
      confirmLabel: 'Assign Role',
    });
    if (!confirmed) return;

    setSubmitting(true);
    try {
      const batch = writeBatch(db);
      const docData: Record<string, unknown> = {
        portalType,
        entityId,
        entityName: entityName.slice(0, 140),
        ownerId,
        memberEmail: cleanEmail,
        memberName: cleanName,
        roleId: roleMeta.id,
        roleLabel: roleMeta.label,
        permissions,
        ...(cleanedStationIds.length > 0 ? { assignedStationIds: cleanedStationIds } : {}),
        status: 'active',
        assignedBy: currentUserUid,
        assignedByName: currentUserName.slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanUid) {
        docData.memberUid = cleanUid;
      }

      batch.set(doc(db, 'portalMemberships', membershipId), docData);

      if (cleanUid) {
        batch.set(doc(db, 'portalAccess', `${entityId}_${cleanUid}`), {
          membershipId,
          portalType,
          entityId,
          memberUid: cleanUid,
          roleId: roleMeta.id,
          permissions,
          ...(cleanedStationIds.length > 0 ? { assignedStationIds: cleanedStationIds } : {}),
          status: 'active',
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();

      const optimisticNext: PortalMembership[] = [
        ...memberships,
        {
          id: membershipId,
          portalType,
          entityId,
          entityName,
          ownerId,
          memberEmail: cleanEmail,
          memberName: cleanName,
          memberUid: cleanUid || undefined,
          roleId: roleMeta.id,
          roleLabel: roleMeta.label,
          permissions,
          ...(cleanedStationIds.length > 0 ? { assignedStationIds: cleanedStationIds } : {}),
          status: 'active',
          assignedBy: currentUserUid,
          assignedByName: currentUserName,
        },
      ];
      await emitStaffSync(optimisticNext);

      setMemberName('');
      setMemberEmail('');
      setMemberUidInput('');
      setSelectedStationIds([]);
      showToast(
        cleanUid
          ? `Assigned ${cleanName} as ${roleMeta.label}`
          : `Invited ${cleanName} (${roleMeta.label}) — activates automatically when they sign in`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'portalMemberships');
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangeMemberRole = async (m: PortalMembership, nextRoleId: string) => {
    if (!canManageTeam) return;
    const nextMeta = getPortalRoleMeta(portalType, nextRoleId);
    if (!nextMeta) return;
    const confirmed = await confirmAction({
      title: 'Update Team Member Role',
      message: `Change ${m.memberName}'s portal role to ${nextMeta.label}?`,
      confirmLabel: 'Update Role',
    });
    if (!confirmed) return;
    const nextPerms = nextMeta.permissions;

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'portalMemberships', m.id), {
        roleId: nextMeta.id,
        roleLabel: nextMeta.label,
        permissions: nextPerms,
        assignedBy: currentUserUid,
        assignedByName: currentUserName.slice(0, 120),
        updatedAt: serverTimestamp(),
      });
      if (m.memberUid && VALID_ID_RE.test(m.memberUid)) {
        batch.set(doc(db, 'portalAccess', `${entityId}_${m.memberUid}`), {
          membershipId: m.id,
          portalType,
          entityId,
          memberUid: m.memberUid,
          roleId: nextMeta.id,
          permissions: nextPerms,
          ...(Array.isArray(m.assignedStationIds) && m.assignedStationIds.length > 0
            ? { assignedStationIds: m.assignedStationIds }
            : {}),
          status: m.status,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      showToast(`Updated ${m.memberName} to ${nextMeta.label}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `portalMemberships/${m.id}`);
    }
  };

  const handleToggleMemberStation = async (m: PortalMembership, stationId: string) => {
    if (!canManageTeam || portalType !== 'logistics') return;
    const current = Array.isArray(m.assignedStationIds) ? m.assignedStationIds : [];
    const nextStationIds = current.includes(stationId)
      ? current.filter((id) => id !== stationId)
      : [...current, stationId].slice(0, 40);
    const stName = stations.find((s) => s.id === stationId)?.name || 'pickup station';
    const confirmed = await confirmAction({
      title: nextStationIds.includes(stationId) ? 'Assign Staff to Station' : 'Unassign Staff from Station',
      message: `${nextStationIds.includes(stationId) ? 'Assign' : 'Remove'} ${m.memberName} ${nextStationIds.includes(stationId) ? 'to' : 'from'} ${stName}?`,
      confirmLabel: 'Confirm',
    });
    if (!confirmed) return;

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'portalMemberships', m.id), {
        assignedStationIds: nextStationIds,
        updatedAt: serverTimestamp(),
      });
      if (m.memberUid && VALID_ID_RE.test(m.memberUid)) {
        batch.set(doc(db, 'portalAccess', `${entityId}_${m.memberUid}`), {
          membershipId: m.id,
          portalType,
          entityId,
          memberUid: m.memberUid,
          roleId: m.roleId,
          permissions: m.permissions,
          assignedStationIds: nextStationIds,
          status: m.status,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      const updated = memberships.map((item) =>
        item.id === m.id ? { ...item, assignedStationIds: nextStationIds } : item
      );
      await emitStaffSync(updated);
      const stName = stations.find((s) => s.id === stationId)?.name || 'pickup station';
      showToast(
        nextStationIds.includes(stationId)
          ? `Assigned ${m.memberName} to ${stName}`
          : `Unassigned ${m.memberName} from ${stName}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `portalMemberships/${m.id}`);
    }
  };

  const handleToggleMemberStatus = async (m: PortalMembership) => {
    if (!canManageTeam) return;
    const nextStatus: PortalMembership['status'] = m.status === 'active' ? 'revoked' : 'active';
    const confirmed = await confirmAction({
      title: nextStatus === 'active' ? 'Activate Team Member' : 'Suspend Team Member',
      message: `${nextStatus === 'active' ? 'Restore portal access' : 'Suspend portal access'} for ${m.memberName}?`,
      confirmLabel: nextStatus === 'active' ? 'Activate' : 'Suspend',
      destructive: nextStatus !== 'active',
    });
    if (!confirmed) return;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'portalMemberships', m.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      if (m.memberUid && VALID_ID_RE.test(m.memberUid)) {
        batch.set(doc(db, 'portalAccess', `${entityId}_${m.memberUid}`), {
          membershipId: m.id,
          portalType,
          entityId,
          memberUid: m.memberUid,
          roleId: m.roleId,
          permissions: m.permissions,
          ...(Array.isArray(m.assignedStationIds) && m.assignedStationIds.length > 0
            ? { assignedStationIds: m.assignedStationIds }
            : {}),
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      const updated = memberships.map((item) =>
        item.id === m.id ? { ...item, status: nextStatus } : item
      );
      await emitStaffSync(updated);
      showToast(`${m.memberName} access ${nextStatus === 'active' ? 'restored' : 'suspended'}`, nextStatus === 'active' ? 'success' : 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `portalMemberships/${m.id}`);
    }
  };

  const handleRemoveMember = async (m: PortalMembership) => {
    if (!canManageTeam) return;
    const confirmed = await confirmAction({
      title: 'Remove Team Member',
      message: `Remove ${m.memberName} from ${entityName}? They will lose portal access immediately.`,
      confirmLabel: 'Remove Member',
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await deleteDoc(doc(db, 'portalMemberships', m.id));
      if (m.memberUid && VALID_ID_RE.test(m.memberUid)) {
        await deleteDoc(doc(db, 'portalAccess', `${entityId}_${m.memberUid}`)).catch(() => {});
      }
      const updated = memberships.filter((item) => item.id !== m.id);
      await emitStaffSync(updated);
      showToast(`Removed ${m.memberName} from ${entityName}`, 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `portalMemberships/${m.id}`);
    }
  };

  const inputClass =
    'h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[13px] focus:outline-none focus:border-[#1DB954]';

  return (
    <div className="space-y-4 text-[13px]">
      {/* Role Directory */}
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
              <span>Team &amp; Portal Role Assignments — {entityName}</span>
            </h2>
            <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
              Delegate scoped responsibilities across {portalType === 'seller' ? 'catalog, inventory, fulfilment, finance, and support' : 'dispatch, stations, route pricing, compliance, and administration'}.
            </p>
          </div>
          <span className="text-[12px] font-semibold text-slate-700 dark:text-[#D4D4D4] tabular-nums">
            {memberships.filter((m) => m.status === 'active').length + 1} Active Seats
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 items-stretch">
          {availableRoles.map((role) => (
            <div
              key={role.id}
              className="h-full flex flex-col p-3 rounded-[6px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-slate-900 dark:text-white text-[12.5px]">{role.label}</p>
                <span className="text-[11px] font-semibold text-[#15803D] dark:text-[#1DB954] tabular-nums">
                  {role.permissions.length} perms
                </span>
              </div>
              <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3] leading-snug flex-1">{role.description}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Assign New Team Member */}
      {canManageTeam && (
        <form
          onSubmit={handleAssignMember}
          className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none"
        >
          <h3 className="text-[14.5px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <UserPlus className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <span>Assign Person to Portal Role</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                Person Full Name *
              </label>
              <input
                type="text"
                required
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
                placeholder="e.g. Grace Wanjiku"
                className={`w-full ${inputClass}`}
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                Sign-In Email Address *
              </label>
              <input
                type="email"
                required
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                placeholder="staff@company.co.ke"
                className={`w-full ${inputClass}`}
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                Assigned Role *
              </label>
              <select
                value={selectedRoleId}
                onChange={(e) => setSelectedRoleId(e.target.value)}
                className={`w-full ${inputClass}`}
              >
                {availableRoles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                User UID (Optional)
              </label>
              <input
                type="text"
                value={memberUidInput}
                onChange={(e) => setMemberUidInput(e.target.value)}
                placeholder="Auto-links on sign in"
                className={`w-full font-mono text-[12px] ${inputClass}`}
              />
            </div>
          </div>

          {portalType === 'logistics' && stations.length > 0 && (
            <div className="p-2.5 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 space-y-1.5">
              <p className="text-[11.5px] font-semibold text-slate-700 dark:text-[#D4D4D4]">
                Assign to Pick Up Station(s) (recommended for Pickup Station Agents):
              </p>
              <div className="flex flex-wrap gap-2">
                {stations.map((st) => {
                  const checked = selectedStationIds.includes(st.id);
                  return (
                    <label
                      key={st.id}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[5px] border text-[11.5px] cursor-pointer ${
                        checked
                          ? 'bg-[#1DB954]/15 border-[#1DB954] text-[#15803D] dark:text-[#1DB954] font-semibold'
                          : 'bg-white dark:bg-[#181818] border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#D4D4D4]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedStationIds((prev) =>
                            checked ? prev.filter((id) => id !== st.id) : [...prev, st.id].slice(0, 40)
                          )
                        }
                        className="accent-[#1DB954]"
                      />
                      <span>
                        {st.name} ({st.town})
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {selectedRoleMeta && (
            <div className="p-2.5 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 space-y-1.5">
              <p className="text-[11.5px] font-semibold text-slate-700 dark:text-[#D4D4D4]">
                Permissions granted to {selectedRoleMeta.label}:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {selectedRoleMeta.permissions.map((perm) => (
                  <span
                    key={perm}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 text-[11px] text-slate-800 dark:text-[#D4D4D4]"
                  >
                    <Check className="w-3 h-3 text-[#15803D] dark:text-[#1DB954]" />
                    <span>{getPortalPermissionLabel(portalType, perm)}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
              Team members gain access immediately upon signing in with their assigned verified email.
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 text-black font-bold rounded-[6px] text-[12.5px]"
            >
              {submitting ? 'Assigning...' : 'Assign Portal Role'}
            </button>
          </div>
        </form>
      )}

      {/* Team Members Roster */}
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">
            Portal Staff Directory ({filteredMembers.length + 1})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, role..."
                className={`${inputClass} pl-8 w-48`}
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className={inputClass}
            >
              <option value="all">All Roles</option>
              {availableRoles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-white/10">
          {/* Primary Owner Row */}
          <div className="py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                <span>{ownerName || 'Account Owner'}</span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-[4px] bg-[#1DB954]/15 text-[#15803D] dark:text-[#1DB954]">
                  {portalType === 'seller' ? 'Store Owner' : 'Company Owner'}
                </span>
              </p>
              <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
                {ownerEmail || 'Primary owner account'} · UID: <span className="font-mono">{ownerId}</span>
              </p>
            </div>
            <span className="text-[11.5px] font-semibold text-slate-500 dark:text-[#B3B3B3]">
              Full Portal Access
            </span>
          </div>

          {filteredMembers.length === 0 ? (
            <p className="py-4 text-slate-500 dark:text-[#B3B3B3] text-[12.5px]">
              {memberships.length === 0
                ? 'No delegated team members assigned yet. Add staff above to split daily operations.'
                : 'No team assignments match your search or role filter.'}
            </p>
          ) : (
            filteredMembers.map((m) => (
              <div key={m.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-slate-900 dark:text-white">{m.memberName}</p>
                    <span className="px-2 py-0.5 rounded-[4px] bg-slate-100 dark:bg-[#242424] border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-slate-800 dark:text-white">
                      {m.roleLabel}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-[4px] text-[11px] font-semibold ${
                        m.status === 'active'
                          ? 'bg-emerald-50 dark:bg-[#1DB954]/15 text-[#15803D] dark:text-[#1DB954]'
                          : 'bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-400'
                      }`}
                    >
                      {m.status === 'active' ? 'Active' : 'Suspended'}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-[#B3B3B3]">
                      <UserCheck className="w-3 h-3" />
                      <span>{m.memberUid ? 'Account Linked' : 'Awaiting First Sign-In'}</span>
                    </span>
                  </div>
                  <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                    {m.memberEmail}
                    {m.memberUid ? ` · UID: ${m.memberUid}` : ''}
                    {m.assignedByName ? ` · Assigned by ${m.assignedByName}` : ''}
                  </p>
                  {portalType === 'logistics' && stations.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-[#B3B3B3]">
                        Stations:
                      </span>
                      {stations.map((st) => {
                        const activeForMember = (m.assignedStationIds || []).includes(st.id);
                        return canManageTeam ? (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => handleToggleMemberStation(m, st.id)}
                            className={`px-2 py-0.5 rounded-[4px] text-[10.5px] font-semibold border transition-colors ${
                              activeForMember
                                ? 'bg-[#1DB954]/15 border-[#1DB954] text-[#15803D] dark:text-[#1DB954]'
                                : 'bg-slate-50 dark:bg-[#242424] border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#B3B3B3]'
                            }`}
                          >
                            {activeForMember ? '✓ ' : '+ '}{st.name}
                          </button>
                        ) : activeForMember ? (
                          <span
                            key={st.id}
                            className="px-2 py-0.5 rounded-[4px] text-[10.5px] font-semibold bg-[#1DB954]/15 border border-[#1DB954]/40 text-[#15803D] dark:text-[#1DB954]"
                          >
                            {st.name}
                          </span>
                        ) : null;
                      })}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1">
                    {m.permissions.slice(0, 6).map((perm) => (
                      <span
                        key={perm}
                        className="px-1.5 py-0.5 rounded bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 text-[10.5px] text-slate-600 dark:text-[#B3B3B3]"
                      >
                        {getPortalPermissionLabel(portalType, perm)}
                      </span>
                    ))}
                    {m.permissions.length > 6 && (
                      <span className="px-1.5 py-0.5 text-[10.5px] text-slate-500 dark:text-[#B3B3B3]">
                        +{m.permissions.length - 6} more
                      </span>
                    )}
                  </div>
                </div>

                {canManageTeam && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      aria-label={`Change role for ${m.memberName}`}
                      value={m.roleId}
                      onChange={(e) => handleChangeMemberRole(m, e.target.value)}
                      className="h-8 px-2 border border-slate-200 dark:border-white/15 rounded-[6px] bg-white dark:bg-[#242424] text-slate-900 dark:text-white text-[12px]"
                    >
                      {availableRoles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleToggleMemberStatus(m)}
                      className="px-2.5 py-1 border border-slate-200 dark:border-white/15 rounded-[6px] text-[12px] font-medium text-slate-800 dark:text-white hover:bg-slate-50 dark:hover:bg-[#242424]"
                    >
                      {m.status === 'active' ? 'Suspend' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(m)}
                      className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-[6px]"
                      aria-label={`Remove ${m.memberName}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
