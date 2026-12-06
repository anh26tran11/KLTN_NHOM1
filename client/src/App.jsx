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
import {
    getDefaultWorkspaceByRole,
    isRestaurantStaff,
} from './utils/routePermissions';

function App() {
    const dispatch = useDispatch();
    const user = useSelector((state) => state.user);
    const location = useLocation();
    const { resolvedTheme } = useTheme();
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

    const isCustomerRoute = !hideLayout && !dashBoardLayout;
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
