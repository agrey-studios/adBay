import { useState } from 'react';
import {
  Baby,
  Briefcase,
  Car,
  Dumbbell,
  HeartPulse,
  Laptop,
  Shirt,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  Sofa,
  Sparkles,
  Tag,
  Tv,
  Utensils,
} from 'lucide-react';
import type { Category } from '../../types/marketplace';

const ICON_MAP = {
  Smartphone,
  Laptop,
  Tv,
  Shirt,
  ShoppingBag,
  Sofa,
  Utensils,
  Sparkles,
  HeartPulse,
  Baby,
  Dumbbell,
  Car,
  Briefcase,
  ShoppingBasket,
  Tag,
} as const;

interface CategoryIconProps {
  category: Pick<Category, 'name' | 'imageUrl' | 'iconName'>;
  className?: string;
  iconClassName?: string;
  rounded?: 'full' | 'md' | 'sm';
}

export function CategoryIcon({
  category,
  className = 'w-4 h-4',
  iconClassName = 'w-3 h-3',
  rounded = 'full',
}: CategoryIconProps) {
  const [imgError, setImgError] = useState(false);
  const radiusCls =
    rounded === 'full' ? 'rounded-full' : rounded === 'md' ? 'rounded-[6px]' : 'rounded-[4px]';

  if (category.imageUrl && !imgError) {
    return (
      <img
        src={category.imageUrl}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${className} ${radiusCls} object-cover shrink-0 bg-white/90`}
      />
    );
  }

  const IconComp =
    (category.iconName && ICON_MAP[category.iconName as keyof typeof ICON_MAP]) || Tag;

  return (
    <span
      aria-hidden="true"
      className={`${className} ${radiusCls} inline-flex items-center justify-center shrink-0`}
    >
      <IconComp className={iconClassName} />
    </span>
  );
}
