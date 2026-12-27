import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AlertTriangle, LogOut } from 'lucide-react';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ToastContainer } from './components/common/ToastContainer';
import { OfflineIndicator, PWAInstallBanner } from './components/common/PWAInstallButton';
import { GuestSignInSheet } from './components/common/GuestSignInSheet';
import { CookieConsentBanner } from './components/common/CookieConsentBanner';
import { getSidebarVariantForPath, LeftSidebar } from './components/layout/LeftSidebar';
import { Header } from './components/layout/Header';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { Footer } from './components/layout/Footer';
import { ConfirmActionProvider } from './context/ConfirmActionContext';
import { MarketplaceProvider, useMarketplace } from './context/MarketplaceContext';
import { HomePage } from './pages/HomePage';

const BecomePartnerModal = lazy(() =>
  import('./components/common/BecomePartnerModal').then((m) => ({ default: m.BecomePartnerModal }))
);
const ListingPage = lazy(() =>
  import('./pages/ListingPage').then((m) => ({ default: m.ListingPage }))
);
const FlashSalesPage = lazy(() =>
  import('./pages/FlashSalesPage').then((m) => ({ default: m.FlashSalesPage }))
);
const CategoriesPage = lazy(() =>
  import('./pages/CategoriesPage').then((m) => ({ default: m.CategoriesPage }))
);
const StoresPage = lazy(() =>
  import('./pages/StoresPage').then((m) => ({ default: m.StoresPage }))
);
const CmsPageView = lazy(() =>
  import('./pages/CmsPageView').then((m) => ({ default: m.CmsPageView }))
);
const ProductDetailPage = lazy(() =>
  import('./pages/ProductDetailPage').then((m) => ({ default: m.ProductDetailPage }))
);
const CartPage = lazy(() =>
  import('./pages/CartPage').then((m) => ({ default: m.CartPage }))
);
const CheckoutPage = lazy(() =>
  import('./pages/CheckoutPage').then((m) => ({ default: m.CheckoutPage }))
);
const AuthPage = lazy(() =>
  import('./pages/AuthPage').then((m) => ({ default: m.AuthPage }))
);
const CustomerDashboardPage = lazy(() =>
  import('./pages/CustomerDashboardPage').then((m) => ({ default: m.CustomerDashboardPage }))
);
const SellOnboardingPage = lazy(() =>
  import('./pages/SellOnboardingPage').then((m) => ({ default: m.SellOnboardingPage }))
);
const SellerDashboardPage = lazy(() =>
  import('./pages/SellerDashboardPage').then((m) => ({ default: m.SellerDashboardPage }))
);
const CourierDashboardPage = lazy(() =>
  import('./pages/CourierDashboardPage').then((m) => ({ default: m.CourierDashboardPage }))
);
const LogisticsDashboardPage = lazy(() =>
  import('./pages/LogisticsDashboardPage').then((m) => ({ default: m.LogisticsDashboardPage }))
);
const CourierCompanyDashboardPage = lazy(() =>
  import('./pages/CourierCompanyDashboardPage').then((m) => ({ default: m.CourierCompanyDashboardPage }))
);
const PickupStationDashboardPage = lazy(() =>
  import('./pages/PickupStationDashboardPage').then((m) => ({ default: m.PickupStationDashboardPage }))
);
const PartnerRegisterPage = lazy(() =>
  import('./pages/PartnerRegisterPage').then((m) => ({ default: m.PartnerRegisterPage }))
);
const ShipmentDetailPage = lazy(() =>
  import('./pages/ShipmentDetailPage').then((m) => ({ default: m.ShipmentDetailPage }))
);
const AdminDashboardPage = lazy(() =>
  import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);

function RouteFallback() {
  return (
    <div className="min-h-[50vh] w-full flex items-center justify-center p-6" aria-busy="true">
      <div className="w-7 h-7 rounded-full border-2 border-[#00C853]/30 border-t-[#00C853] animate-spin" />
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactElement }) {
  const { user, authReady } = useMarketplace();
  const location = useLocation();
  if (!authReady) return <RouteFallback />;
  if (!user) {
    const returnUrl = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`/auth?returnUrl=${encodeURIComponent(returnUrl)}`} replace />;
  }
  return children;
}

function ScrollToTop() {
  const { pathname, search, hash } = useLocation();

  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
  }, []);

  useLayoutEffect(() => {
    if (hash) {
      let targetId = hash.slice(1);
      try {
        targetId = decodeURIComponent(targetId);
      } catch {
        // Keep raw fragment if percent-decoding fails
      }
      const targetEl = targetId ? document.getElementById(targetId) : null;
      if (targetEl) {
        targetEl.scrollIntoView();
        return;
      }
    }

    const scrollTopNow = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };

    scrollTopNow();
    const rafId = window.requestAnimationFrame(scrollTopNow);
    return () => window.cancelAnimationFrame(rafId);
  }, [pathname, search, hash]);

  return null;
}

