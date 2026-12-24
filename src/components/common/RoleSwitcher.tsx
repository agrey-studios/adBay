import { useNavigate } from 'react-router-dom';
import {
  Check,
  MapPin,
  ShieldCheck,
  Store,
  Truck,
  User as UserIcon,
} from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import type { ActiveRoleOption } from '../../lib/rbac';

interface RoleSwitcherProps {
  currentRoleId?: string;
  onSwitched?: () => void;
  compact?: boolean;
}

function getRoleIcon(id: string) {
  switch (id) {
    case 'admin':
      return ShieldCheck;
    case 'seller':
      return Store;
    case 'logistics':
    case 'courier':
      return Truck;
    case 'station':
      return MapPin;
    default:
      return UserIcon;
  }
}

export function RoleSwitcher({ currentRoleId, onSwitched, compact = false }: RoleSwitcherProps) {
  const navigate = useNavigate();
  const { availableRoleOptions, activeRole, setActiveRole } = useMarketplace();

  if (availableRoleOptions.length <= 1) return null;

  const resolvedCurrent = currentRoleId || activeRole;

  const handlePick = (opt: ActiveRoleOption) => {
    setActiveRole(opt.id);
    onSwitched?.();
    navigate(opt.route);
  };

  return (
    <div className={compact ? 'space-y-1' : 'border-t border-b border-[#EEF0EC] dark:border-white/10 py-1.5 my-1'}>
      <div className="px-3.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#666666] dark:text-[#A3A3A3]">
        Switch Active Dashboard
      </div>
      <div className="space-y-0.5 px-1.5">
        {availableRoleOptions.map((opt) => {
          const Icon = getRoleIcon(opt.id);
          const isCurrent = resolvedCurrent === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handlePick(opt)}
              className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-[7px] text-left transition-colors cursor-pointer ${
                isCurrent
                  ? 'bg-[#171717] text-white font-bold dark:bg-[#262626]'
                  : 'text-[#171717] hover:bg-[#F3F5F2] dark:text-white/85 dark:hover:bg-[#2A2A2A]'
              }`}
            >
              <Icon
                className={`w-3.5 h-3.5 shrink-0 ${
                  isCurrent ? 'text-[#9DFC03]' : 'text-[#15803D] dark:text-[#9DFC03]'
                }`}
              />
              <span className="flex-1 min-w-0">
                <span className="block text-[12px] font-semibold leading-tight">{opt.label}</span>
                {!compact && (
                  <span
                    className={`block text-[10.5px] leading-snug line-clamp-2 mt-0.5 ${
                      isCurrent ? 'text-white/75' : 'text-[#666666] dark:text-[#A3A3A3]'
                    }`}
                  >
                    {opt.description}
                  </span>
                )}
              </span>
              {isCurrent && <Check className="w-3.5 h-3.5 text-[#9DFC03] shrink-0" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
