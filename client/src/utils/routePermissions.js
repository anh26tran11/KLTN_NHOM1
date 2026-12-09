// Route Permissions Configuration
// Maps each route to the roles that can access it

export const RESTAURANT_STAFF_ROLES = ['MANAGER', 'WAITER', 'CHEF', 'CASHIER'];

export const isRestaurantStaff = (role) =>
    Boolean(role && RESTAURANT_STAFF_ROLES.includes(role));

export const getDefaultWorkspaceByRole = (role) => {
    switch (role) {
        case 'MANAGER':
            return '/dashboard/report';
        case 'CHEF':
            return '/dashboard/kitchen';
        case 'CASHIER':
            return '/dashboard/bill';
        case 'WAITER':
            return '/dashboard/table-orders';
        default:
            return '/';
    }
};

export const routePermissions = {
    // Products - MANAGER
    '/dashboard/category': ['MANAGER'],
    '/dashboard/sub-category': ['MANAGER'],
    '/dashboard/product': ['MANAGER'],

    // Restaurant Management
    '/dashboard/table': ['MANAGER', 'WAITER'],
    // Staff operations (Waiters & Cashiers consolidated)
    '/dashboard/table-orders': ['MANAGER', 'WAITER', 'CASHIER'],
    '/dashboard/booking': ['MANAGER', 'WAITER', 'CASHIER'],
    '/dashboard/bill': ['MANAGER', 'WAITER', 'CASHIER'],
    '/dashboard/report': ['MANAGER'],

    // Kitchen Display System (Chef & Managers)
    '/dashboard/kitchen': ['MANAGER', 'CHEF'],

    // HR Management (Manager only)
    '/dashboard/employee-management': ['MANAGER'],
    '/dashboard/user-management': ['MANAGER'],

    // Review Management & Notification Management (Manager only)
    '/dashboard/review-management': ['MANAGER'],
    '/dashboard/notification-management': ['MANAGER'],

    // Reports & Vouchers & AI Knowledge Base
    '/dashboard/voucher': ['MANAGER'],
    '/dashboard/support-chat': ['MANAGER'],
    '/dashboard/knowledge': ['MANAGER'],

    // Employee Features
    '/dashboard/notifications': ['MANAGER', 'WAITER', 'CHEF', 'CASHIER', 'USER'],

    // Personal - USER
    '/dashboard/my-orders': ['USER'],

    // Profile (all users)
    '/dashboard/profile': ['MANAGER', 'WAITER', 'CHEF', 'CASHIER', 'USER'],

    // Dashboard home (all users)
    '/dashboard': ['MANAGER', 'WAITER', 'CHEF', 'CASHIER', 'USER'],
};

// Helper function to check if user has permission for a route
export const hasRoutePermission = (userRole, pathname) => {
    // Check exact match first
    if (routePermissions[pathname]) {
        return routePermissions[pathname].includes(userRole);
    }

    // Check if pathname starts with any configured route followed by '/' (prevents '/dashboard/table' matching '/dashboard/table-orders')
    for (const [route, roles] of Object.entries(routePermissions)) {
        if (pathname.startsWith(route + '/') && route !== '/dashboard') {
            return roles.includes(userRole);
        }
    }

    // Default: allow if MANAGER, otherwise deny
    return userRole === 'MANAGER';
};
