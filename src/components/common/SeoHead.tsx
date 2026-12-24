import { useEffect } from 'react';
import { useMarketplace } from '../../context/MarketplaceContext';
import { Product } from '../../types/marketplace';

interface SeoHeadProps {
  title: string;
  description: string;
  canonicalPath?: string;
  product?: Product;
}

export function SeoHead({ title, description, canonicalPath, product }: SeoHeadProps) {
  const { siteContent } = useMarketplace();
  const resolvedTitle = title || siteContent.seoDefaultTitle;
  const resolvedDesc = description || siteContent.seoDefaultDescription;

  useEffect(() => {
    document.title = resolvedTitle;
    const updateMeta = (selector: string, content: string) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute('content', content);
    };
    updateMeta('meta[name="description"]', resolvedDesc);
    updateMeta('meta[property="og:title"]', resolvedTitle);
    updateMeta('meta[property="og:description"]', resolvedDesc);
    updateMeta('meta[name="twitter:title"]', resolvedTitle);
    updateMeta('meta[name="twitter:description"]', resolvedDesc);
    if (siteContent.seoKeywords) {
      let kw = document.querySelector('meta[name="keywords"]');
      if (!kw) {
        kw = document.createElement('meta');
        kw.setAttribute('name', 'keywords');
        document.head.appendChild(kw);
      }
      kw.setAttribute('content', siteContent.seoKeywords);
    }

    const CANONICAL_ORIGIN = 'https://adbay.co.ke';

    if (canonicalPath) {
      let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
      if (!canonical) {
        canonical = document.createElement('link');
        canonical.rel = 'canonical';
        document.head.appendChild(canonical);
      }
      const cleanPath = canonicalPath.split('?')[0].split('#')[0];
      canonical.href = `${CANONICAL_ORIGIN}${cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`}`;
    }

    const scriptId = 'adbay-product-jsonld';
    const existingScript = document.getElementById(scriptId);
    if (product) {
      const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: product.name,
        description: product.description.slice(0, 300),
        image: product.images,
        sku: product.sku,
        brand: {
          '@type': 'Brand',
          name: product.brand || 'adBay Verified',
        },
        offers: {
          '@type': 'Offer',
          priceCurrency: 'KES',
          price: product.priceKES,
          availability: product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
          url: `${CANONICAL_ORIGIN}/product/${product.slug}`,
        },
        ...(product.ratingAvg
          ? {
              aggregateRating: {
                '@type': 'AggregateRating',
                ratingValue: product.ratingAvg,
                reviewCount: Math.max(1, product.reviewCount || 1),
              },
            }
          : {}),
      };
      const scriptEl = existingScript || document.createElement('script');
      scriptEl.id = scriptId;
      scriptEl.setAttribute('type', 'application/ld+json');
      scriptEl.textContent = JSON.stringify(jsonLd);
      if (!existingScript) document.head.appendChild(scriptEl);
    } else if (existingScript) {
      existingScript.remove();
    }

    return () => {
      const el = document.getElementById(scriptId);
      if (el && product) el.remove();
    };
  }, [resolvedTitle, resolvedDesc, canonicalPath, product, siteContent.seoKeywords]);

  return null;
}
