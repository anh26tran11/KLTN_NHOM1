import React from 'react';
import { useSelector } from 'react-redux';
import { useLocation, Navigate, Link } from 'react-router-dom';
import {
    hasRoutePermission,
    getDefaultWorkspaceByRole,
} from '../utils/routePermissions';
import Loading from '../components/Loading';
import { Button } from '../components/ui/button';

const AdminPermission = ({ children }) => {
    const user = useSelector((state) => state.user);
    const location = useLocation();
    const token = localStorage.getItem('accesstoken');

    if (!token) {
        return <Navigate to="/login" state={{ from: location }} replace />;
    }

    if (!user?.isHydrated) {
        return (
            <div className="flex items-center justify-center min-h-[300px]">
                <Loading />
            </div>
        );
    }

    if (!user?._id) {
        return <Navigate to="/login" state={{ from: location }} replace />;
    }

    const hasPermission = hasRoutePermission(user.role, location.pathname);

    return (
        <>
            {hasPermission ? (
                children
            ) : (
                <div className="flex flex-col items-center justify-center min-h-[400px] p-8">
                    <div className="text-center max-w-md">
                        <div className="text-6xl mb-4">🔒</div>
                        <h2 className="text-2xl font-bold text-foreground mb-2">
                            Không có quyền truy cập
                        </h2>
                        <p className="text-muted-foreground mb-4">
                            Bạn không có quyền truy cập vào trang này với vai
                            trò{' '}
                            <span className="font-semibold text-foreground">{user.role}</span>.
                        </p>
                        <p className="text-sm text-muted-foreground mb-5">
                            Vui lòng liên hệ Quản lý nếu bạn cần quyền
                            truy cập.
                        </p>
                        <Link to={getDefaultWorkspaceByRole(user.role)}>
                            <Button className="rounded-xl font-semibold">
                                Về khu vực làm việc
                            </Button>
                        </Link>
                    </div>
                </div>
            )}
        </>
    );
};

export default AdminPermission;
