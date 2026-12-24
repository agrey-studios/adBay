import { useMemo, useState } from 'react';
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
import { useMarketplace } from '../../context/MarketplaceContext';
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
  category: Pick<Category, 'name' | 'imageUrl' | 'iconName'> & {
    id?: string;
    slug?: string;
  };
  className?: string;
  iconClassName?: string;
  rounded?: 'full' | 'md' | 'sm';
}

export function CategoryIcon({
  category,
  className = 'w-5 h-5',
  iconClassName = 'w-3 h-3',
  rounded = 'full',
}: CategoryIconProps) {
  const { products } = useMarketplace();
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const radiusCls =
    rounded === 'full' ? 'rounded-full' : rounded === 'md' ? 'rounded-[6px]' : 'rounded-[4px]';

  const resolvedSrc = useMemo(() => {
    if (category.imageUrl && category.imageUrl.trim()) {
      return category.imageUrl.trim();
    }
    const idKey = category.id?.toLowerCase();
    const slugKey = category.slug?.toLowerCase();
    const match = products.find((p) => {
      if (!p.images?.[0]) return false;
      const pCat = (p.categoryId || '').toLowerCase();
      return (idKey && pCat === idKey) || (slugKey && pCat === slugKey);
    });
    return match?.images?.[0] || '';
  }, [category.imageUrl, category.id, category.slug, products]);

  if (resolvedSrc && failedSrc !== resolvedSrc) {
    return (
      <img
        src={resolvedSrc}
        alt={category.name}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailedSrc(resolvedSrc)}
        className={`${className} ${radiusCls} object-cover shrink-0 bg-white`}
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
