import React from 'react';
import { useSelector } from 'react-redux';
import { Navigate, useLocation } from 'react-router-dom';
import Loading from '../components/Loading';

const ProtectedRoute = ({ children }) => {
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

    return children;
};

export default ProtectedRoute;
