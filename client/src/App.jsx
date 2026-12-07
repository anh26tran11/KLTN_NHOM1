import { Outlet, useLocation, Navigate } from 'react-router-dom';
import './App.css';
import { Toaster } from 'react-hot-toast';
import { useEffect } from 'react';
import { useTheme } from 'next-themes';
import fetchUserDetails from './utils/fetchUserDetails';
import { useDispatch, useSelector } from 'react-redux';
import { setUserDetails } from './store/userSlice';
import {
    setAllCategory,
    setLoadingCategory,
    setAllSubCategory,
} from './store/productSlice';
import Axios from './utils/Axios';
import SummaryApi from './common/SummaryApi';
import GlobalProvider from './provider/GlobalProvider';
import AxiosToastError from './utils/AxiosToastError';
import Header from './components/Header';
import { Footer } from './components/footer';
import LiquidEther from './components/LiquidEther';
import AiChatBox from './components/AiChatBox';
import Loading from './components/Loading';
import { SupportChatProvider } from './contexts/SupportChatContext';
import { useLanguage } from './context/LanguageContext';
import {
    getDefaultWorkspaceByRole,
    isRestaurantStaff,
} from './utils/routePermissions';

const ROUTE_TITLE_RULES = [
    { match: (p) => p === '/', titleKey: 'titles.home' },
    { match: (p) => p.startsWith('/search'), titleKey: 'titles.search' },
    { match: (p) => p.startsWith('/products') || p.startsWith('/product/'), titleKey: 'titles.menu' },
    { match: (p) => p.startsWith('/booking'), titleKey: 'titles.booking' },
    { match: (p) => p.startsWith('/track/'), titleKey: 'titles.tracking' },
    { match: (p) => p === '/ai-chat', titleKey: 'titles.aiChat' },
    { match: (p) => p.startsWith('/cart'), titleKey: 'titles.cart' },
    { match: (p) => p.startsWith('/checkout') || p.startsWith('/payment/'), titleKey: 'titles.checkout' },
    { match: (p) => p.startsWith('/login'), titleKey: 'titles.login' },
    { match: (p) => p.startsWith('/register'), titleKey: 'titles.register' },
    { match: (p) => p.startsWith('/registration-success'), titleKey: 'titles.registrationSuccess' },
    { match: (p) => p.startsWith('/verify-email'), titleKey: 'titles.verifyEmail' },
    { match: (p) => p.startsWith('/forgot-password'), titleKey: 'titles.forgotPassword' },
    { match: (p) => p.startsWith('/verification-otp'), titleKey: 'titles.otpVerification' },
    { match: (p) => p.startsWith('/reset-password'), titleKey: 'titles.resetPassword' },
    { match: (p) => p.startsWith('/success'), titleKey: 'titles.paymentSuccess' },
    { match: (p) => p.startsWith('/cancel'), titleKey: 'titles.paymentCancel' },
    { match: (p) => p === '/user', titleKey: 'titles.account' },
    { match: (p) => p.startsWith('/dashboard/knowledge'), titleKey: 'dashboardNav.items.knowledge' },
    { match: (p) => p.startsWith('/dashboard/report'), titleKey: 'userMenu.items.report' },
    { match: (p) => p.startsWith('/dashboard/kitchen'), titleKey: 'dashboardNav.items.kitchen' },
    { match: (p) => p.startsWith('/dashboard/table-orders'), titleKey: 'dashboardNav.items.tableOrders' },
    { match: (p) => p.startsWith('/dashboard/booking'), titleKey: 'userMenu.items.booking' },
    { match: (p) => p.startsWith('/dashboard/bill'), titleKey: 'userMenu.items.bill' },
    { match: (p) => p.startsWith('/dashboard/category'), titleKey: 'userMenu.items.category' },
    { match: (p) => p.startsWith('/dashboard/subcategory') || p.startsWith('/dashboard/sub-category'), titleKey: 'userMenu.items.subCategory' },
    { match: (p) => p.startsWith('/dashboard/product'), titleKey: 'userMenu.items.product' },
    { match: (p) => p.startsWith('/dashboard/table'), titleKey: 'userMenu.items.table' },
    { match: (p) => p.startsWith('/dashboard/voucher'), titleKey: 'userMenu.items.voucher' },
    { match: (p) => p.startsWith('/dashboard/employee'), titleKey: 'userMenu.items.employeeManagement' },
    { match: (p) => p.startsWith('/dashboard/user-management'), titleKey: 'userMenu.items.userManagement' },
    { match: (p) => p.startsWith('/dashboard/review-management'), titleKey: 'userMenu.items.reviews' },
    { match: (p) => p.startsWith('/dashboard/support-chat'), titleKey: 'userMenu.items.supportChat' },
    { match: (p) => p.startsWith('/dashboard/notification-management'), titleKey: 'userMenu.items.notificationManagement' },
    { match: (p) => p.startsWith('/dashboard/notification'), titleKey: 'userMenu.items.notifications' },
    { match: (p) => p.startsWith('/dashboard/my-orders'), titleKey: 'userMenu.items.myOrders' },
    { match: (p) => p.startsWith('/dashboard/profile'), titleKey: 'dashboardNav.items.profile' },
];

