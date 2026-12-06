import { createBrowserRouter, Navigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import App from '../App';
import Home from '../pages/Home';
import SearchPage from '../pages/SearchPage';
import Login from '../pages/Login';
import Register from '../pages/Register';
import RegistrationSuccess from '../pages/RegistrationSuccess';
import VerifyEmail from '../pages/VerifyEmail';
import ForgotPassword from '../pages/ForgotPassword';
import OtpVerification from '../pages/OtpVerification';
import ResetPassword from '../pages/ResetPassword';
import UserMenuMobile from '../pages/UserMenuMobile';
import Profile from '../pages/Profile';
import MyOrders from '../pages/MyOrders';
import CategoryPage from './../pages/CategoryPage';
import AdminPermission from '../layouts/AdminPermission';
import ManagerPermission from '../layouts/ManagerPermission';
import TableOrdersPermission from '../layouts/TableOrdersPermission';
import ProductListPage from '../pages/ProductListPage';
import ProductDisplayPage from '../pages/ProductDisplayPage';
import CheckoutPage from './../pages/CheckoutPage';
import Success from './../pages/Success';
import Cancel from './../pages/Cancel';
import SepayPaymentPage from './../pages/SepayPaymentPage';
import ProtectedRoute from './ProtectedRoute';
import PublicRoute from './PublicRoute';
import CartPage from '../pages/CartPage';
import BillPage from './../pages/BillPage';
import ReportPage from './../pages/ReportPage';
import VoucherPage from '../pages/VoucherPage';
import AdminDashboard from '@/layouts/AdminDashboard';
import SubCategoryPage from '@/pages/SubCategoryPage';
import ProductManagementPage from '../pages/ProductManagementPage';
import TableManagementPage from '../pages/TableManagementPage';
import TableOrdersPage from '../pages/TableOrdersPage';
import BookingManagementPage from '../pages/BookingManagementPage';
import BookingPage from '../pages/BookingPage';
import BookingSuccessPage from '../pages/BookingSuccessPage';
import EmployeeManagementPage from '../pages/EmployeeManagementPage';
import SupportChatAdmin from '@/pages/SupportChatAdmin';
import KitchenPage from '../pages/KitchenPage';
import NotificationsPage from '../pages/NotificationsPage';
import NotificationManagementPage from '../pages/NotificationManagementPage';
import ReviewManagementPage from '../pages/ReviewManagementPage';
import UserManagementPage from '../pages/UserManagementPage';
import PublicTrackingPage from '../pages/PublicTrackingPage';
import KnowledgeManagementPage from '../pages/KnowledgeManagementPage';
import { getDefaultWorkspaceByRole } from '../utils/routePermissions';

const DashboardIndexRedirect = () => {
    const user = useSelector((state) => state?.user);
    if (user?.role === 'USER') {
        return <Navigate to="/dashboard/profile" replace />;
    }
    return <Navigate to={getDefaultWorkspaceByRole(user?.role)} replace />;
};

const router = createBrowserRouter([
    {
        path: '/',
        element: <App />,
        children: [
            {
                path: '',
                element: <Home />,
            },
            {
                path: 'search',
                element: <SearchPage />,
            },
            {
                path: 'ai-chat',
                element: null,
            },
            {
                path: 'booking',
                element: (
                    <ProtectedRoute>
                        <BookingPage />
                    </ProtectedRoute>
                ),
            },
            {
                path: 'booking-with-preorder',
                element: <Navigate to="/booking" replace />,
            },
            {
                path: 'booking/success',
                element: <BookingSuccessPage />,
            },
            {
                path: 'track/:code',
                element: <PublicTrackingPage />,
            },
            {
                path: 'login',
                element: (
                    <PublicRoute>
                        <Login />
                    </PublicRoute>
                ),
            },
            {
                path: 'register',
                element: (
                    <PublicRoute>
                        <Register />
                    </PublicRoute>
                ),
            },
            {
                path: 'registration-success',
                element: (
                    <PublicRoute>
                        <RegistrationSuccess />
                    </PublicRoute>
                ),
            },
            {
                path: 'verify-email',
                element: <VerifyEmail />,
            },
            {
                path: 'forgot-password',
                element: <ForgotPassword />,
            },
            {
                path: 'verification-otp',
                element: <OtpVerification />,
            },
            {
                path: 'reset-password',
                element: <ResetPassword />,
            },
            {
                path: 'user',
                element: (
                    <ProtectedRoute>
                        <UserMenuMobile />
                    </ProtectedRoute>
                ),
            },
            {
                path: 'dashboard',
                element: (
                    <ProtectedRoute>
                        <AdminDashboard />
                    </ProtectedRoute>
                ),
                children: [
                    {
                        index: true,
                        element: <DashboardIndexRedirect />,
                    },
                    {
                        path: 'profile',
                        element: <Profile />,
                    },
                    {
                        path: 'category',
                        element: (
                            <AdminPermission>
                                <CategoryPage />
                            </AdminPermission>
                        ),
                    },
                    {
                        path: 'sub-category',
                        element: (
                            <AdminPermission>
                                <SubCategoryPage />
                            </AdminPermission>
                        ),
                    },
                    {
                        path: 'product',
                        element: (
                            <AdminPermission>
                                <ProductManagementPage />
                            </AdminPermission>
                        ),
                    },
                    {
                        path: 'table',
                        element: (
                            <AdminPermission>
                                <TableManagementPage />
                            </AdminPermission>
                        ),
                    },
                    {
                        path: 'table-orders',
                        element: (
                            <TableOrdersPermission>
                                <TableOrdersPage />
                            </TableOrdersPermission>
                        ),
                    },
                    {
                        path: 'booking',
                        element: (
                            <AdminPermission>
                                <BookingManagementPage />
                            </AdminPermission>
                        ),
                    },
                    {
                        path: 'bill',
                        element: (
                            <AdminPermission>
                                <BillPage />
                            </AdminPermission>
                        ),
                    },
                    {
                        path: 'report',
                        element: (
                            <AdminPermission>
                                <ReportPage />
                            </AdminPermission>
                        ),
                    },
                    {
                        path: 'voucher',
                        element: (
                            <AdminPermission>
                                <VoucherPage />
                            </AdminPermission>
                        ),
                    },
                    {
                        path: 'support-chat',
                        element: (
                            <AdminPermission>
                                <SupportChatAdmin />
                            </AdminPermission>
                        ),
                    },
                    {
                        path: 'my-orders',
                        element: (
                            <AdminPermission>
                                <MyOrders />
                            </AdminPermission>
                        ),
                    },
                    {
                        path: 'employee-management',
                        element: (
                            <ManagerPermission>
                                <EmployeeManagementPage />
                            </ManagerPermission>
                        ),
                    },
                    {
                        path: 'user-management',
                        element: (
                            <ManagerPermission>
                                <UserManagementPage />
                            </ManagerPermission>
                        ),
                    },
                    {
                        path: 'kitchen',
                        element: (
                            <AdminPermission>
                                <KitchenPage />
                            </AdminPermission>
                        ),
                    },
                    {
                        path: 'notifications',
                        element: <NotificationsPage />,
                    },
                    {
                        path: 'notification-management',
                        element: (
                            <ManagerPermission>
                                <NotificationManagementPage />
                            </ManagerPermission>
                        ),
                    },
                    {
                        path: 'review-management',
                        element: (
                            <ManagerPermission>
                                <ReviewManagementPage />
                            </ManagerPermission>
                        ),
                    },
                    {
                        path: 'knowledge',
                        element: (
                            <ManagerPermission>
                                <KnowledgeManagementPage />
                            </ManagerPermission>
                        ),
                    },
                    {
                        path: '*',
                        element: <DashboardIndexRedirect />,
                    },
                ],
            },
            {
                path: 'cart',
                element: <CartPage />,
            },
            {
                path: 'checkout',
                element: (
                    <ProtectedRoute>
                        <CheckoutPage />
                    </ProtectedRoute>
                ),
            },
            {
                path: 'success',
                element: (
                    <ProtectedRoute>
                        <Success />
                    </ProtectedRoute>
                ),
            },
            {
                path: 'cancel',
                element: (
                    <ProtectedRoute>
                        <Cancel />
                    </ProtectedRoute>
                ),
            },
            {
                path: 'payment/sepay',
                element: (
                    <ProtectedRoute>
                        <SepayPaymentPage />
                    </ProtectedRoute>
                ),
            },
            {
                path: 'products',
                element: <ProductListPage />,
            },
            {
                path: ':category',
                element: <ProductListPage />,
            },
            {
                path: ':category/:subCategory',
                element: <ProductListPage />,
            },
            {
                path: 'product/:product',
                element: <ProductDisplayPage />,
            },
        ],
    },
]);

export default router;
