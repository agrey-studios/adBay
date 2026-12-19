import React, { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { Shield, UserPlus, Users } from 'lucide-react';
import { db } from '../../lib/firebase';
import { useConfirmAction } from '../../context/ConfirmActionContext';
import { ORG_PERMISSION_LABELS, ORG_STAFF_ROLES, getOrgRoleMeta } from '../../lib/logisticsRbac';
import {
  addLogisticsStaffMember,
  updateLogisticsStaffMember,
} from '../../services/logisticsService';
import type {
  LogisticsBranch,
  LogisticsCompany,
  LogisticsStaff,
  OrgStaffRole,
  PickupStation,
} from '../../types/logistics';

interface OrgStaffManagerTabProps {
  company: LogisticsCompany;
  currentUserUid: string;
  currentUserName: string;
  branches?: LogisticsBranch[];
  stations?: PickupStation[];
  onNotify?: (text: string, type?: 'success' | 'error' | 'info') => void;
}

export function OrgStaffManagerTab({
  company,
  currentUserUid,
  currentUserName,
  branches = [],
  stations = [],
  onNotify,
}: OrgStaffManagerTabProps) {
  const { confirmAction } = useConfirmAction();
  const [memberships, setMemberships] = useState<LogisticsStaff[]>([]);
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [roleId, setRoleId] = useState<OrgStaffRole>('dispatch_officer');
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);
  const [selectedStationIds, setSelectedStationIds] = useState<string[]>([]);
  const [inviting, setInviting] = useState(false);

  useEffect(() => {
    const q = query(collection(db, 'logistics_staff'), where('companyId', '==', company.id));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMemberships(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LogisticsStaff, 'id'>) }))
        );
      },
      () => setMemberships([])
    );
    return () => unsub();
  }, [company.id]);

  const activeRoleMeta = ORG_STAFF_ROLES.find((r) => r.id === roleId);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberName.trim() || !memberEmail.trim()) return;
    const confirmed = await confirmAction({
      title: 'Invite Organisation Staff Member',
      message: `Invite ${memberName.trim()} (${memberEmail.trim()}) as ${activeRoleMeta?.label || roleId}?`,
      confirmLabel: 'Send Invite',
    });
    if (!confirmed) return;
    setInviting(true);
    try {
      await addLogisticsStaffMember({
        company,
        memberEmail: memberEmail.trim(),
        memberName: memberName.trim(),
        roleId,
        roleLabel: activeRoleMeta?.label || roleId,
        assignedBranchIds: selectedBranchIds,
        assignedStationIds: selectedStationIds,
        invitedByUid: currentUserUid,
        invitedByName: currentUserName,
      });
      onNotify?.(`Invited ${memberName.trim()} as ${activeRoleMeta?.label || roleId}`);
      setMemberName('');
      setMemberEmail('');
      setSelectedBranchIds([]);
      setSelectedStationIds([]);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to invite staff member', 'error');
    } finally {
      setInviting(false);
    }
  };

  const toggleSelection = (id: string, current: string[], setter: (next: string[]) => void) => {
    setter(current.includes(id) ? current.filter((x) => x !== id) : [...current, id]);
  };

  return (
    <div className="space-y-4 text-[13px]">
      <form
        onSubmit={handleInvite}
        className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3"
      >
        <div>
          <h2 className="text-[15.5px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <UserPlus className="w-4 h-4 text-[#0F172A] dark:text-[#9dfc03]" />
            <span>Invite Organisation Staff Member ({company.companyName} Isolation)</span>
          </h2>
          <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
            Assign one of 9 logistics staff roles. Staff gain scoped access only to {company.companyName} records.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Employee Full Name *
            </label>
            <input
              type="text"
              required
              value={memberName}
              onChange={(e) => setMemberName(e.target.value)}
              placeholder="e.g. Samuel Mwangi"
              className="w-full h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Employee Account Email *
            </label>
            <input
              type="email"
              required
              value={memberEmail}
              onChange={(e) => setMemberEmail(e.target.value)}
              placeholder="staff@company.co.ke"
              className="w-full h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Organisation Role *
            </label>
            <select
              value={roleId}
              onChange={(e) => setRoleId(e.target.value as OrgStaffRole)}
              className="w-full h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white"
            >
              {ORG_STAFF_ROLES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {activeRoleMeta && (
          <div className="p-2.5 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[6px] space-y-1.5">
            <p className="text-[12px] font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-[#0F172A] dark:text-[#9dfc03]" />
              <span>{activeRoleMeta.label}:</span>
              <span className="font-normal text-slate-600 dark:text-[#B3B3B3]">{activeRoleMeta.description}</span>
            </p>
            <div className="flex flex-wrap gap-1">
              {activeRoleMeta.permissions.map((perm) => (
                <span
                  key={perm}
                  className="px-2 py-0.5 rounded bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 text-[10.5px] font-medium text-slate-700 dark:text-[#D4D4D4]"
                >
                  {ORG_PERMISSION_LABELS[perm] || perm}
                </span>
              ))}
            </div>
          </div>
        )}

        {branches.length > 0 && (
          <div className="space-y-1">
            <p className="text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3]">
              Assign Specific Branches (optional)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {branches.map((b) => {
                const picked = selectedBranchIds.includes(b.id);
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => toggleSelection(b.id, selectedBranchIds, setSelectedBranchIds)}
                    className={`px-2.5 py-1 rounded-[6px] text-[11.5px] font-semibold border ${
                      picked
                        ? 'bg-[#9dfc03] border-[#9dfc03] text-[#0F172A]'
                        : 'bg-slate-50 dark:bg-[#242424] border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#B3B3B3]'
                    }`}
                  >
                    {b.name} ({b.county})
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {stations.length > 0 && (
          <div className="space-y-1">
            <p className="text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3]">
              Assign Specific Pickup Stations (optional)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {stations.map((st) => {
                const picked = selectedStationIds.includes(st.id);
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => toggleSelection(st.id, selectedStationIds, setSelectedStationIds)}
                    className={`px-2.5 py-1 rounded-[6px] text-[11.5px] font-semibold border ${
                      picked
                        ? 'bg-[#9dfc03] border-[#9dfc03] text-[#0F172A]'
                        : 'bg-slate-50 dark:bg-[#242424] border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#B3B3B3]'
                    }`}
                  >
                    {st.name} ({st.town})
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={inviting}
          className="px-4 py-2 bg-[#9dfc03] hover:bg-[#8de600] disabled:opacity-50 text-[#0F172A] font-bold rounded-[6px]"
        >
          {inviting ? 'Sending Invite...' : 'Invite & Provision Staff Account'}
        </button>
      </form>

      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3">
        <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Users className="w-4 h-4 text-[#0F172A] dark:text-[#9dfc03]" />
          <span>Organisation Staff Roster ({memberships.length})</span>
        </h3>
        {memberships.length === 0 ? (
          <p className="text-[12.5px] text-slate-500 dark:text-[#B3B3B3]">
            No employee accounts added yet. Invite operations managers, dispatchers, station clerks, or drivers above.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
            {memberships.map((m) => (
              <div
                key={m.id}
                className="h-full flex flex-col justify-between p-3 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] gap-2"
              >
                <div className="space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">{m.memberName}</p>
                      <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">{m.memberEmail}</p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                        m.status === 'active'
                          ? 'bg-[#9dfc03] text-[#0F172A]'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {m.status}
                    </span>
                  </div>
                  <p className="text-[12px] font-semibold text-slate-700 dark:text-[#D4D4D4]">
                    Role: {m.roleLabel}
                  </p>
                  {!m.memberUid && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300">
                      Pending first verified login claim
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-white/10 mt-auto">
                  <select
                    value={m.roleId}
                    onChange={async (e) => {
                      const nextRole = e.target.value as OrgStaffRole;
                      const meta = getOrgRoleMeta(nextRole);
                      const confirmed = await confirmAction({
                        title: 'Change Staff Role',
                        message: `Change ${m.memberName}'s role to ${meta?.label || nextRole}?`,
                        confirmLabel: 'Update Role',
                      });
                      if (!confirmed) return;
                      updateLogisticsStaffMember({
                        staffId: m.id,
                        updates: {
                          roleId: nextRole,
                          roleLabel: meta?.label || nextRole,
                          permissions: meta?.permissions || [],
                        },
                      }).then(() => onNotify?.(`Updated role for ${m.memberName}`));
                    }}
                    className="h-8 px-2 border border-slate-200 dark:border-white/15 rounded-[6px] bg-white dark:bg-[#181818] text-[11.5px] text-slate-900 dark:text-white"
                  >
                    {ORG_STAFF_ROLES.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>

                  {m.status === 'active' ? (
                    <button
                      type="button"
                      onClick={async () => {
                        const confirmed = await confirmAction({
                          title: 'Suspend Staff Member',
                          message: `Suspend access for ${m.memberName}?`,
                          confirmLabel: 'Suspend',
                          destructive: true,
                        });
                        if (!confirmed) return;
                        updateLogisticsStaffMember({
                          staffId: m.id,
                          updates: { status: 'suspended' },
                        }).then(() => onNotify?.(`Suspended ${m.memberName}`, 'info'));
                      }}
                      className="px-2.5 py-1 border border-amber-300 text-amber-800 dark:text-amber-300 rounded-[6px] text-[11.5px] font-semibold"
                    >
                      Suspend
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        const confirmed = await confirmAction({
                          title: 'Reactivate Staff Member',
                          message: `Restore active access for ${m.memberName}?`,
                          confirmLabel: 'Reactivate',
                        });
                        if (!confirmed) return;
                        updateLogisticsStaffMember({
                          staffId: m.id,
                          updates: { status: 'active' },
                        }).then(() => onNotify?.(`Reactivated ${m.memberName}`));
                      }}
                      className="px-2.5 py-1 bg-[#9dfc03] text-[#0F172A] rounded-[6px] text-[11.5px] font-bold"
                    >
                      Reactivate
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={async () => {
                      const confirmed = await confirmAction({
                        title: 'Revoke Staff Access',
                        message: `Permanently revoke logistics portal access for ${m.memberName}?`,
                        confirmLabel: 'Revoke Access',
                        destructive: true,
                      });
                      if (!confirmed) return;
                      updateLogisticsStaffMember({
                        staffId: m.id,
                        updates: { status: 'revoked' },
                      }).then(() => onNotify?.(`Revoked access for ${m.memberName}`, 'info'));
                    }}
                    className="px-2.5 py-1 border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[6px] text-[11.5px] font-semibold ml-auto"
                  >
                    Revoke
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