function App() {
    const dispatch = useDispatch();
    const user = useSelector((state) => state.user);
    const location = useLocation();
    const { resolvedTheme } = useTheme();
    const { t, language } = useLanguage();
    const isDark = resolvedTheme === 'dark';
    const etherColors = isDark
        ? ['#2b1e16', '#3d2a1d', '#523826']
        : ['#f5e6d3', '#e8d5c4', '#d4a574'];
    const hideLayout = [
        '/login',
        '/register',
        '/registration-success',
        '/forgot-password',
        '/verification-otp',
        '/reset-password',
        '/verify-email',
    ].some((path) => location.pathname.startsWith(path));
    const dashBoardLayout = [
        '/admin',
        '/dashboard',
    ].some((path) => location.pathname.startsWith(path));
    const isFullScreenChat = location.pathname === '/ai-chat';
    const isPublicTrackingRoute = location.pathname.startsWith('/track/');

    // Tự động cuộn lên đầu trang khi chuyển route (không cuộn khi chỉ đổi ngôn ngữ)
    useEffect(() => {
        window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    }, [location.pathname]);

    // Cập nhật tiêu đề tab trình duyệt khi chuyển route hoặc đổi ngôn ngữ
    useEffect(() => {
        const matched = ROUTE_TITLE_RULES.find((rule) => rule.match(location.pathname));
        const resolvedTitle = matched?.titleKey ? t(matched.titleKey) : matched?.title;
        document.title = resolvedTitle ? `${resolvedTitle} · RestoHub` : 'RestoHub Restaurant';
    }, [location.pathname, language, t]);

    // Tự động thu nhỏ viewport về tỷ lệ mặc định (1.0) trên iOS sau khi thoát khỏi khung nhập liệu
    useEffect(() => {
        const meta = document.querySelector('meta[name="viewport"]');
        if (!meta) return;

        const baseContent =
            meta.getAttribute('content') || 'width=device-width, initial-scale=1.0';
        const lockedContent = baseContent.includes('maximum-scale')
            ? baseContent
            : `${baseContent}, maximum-scale=1.0`;

        let blurTimer = null;
        let restoreTimer = null;

        const isEditable = (el) =>
            Boolean(
                el &&
                    (el.matches?.('input, textarea, select') ||
                        el.isContentEditable)
            );

        const handleFocusOut = (e) => {
            if (!isEditable(e.target)) return;
            clearTimeout(blurTimer);
            blurTimer = setTimeout(() => {
                if (isEditable(document.activeElement)) return;
                if (!window.visualViewport || window.visualViewport.scale <= 1.01) return;

                meta.setAttribute('content', lockedContent);
                clearTimeout(restoreTimer);
                restoreTimer = setTimeout(() => {
                    meta.setAttribute('content', baseContent);
                }, 250);
            }, 120);
        };

        document.addEventListener('focusout', handleFocusOut, true);
        return () => {
            clearTimeout(blurTimer);
            clearTimeout(restoreTimer);
            meta.setAttribute('content', baseContent);
            document.removeEventListener('focusout', handleFocusOut, true);
        };
    }, []);

    useEffect(() => {
        (async () => {
            // 1) User
            const res = await fetchUserDetails();
            dispatch(setUserDetails(res?.success ? res.data : null));

            // 2) Category + SubCategory (song song)
            try {
                dispatch(setLoadingCategory(true));
                const [catRes, subCatRes] = await Promise.all([
                    Axios({ ...SummaryApi.get_category }),
                    Axios({ ...SummaryApi.get_sub_category }),
                ]);

                if (catRes.data?.success) {
                    dispatch(
                        setAllCategory(
                            catRes.data.data.sort((a, b) =>
                                a.name.localeCompare(b.name)
                            )
                        )
                    );
                }
                if (subCatRes.data?.success) {
                    dispatch(
                        setAllSubCategory(
                            subCatRes.data.data.sort((a, b) =>
                                a.name.localeCompare(b.name)
                            )
                        )
                    );
                }
            } catch (e) {
                AxiosToastError(e);
            } finally {
                dispatch(setLoadingCategory(false));
            }
        })();
    }, [dispatch]);

    const isCustomerRoute = !hideLayout && !dashBoardLayout && !isPublicTrackingRoute;
    const hasAccessToken = Boolean(localStorage.getItem('accesstoken'));

    // Chờ hydrate thông tin người dùng nếu đã có token để không nháy giao diện trang chủ khách hàng đối với nhân sự
    if (isCustomerRoute && hasAccessToken && !user?.isHydrated) {
        return (
            <div className="flex items-center justify-center min-h-screen bg-background">
                <Loading />
            </div>
        );
    }

    // Ràng buộc: Tài khoản thuộc biên chế nhà hàng không hiển thị trang chủ / giao diện khách hàng mà vào thẳng khu vực làm việc
    if (
        isCustomerRoute &&
        hasAccessToken &&
        user?._id &&
        isRestaurantStaff(user?.role)
    ) {
        return <Navigate to={getDefaultWorkspaceByRole(user.role)} replace />;
    }

    return (
        <GlobalProvider>
            <SupportChatProvider>
                {!hideLayout && !dashBoardLayout && !isFullScreenChat && (
                    <>
                        <Header />
                        <main className="min-h-[80vh]">
                            <div className="fixed inset-0 z-0 pointer-events-none opacity-55 dark:opacity-35">
                                <LiquidEther
                                    colors={etherColors}
                                    isViscous={false}
                                    iterationsViscous={8}
                                    iterationsPoisson={8}
                                    resolution={0.3}
                                    autoDemo={true}
                                    autoSpeed={0.2}
                                    autoRampDuration={0.8}
                                    style={{ width: '100%', height: '100%' }}
                                />
                            </div>
                            <div className="relative z-10">
                                <Outlet />
                            </div>
                        </main>
                        <Footer />
                    </>
                )}

                {hideLayout && (
                    <main className="min-h-screen">
                        <div className="fixed inset-0 z-0 pointer-events-none opacity-50 dark:opacity-30">
                            <LiquidEther
                                colors={etherColors}
                                isViscous={false}
                                iterationsViscous={8}
                                iterationsPoisson={8}
                                resolution={0.3}
                                autoDemo={true}
                                autoSpeed={0.2}
                                autoRampDuration={0.8}
                                style={{ width: '100%', height: '100%' }}
                            />
                        </div>
                        <div className="relative z-10">
                            <Outlet />
                        </div>
                    </main>
                )}

                {dashBoardLayout && (
                    <div className="min-h-screen bg-background">
                        <div className="relative z-10">
                            <Outlet />
                        </div>
                    </div>
                )}
                <Toaster
                    position="top-right"
                    containerStyle={{ top: 76 }}
                    toastOptions={{
                        style: {
                            background: 'var(--toast-bg, #ffffff)',
                            color: 'var(--toast-color, #1c1917)',
                            border: '1px solid var(--toast-border, #e7e5e4)',
                            borderRadius: '12px',
                            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.05)',
                        },
                    }}
                />

                {/* Chatbox với AI & Hỗ trợ Quản lý — chỉ hiện trên trang khách hàng */}
                {!hideLayout && !dashBoardLayout && <AiChatBox />}
            </SupportChatProvider>
        </GlobalProvider>
    );
}

export default App;
