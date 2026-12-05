import React from 'react';
import { useSelector } from 'react-redux';
import { Navigate } from 'react-router-dom';
import Loading from '../components/Loading';
import { getDefaultWorkspaceByRole } from '../utils/routePermissions';

const PublicRoute = ({ children }) => {
    const user = useSelector((state) => state.user);
    const token = localStorage.getItem('accesstoken');

    if (token && !user?.isHydrated) {
        return (
            <div className="flex items-center justify-center min-h-screen bg-background">
                <Loading />
            </div>
        );
    }

    // Nếu đã đăng nhập: tài khoản biên chế nhà hàng vào thẳng khu vực làm việc, khách hàng về trang chủ
    if (user?._id && token) {
        return <Navigate to={getDefaultWorkspaceByRole(user.role)} replace />;
    }

    return children;
};

export default PublicRoute;