function AppShell() {
  const location = useLocation();
  const {
    isSuspended,
    userProfile,
    siteContent,
    logout,
    partnerModalOpen,
    partnerModalInitialCategory,
    closeBecomePartnerModal,
  } = useMarketplace();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const isAdminRoute =
    location.pathname === '/admin' || location.pathname.startsWith('/admin/');
  const isPortalRoute = ['/seller', '/logistics', '/courier', '/courier-company', '/station'].some(
    (p) => location.pathname === p || location.pathname.startsWith(`${p}/`)
  );
  const isCheckoutRoute = location.pathname === '/checkout';
  const hideStorefrontChrome = isAdminRoute || isPortalRoute;
  const sidebarVariant =
    hideStorefrontChrome || isCheckoutRoute
      ? 'none'
      : getSidebarVariantForPath(location.pathname);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    if (hideStorefrontChrome && mobileMenuOpen) {
      setMobileMenuOpen(false);
    }
  }, [hideStorefrontChrome, mobileMenuOpen]);

  if (isSuspended) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] dark:bg-[#121212] text-slate-900 dark:text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-[#181818] border border-red-500/30 rounded-[10px] p-6 space-y-4 text-center shadow-sm dark:shadow-none">
          <div className="w-12 h-12 rounded-full bg-red-500/15 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="text-[20px] font-extrabold text-slate-900 dark:text-white">Account Suspended</h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">
            The Bonlee account for <strong className="text-slate-900 dark:text-white">{userProfile?.email}</strong> has been suspended by an administrator. Please contact{' '}
            <span className="text-[#15803D] dark:text-[#1DB954] font-semibold">{siteContent.contactEmail || 'c-care@bonlee.co.ke'}</span> or <span className="font-semibold">+254 111 296 955</span> for review.
          </p>
          <button
            type="button"
            onClick={logout}
            className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-white text-[13px] font-bold rounded-full inline-flex items-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
        <ToastContainer />
      </div>
    );
  }

  return (
    <div className={`min-h-screen flex flex-col bg-[#F6F7F9] dark:bg-[#121212] text-slate-900 dark:text-white ${isCheckoutRoute ? 'pb-4' : 'pb-[88px] lg:pb-0'}`}>
      {mapsQuotaExceeded && (
        <div
          role="alert"
          className="sticky top-0 z-50 bg-amber-50 border-b border-amber-300 text-amber-950 px-4 py-2 text-[12px] flex flex-wrap items-center justify-between gap-2"
        >
          <span className="font-medium">
            Live map view is temporarily unavailable. Location details remain accessible below.
          </span>
          <button
            type="button"
            onClick={() => setMapsQuotaExceeded(false)}
            className="px-2 py-0.5 rounded bg-amber-200 hover:bg-amber-300 font-bold text-[11px]"
          >
            Dismiss
          </button>
        </div>
      )}
      {!isAdminRoute && !isPortalRoute && (
        <Header
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          showLeftSidebarToggle={!isAdminRoute}
        />
      )}

      <div
        className={`flex-1 min-w-0 flex w-full ${
          !hideStorefrontChrome ? 'max-w-[1280px] mx-auto' : ''
        }`}
      >
        {!isAdminRoute && !isPortalRoute && (
          <LeftSidebar
            variant={sidebarVariant}
            mobileOpen={mobileMenuOpen}
            onCloseMobile={() => setMobileMenuOpen(false)}
          />
        )}

        <main className="flex-1 min-w-0 w-full overflow-x-clip">
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/shop" element={<ListingPage />} />
              <Route path="/deals" element={<FlashSalesPage />} />
              <Route path="/flash-sales" element={<FlashSalesPage />} />
              <Route path="/search" element={<ListingPage />} />
              <Route path="/category/:slug" element={<ListingPage />} />
              <Route path="/categories" element={<CategoriesPage />} />
              <Route path="/brands" element={<StoresPage />} />
              <Route path="/stores" element={<StoresPage />} />
              <Route path="/shop/:sellerId" element={<ListingPage />} />
              <Route path="/seller/:sellerId" element={<ListingPage />} />
              <Route path="/terms" element={<CmsPageView slugOverride="terms" />} />
              <Route path="/privacy" element={<CmsPageView slugOverride="privacy" />} />
              <Route path="/returns" element={<CmsPageView slugOverride="returns" />} />
              <Route path="/delivery" element={<CmsPageView slugOverride="delivery" />} />
              <Route path="/payment" element={<CmsPageView slugOverride="payment" />} />
              <Route path="/seller-terms" element={<CmsPageView slugOverride="seller-terms" />} />
              <Route path="/seller-fees" element={<CmsPageView slugOverride="seller-fees" />} />
              <Route path="/prohibited-items" element={<CmsPageView slugOverride="prohibited-items" />} />
              <Route path="/dispute-resolution" element={<CmsPageView slugOverride="dispute-resolution" />} />
              <Route path="/cookies" element={<CmsPageView slugOverride="cookies" />} />
              <Route path="/warranty" element={<CmsPageView slugOverride="warranty" />} />
              <Route path="/complaints" element={<CmsPageView slugOverride="complaints" />} />
              <Route path="/contact" element={<CmsPageView slugOverride="contact" />} />
              <Route path="/about" element={<CmsPageView slugOverride="about" />} />
              <Route path="/faq" element={<CmsPageView slugOverride="faq" />} />
              <Route path="/page/terms-and-conditions" element={<Navigate to="/terms" replace />} />
              <Route path="/page/privacy-policy" element={<Navigate to="/privacy" replace />} />
              <Route path="/page/return-policy" element={<Navigate to="/returns" replace />} />
              <Route path="/page/contact-us" element={<Navigate to="/contact" replace />} />
              <Route path="/page/about-us" element={<Navigate to="/about" replace />} />
              <Route path="/page/faqs" element={<Navigate to="/faq" replace />} />
              <Route path="/page/:slug" element={<CmsPageView />} />
              <Route path="/product/:slug" element={<ProductDetailPage />} />
              <Route path="/listing/:slug" element={<ProductDetailPage />} />
              <Route path="/cart" element={<CartPage />} />
              <Route path="/basket" element={<Navigate to="/cart" replace />} />
              <Route path="/checkout" element={<CheckoutPage />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/account" element={<CustomerDashboardPage />} />
              <Route
                path="/my-ads"
                element={
                  <ProtectedRoute>
                    <SellerDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/chat"
                element={
                  <ProtectedRoute>
                    <Navigate to="/account?tab=messages" replace />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/favourites"
                element={
                  <ProtectedRoute>
                    <Navigate to="/account?tab=wishlist" replace />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/settings"
                element={
                  <ProtectedRoute>
                    <Navigate to="/account?tab=profile" replace />
                  </ProtectedRoute>
                }
              />
              <Route path="/track" element={<Navigate to="/account?tab=tracking" replace />} />
              <Route path="/sell" element={<SellOnboardingPage />} />
              <Route path="/become-seller" element={<Navigate to="/sell" replace />} />
              <Route path="/become-partner" element={<Navigate to="/sell" replace />} />
              <Route path="/start-selling" element={<Navigate to="/sell" replace />} />
              <Route path="/open-shop" element={<Navigate to="/sell" replace />} />
              <Route path="/seller" element={<SellerDashboardPage />} />
              <Route path="/courier" element={<CourierDashboardPage />} />
              <Route path="/logistics" element={<LogisticsDashboardPage />} />
              <Route path="/logistics/:companyId" element={<LogisticsDashboardPage />} />
              <Route path="/partner/register" element={<PartnerRegisterPage />} />
              <Route path="/courier-company" element={<CourierCompanyDashboardPage />} />
              <Route path="/courier-company/:orgId" element={<CourierCompanyDashboardPage />} />
              <Route path="/station" element={<PickupStationDashboardPage />} />
              <Route path="/station/:stationId" element={<PickupStationDashboardPage />} />
              <Route path="/shipments/:shipmentId" element={<ShipmentDetailPage />} />
              <Route path="/admin" element={<AdminDashboardPage />} />
              <Route path="/admin/*" element={<AdminDashboardPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </main>
      </div>

      {!isAdminRoute && !isPortalRoute && !isCheckoutRoute && <Footer />}
      {!isAdminRoute && !isPortalRoute && !isCheckoutRoute && <MobileBottomNav />}
      {partnerModalOpen && (
        <Suspense fallback={null}>
          <BecomePartnerModal
            open={partnerModalOpen}
            initialCategory={partnerModalInitialCategory}
            onClose={closeBecomePartnerModal}
          />
        </Suspense>
      )}
      <GuestSignInSheet />
      <CookieConsentBanner />
      <PWAInstallBanner />
      <OfflineIndicator />
      <ToastContainer />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MarketplaceProvider>
        <ConfirmActionProvider>
          <BrowserRouter>
            <ScrollToTop />
            <AppShell />
          </BrowserRouter>
        </ConfirmActionProvider>
      </MarketplaceProvider>
    </ErrorBoundary>
  );
}
