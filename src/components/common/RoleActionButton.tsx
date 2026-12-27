import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Store, Truck, ChevronDown } from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import { RoleSwitcher } from './RoleSwitcher';

interface RoleActionButtonProps {
  currentRoleId?: string;
  onNavigate?: () => void;
  className?: string;
}

/**
 * Single highest-priority role action pill button:
 * - Admin: "Admin Dashboard" (Purple pill) -> /admin
 * - Seller: "Go to Shop" (Green pill) -> seller store page (/store/:slug or /seller)
 * - Courier / Logistics: "Go to Dashboard" (Black pill) -> /courier or /logistics
 * - Customer: null (no button)
 * When a user holds multiple roles, shows a "Switch Dashboard" toggle below the pill.
 */
export function RoleActionButton({
  currentRoleId,
  onNavigate,
  className = '',
}: RoleActionButtonProps) {
  const {
    isAdmin,
    sellerProfile,
    hasSellerPortalAccess,
    courierProfile,
    logisticsProfile,
    hasLogisticsPortalAccess,
    stores,
    availableRoleOptions,
    setActiveRole,
  } = useMarketplace();
  const [showSwitcher, setShowSwitcher] = useState(false);

  const sellerStore = sellerProfile
    ? stores.find((s) => s.id === sellerProfile.id || s.ownerId === (sellerProfile.ownerId || sellerProfile.id))
    : undefined;

  let action: {
    roleId: string;
    label: string;
    subtext: string;
    to: string;
    pillClass: string;
    Icon: typeof ShieldCheck;
  } | null = null;

  if (isAdmin) {
    action = {
      roleId: 'admin',
      label: 'Admin Dashboard',
      subtext: 'Manage platform',
      to: '/admin',
      pillClass: 'bg-white hover:bg-[#E6F4EA] dark:bg-[#181818] dark:hover:bg-[#15803D]/20 text-[#171717] dark:text-white border-[1.5px] border-[#171717] dark:border-[#4ADE80]',
      Icon: ShieldCheck,
    };
  } else if (sellerProfile || hasSellerPortalAccess) {
    action = {
      roleId: 'seller',
      label: 'Go to Shop',
      subtext: 'View your store',
      to: sellerStore?.slug ? `/store/${sellerStore.slug}` : '/seller',
      pillClass: 'bg-[#15803D] hover:bg-[#166534] text-white',
      Icon: Store,
    };
  } else if (logisticsProfile || hasLogisticsPortalAccess || courierProfile) {
    const isLogistics = Boolean(logisticsProfile || hasLogisticsPortalAccess);
    action = {
      roleId: isLogistics ? 'logistics' : 'courier',
      label: 'Go to Dashboard',
      subtext: 'Deliveries / Shipments',
      to: isLogistics ? '/logistics' : '/courier',
      pillClass: 'bg-[#171717] hover:bg-[#262626] dark:bg-white dark:text-[#171717] dark:hover:bg-slate-200 text-white',
      Icon: Truck,
    };
  }

  if (!action) return null;

  const { Icon } = action;
  const hasMultipleRoles = availableRoleOptions.length > 1;

  return (
    <div className={`space-y-1.5 ${className}`}>
      <Link
        to={action.to}
        onClick={() => {
          setActiveRole(action!.roleId);
          onNavigate?.();
        }}
        className={`w-full rounded-full px-4 py-2 flex items-center justify-center gap-2 transition-colors shadow-xs ${action.pillClass}`}
      >
        <Icon className="w-[18px] h-[18px] shrink-0" />
        <span className="flex flex-col items-start leading-tight text-left min-w-0">
          <span className="text-[13px] font-bold whitespace-nowrap">{action.label}</span>
          <span className="text-[10.5px] opacity-85 whitespace-nowrap">{action.subtext}</span>
        </span>
      </Link>

      {hasMultipleRoles && (
        <div>
          <button
            type="button"
            onClick={() => setShowSwitcher((v) => !v)}
            className="w-full py-1 px-2 text-[11.5px] font-semibold text-[#15803D] dark:text-[#9DFC03] hover:underline inline-flex items-center justify-center gap-1 cursor-pointer"
          >
            <span>Switch Dashboard</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-150 ${showSwitcher ? 'rotate-180' : ''}`}
            />
          </button>
          {showSwitcher && (
            <div className="mt-1">
              <RoleSwitcher
                currentRoleId={currentRoleId}
                onSwitched={() => {
                  setShowSwitcher(false);
                  onNavigate?.();
                }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
