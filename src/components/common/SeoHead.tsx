import { useEffect } from 'react';
import { useMarketplace } from '../../context/MarketplaceContext';
import { Product } from '../../types/marketplace';
import { BONLEE_BRAND } from '../../lib/bonleeBrand';

export interface BreadcrumbItem {
  name: string;
  path: string;
}

interface SeoHeadProps {
  title: string;
  description: string;
  canonicalPath?: string;
  product?: Product;
  breadcrumbs?: BreadcrumbItem[];
  noindex?: boolean;
}

export function SeoHead({
  title,
  description,
  canonicalPath,
  product,
  breadcrumbs,
  noindex,
}: SeoHeadProps) {
  const { siteContent } = useMarketplace();
  const resolvedTitle = title || siteContent.seoDefaultTitle || BONLEE_BRAND.tagline;
  const resolvedDesc = description || siteContent.seoDefaultDescription || BONLEE_BRAND.description;

  useEffect(() => {
    document.title = resolvedTitle;
    const updateMeta = (selector: string, content: string) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute('content', content);
    };
    updateMeta('meta[name="description"]', resolvedDesc);
    updateMeta('meta[property="og:title"]', resolvedTitle);
    updateMeta('meta[property="og:description"]', resolvedDesc);
    updateMeta('meta[property="og:site_name"]', BONLEE_BRAND.name);
    updateMeta('meta[name="twitter:title"]', resolvedTitle);
    updateMeta('meta[name="twitter:description"]', resolvedDesc);

    let robotsMeta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    if (noindex) {
      if (!robotsMeta) {
        robotsMeta = document.createElement('meta');
        robotsMeta.name = 'robots';
        document.head.appendChild(robotsMeta);
      }
      robotsMeta.content = 'noindex, nofollow';
    } else if (robotsMeta) {
      robotsMeta.content = 'index, follow';
    }

    if (siteContent.seoKeywords) {
      let kw = document.querySelector('meta[name="keywords"]');
      if (!kw) {
        kw = document.createElement('meta');
        kw.setAttribute('name', 'keywords');
        document.head.appendChild(kw);
      }
      kw.setAttribute('content', siteContent.seoKeywords);
    }

    const CANONICAL_ORIGIN = BONLEE_BRAND.website;
    const resolvedCanonical = canonicalPath
      ? `${CANONICAL_ORIGIN}${canonicalPath.split('?')[0].split('#')[0].startsWith('/') ? '' : '/'}${canonicalPath.split('?')[0].split('#')[0]}`
      : undefined;

    if (resolvedCanonical) {
      let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
      if (!canonical) {
        canonical = document.createElement('link');
        canonical.rel = 'canonical';
        document.head.appendChild(canonical);
      }
      canonical.href = resolvedCanonical;
      updateMeta('meta[property="og:url"]', resolvedCanonical);
    }

    const productScriptId = 'bonlee-product-jsonld';
    const existingProductScript = document.getElementById(productScriptId);
    if (product) {
      const conditionMap: Record<string, string> = {
        new: 'https://schema.org/NewCondition',
        used: 'https://schema.org/UsedCondition',
        refurbished: 'https://schema.org/RefurbishedCondition',
      };
      const itemCondition =
        conditionMap[(product.condition || 'new').toLowerCase()] || 'https://schema.org/NewCondition';

      const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: product.name,
        description: product.description.slice(0, 300),
        image: product.images,
        sku: product.sku,
        itemCondition,
        brand: {
          '@type': 'Brand',
          name: product.brand || BONLEE_BRAND.name,
        },
        offers: {
          '@type': 'Offer',
          priceCurrency: 'KES',
          price: product.priceKES,
          availability:
            product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
          itemCondition,
          url: `${CANONICAL_ORIGIN}/product/${product.slug}`,
          seller: {
            '@type': 'Organization',
            name: product.sellerName || BONLEE_BRAND.name,
          },
          shippingDetails: {
            '@type': 'OfferShippingDetails',
            shippingRate: {
              '@type': 'MonetaryAmount',
              value: Math.max(0, Math.round(product.deliveryFeeKES || 0)),
              currency: 'KES',
            },
            shippingDestination: {
              '@type': 'DefinedRegion',
              addressCountry: 'KE',
            },
          },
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
      const scriptEl = existingProductScript || document.createElement('script');
      scriptEl.id = productScriptId;
      scriptEl.setAttribute('type', 'application/ld+json');
      scriptEl.textContent = JSON.stringify(jsonLd);
      if (!existingProductScript) document.head.appendChild(scriptEl);
    } else if (existingProductScript) {
      existingProductScript.remove();
    }

    const breadcrumbScriptId = 'bonlee-breadcrumb-jsonld';
    const existingBreadcrumbScript = document.getElementById(breadcrumbScriptId);
    if (breadcrumbs && breadcrumbs.length > 0) {
      const breadcrumbJsonLd = {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: breadcrumbs.map((crumb, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: crumb.name,
          item: `${CANONICAL_ORIGIN}${crumb.path.startsWith('/') ? crumb.path : `/${crumb.path}`}`,
        })),
      };
      const bEl = existingBreadcrumbScript || document.createElement('script');
      bEl.id = breadcrumbScriptId;
      bEl.setAttribute('type', 'application/ld+json');
      bEl.textContent = JSON.stringify(breadcrumbJsonLd);
      if (!existingBreadcrumbScript) document.head.appendChild(bEl);
    } else if (existingBreadcrumbScript) {
      existingBreadcrumbScript.remove();
    }

    return () => {
      if (product) {
        document.getElementById(productScriptId)?.remove();
      }
      if (breadcrumbs?.length) {
        document.getElementById(breadcrumbScriptId)?.remove();
      }
    };
  }, [resolvedTitle, resolvedDesc, canonicalPath, product, breadcrumbs, noindex, siteContent.seoKeywords]);

  return null;
}
