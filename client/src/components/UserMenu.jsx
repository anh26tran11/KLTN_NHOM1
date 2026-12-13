import React, { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import Axios, { setIsLoggingOut } from './../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import { logout } from '../store/userSlice';
import { clearCart } from '../store/cartProduct';
import { toast } from 'react-hot-toast';
import {
    ChevronDown,
    ChevronRight,
    Package,
    Layers,
    Utensils,
    ClipboardList,
    ChefHat,
    CalendarCheck,
    Receipt,
    Star,
    BarChart3,
    Users,
    UserCheck,
    Send,
    TicketPercent,
    Bell,
    MessageSquare,
    UserCog,
    ShoppingBag,
    LogOut,
    Briefcase,
    BookOpen,
} from 'lucide-react';
import defaultAvatar from '@/assets/defaultAvatar.png';
import { useGlobalContext } from '../provider/GlobalProvider';
import ConfirmBox from './ConfirmBox';
import { destroySocket } from '../utils/socket';
import { useLanguage } from '../context/LanguageContext';

const ROLE_META = {
    MANAGER: {
        labelKey: 'userMenu.roles.MANAGER',
        badgeClass:
            'bg-orange-500/15 text-orange-500 border-orange-500/30',
    },
    WAITER: {
        labelKey: 'userMenu.roles.WAITER',
        badgeClass:
            'bg-purple-500/15 text-purple-400 border-purple-500/30',
    },
    CASHIER: {
        labelKey: 'userMenu.roles.CASHIER',
        badgeClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
    },
    CHEF: {
        labelKey: 'userMenu.roles.CHEF',
        badgeClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    },
    USER: {
        labelKey: 'userMenu.roles.USER',
        badgeClass:
            'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
    },
};

const UserMenu = ({ close }) => {
    const { t } = useLanguage();
    const user = useSelector((state) => state.user);
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const location = useLocation();
    const menuRef = useRef();
    const globalContext = useGlobalContext();
    const openLogoutModal = globalContext?.openLogoutModal;
    const [openConfirmLogout, setOpenConfirmLogout] = useState(false);

    // Collapsible sections used only for MANAGER (who has many management groups)
    const [expandedSections, setExpandedSections] = useState({
        products: false,
        restaurant: true,
        hr: false,
        marketing: false,
    });

    useEffect(() => {
        if (user?.role !== 'MANAGER') return;
        const path = location.pathname;
        const next = {
            products: false,
            restaurant: false,
            hr: false,
            marketing: false,
        };

        if (
            path.includes('/category') ||
            path.includes('/sub-category') ||
            path.includes('/product')
        ) {
            next.products = true;
        } else if (
            path.includes('/table') ||
            path.includes('/kitchen') ||
            path.includes('/booking') ||
            path.includes('/bill') ||
            path.includes('/review') ||
            path.includes('/report')
        ) {
            next.restaurant = true;
        } else if (
            path.includes('/user-management') ||
            path.includes('/employee-management') ||
            path.includes('/notification-management')
        ) {
            next.hr = true;
        } else if (path.includes('/voucher') || path.includes('/knowledge')) {
            next.marketing = true;
        } else {
            next.restaurant = true;
        }

        setExpandedSections(next);
    }, [location.pathname, user?.role]);

    const isActive = (path) => {
        if (path === '/dashboard' && location.pathname === '/dashboard') {
            return true;
        }
        if (location.pathname === path) return true;
        return (
            location.pathname.startsWith(path + '/') && path !== '/dashboard'
        );
    };

    const handleLogout = async () => {
        try {
            setIsLoggingOut(true);
            await Axios({
                ...SummaryApi.logout,
            });
        } catch (error) {
            console.warn('Backend logout warning:', error);
        } finally {
            if (close) {
                close();
            }
            dispatch(logout());
            dispatch(clearCart());
            destroySocket();

            localStorage.removeItem('accesstoken');
            localStorage.removeItem('refreshToken');
            localStorage.removeItem('checkoutSelectedItems');
            sessionStorage.clear();

            document.cookie.split(';').forEach((c) => {
                document.cookie = c
                    .replace(/^ +/, '')
                    .replace(
                        /=.*/,
                        '=;expires=' + new Date().toUTCString() + ';path=/'
                    );
            });

            toast.success(t('userMenu.logoutSuccess'));
            setOpenConfirmLogout(false);
            navigate('/login', { replace: true });
            setTimeout(() => setIsLoggingOut(false), 300);
        }
    };

    const handleLogoutClick = (e) => {
        e?.preventDefault?.();
        e?.stopPropagation?.();
        if (openLogoutModal) {
            if (close) {
                close();
            }
            openLogoutModal();
        } else {
            setOpenConfirmLogout(true);
        }
    };

    const handleClose = () => {
        if (close) {
            close();
        }
    };

    const toggleSection = (section) => {
        setExpandedSections((prev) => ({
            ...prev,
            [section]: !prev[section],
        }));
    };

    const MenuLink = ({ to, label, icon: Icon }) => {
        const active = isActive(to);
        return (
            <Link
                onClick={handleClose}
                to={to}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                    active
                        ? 'bg-primary/15 text-primary font-semibold'
                        : 'text-foreground/85 hover:bg-muted/70 hover:text-foreground font-medium'
                }`}
            >
                {Icon && (
                    <Icon
                        className={`w-4 h-4 shrink-0 ${
                            active ? 'text-primary' : 'text-muted-foreground'
                        }`}
                    />
                )}
                <span className="text-sm truncate">{label}</span>
            </Link>
        );
    };

    const CollapsibleGroup = ({ title, icon: Icon, sectionKey, children }) => {
        const isExpanded = expandedSections[sectionKey];
        return (
            <div className="space-y-0.5">
                <button
                    type="button"
                    onClick={() => toggleSection(sectionKey)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left rounded-xl transition-colors cursor-pointer ${
                        isExpanded
                            ? 'bg-muted/60 text-foreground'
                            : 'text-foreground/90 hover:bg-muted/50'
                    }`}
                >
                    <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                            <Icon className="w-4 h-4" />
                        </span>
                        <span className="font-semibold text-sm truncate">
                            {title}
                        </span>
                    </div>
                    <ChevronDown
                        className={`w-4 h-4 shrink-0 transition-transform duration-200 text-muted-foreground ${
                            isExpanded ? 'rotate-180' : ''
                        }`}
                    />
                </button>
                {isExpanded && (
                    <div className="ml-4 pl-2.5 border-l border-border/70 py-1 space-y-0.5">
                        {children}
                    </div>
                )}
            </div>
        );
    };

    const roleMeta = ROLE_META[user?.role] || ROLE_META.USER;

    const getStaffWorkspaceTitle = () => {
        if (user?.role === 'WAITER') return t('userMenu.staffWorkspace.WAITER');
        if (user?.role === 'CASHIER') return t('userMenu.staffWorkspace.CASHIER');
        if (user?.role === 'CHEF') return t('userMenu.staffWorkspace.CHEF');
        return t('userMenu.staffWorkspace.default');
    };

    return (
        <div
            ref={menuRef}
            className="bg-popover/98 dark:bg-[#1a1613]/98 backdrop-blur-xl border border-border/80 text-foreground rounded-2xl shadow-2xl overflow-hidden w-full max-h-[84vh] flex flex-col"
        >
            {/* User Profile Header */}
            <Link
                to="/dashboard/profile"
                onClick={handleClose}
                className="p-3.5 sm:p-4 flex items-center gap-3 hover:bg-muted/40 transition-colors shrink-0 border-b border-border/70 group"
                title={t('userMenu.viewProfileTitle')}
            >
                <img
                    src={user?.avatar || defaultAvatar}
                    alt={user?.name || t('userMenu.defaultUser')}
                    className="w-12 h-12 rounded-full object-cover ring-2 ring-primary/60 shrink-0"
                />
                <div className="min-w-0 flex-1 text-left space-y-0.5">
                    <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm font-bold text-foreground truncate">
                            {user?.name || t('userMenu.defaultUser')}
                        </span>
                        <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${roleMeta.badgeClass}`}
                        >
                            {t(roleMeta.labelKey)}
                        </span>
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                        {user?.email}
                    </p>
                </div>
                <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-all shrink-0" />
            </Link>

            {/* Navigation Body */}
            <div className="p-2.5 overflow-y-auto custom-scrollbar flex-1 space-y-2">
                {/* 1. MANAGER MENU (Grouped cleanly with left-aligned titles & crisp icons) */}
                {user?.role === 'MANAGER' && (
                    <div className="space-y-1">
                        <CollapsibleGroup
                            title={t('userMenu.groups.menu')}
                            icon={Package}
                            sectionKey="products"
                        >
                            <MenuLink
                                to="/dashboard/category"
                                label={t('userMenu.items.category')}
                                icon={Layers}
                            />
                            <MenuLink
                                to="/dashboard/sub-category"
                                label={t('userMenu.items.subCategory')}
                                icon={Layers}
                            />
                            <MenuLink
                                to="/dashboard/product"
                                label={t('userMenu.items.product')}
                                icon={Package}
                            />
                        </CollapsibleGroup>

                        <CollapsibleGroup
                            title={t('userMenu.groups.restaurant')}
                            icon={Utensils}
                            sectionKey="restaurant"
                        >
                            <MenuLink
                                to="/dashboard/table"
                                label={t('userMenu.items.table')}
                                icon={Utensils}
                            />
                            <MenuLink
                                to="/dashboard/table-orders"
                                label={t('userMenu.items.tableOrders')}
                                icon={ClipboardList}
                            />
                            <MenuLink
                                to="/dashboard/kitchen"
                                label={t('userMenu.items.kitchen')}
                                icon={ChefHat}
                            />
                            <MenuLink
                                to="/dashboard/booking"
                                label={t('userMenu.items.booking')}
                                icon={CalendarCheck}
                            />
                            <MenuLink
                                to="/dashboard/bill"
                                label={t('userMenu.items.bill')}
                                icon={Receipt}
                            />
                            <MenuLink
                                to="/dashboard/review-management"
                                label={t('userMenu.items.reviews')}
                                icon={Star}
                            />
                            <MenuLink
                                to="/dashboard/report"
                                label={t('userMenu.items.report')}
                                icon={BarChart3}
                            />
                        </CollapsibleGroup>

                        <CollapsibleGroup
                            title={t('userMenu.groups.hr')}
                            icon={Users}
                            sectionKey="hr"
                        >
                            <MenuLink
                                to="/dashboard/user-management"
                                label={t('userMenu.items.userManagement')}
                                icon={UserCheck}
                            />
                            <MenuLink
                                to="/dashboard/employee-management"
                                label={t('userMenu.items.employeeManagement')}
                                icon={Users}
                            />
                            <MenuLink
                                to="/dashboard/notification-management"
                                label={t('userMenu.items.notificationManagement')}
                                icon={Send}
                            />
                        </CollapsibleGroup>

                        <CollapsibleGroup
                            title={t('userMenu.groups.marketing')}
                            icon={TicketPercent}
                            sectionKey="marketing"
                        >
                            <MenuLink
                                to="/dashboard/voucher"
                                label={t('userMenu.items.voucher')}
                                icon={TicketPercent}
                            />
                            <MenuLink
                                to="/dashboard/knowledge"
                                label={t('userMenu.items.knowledge')}
                                icon={BookOpen}
                            />
                            <MenuLink
                                to="/dashboard/support-chat"
                                label={t('userMenu.items.supportChat')}
                                icon={MessageSquare}
                            />
                        </CollapsibleGroup>

                        <div className="pt-1.5 mt-1.5 border-t border-border/60 space-y-0.5">
                            <MenuLink
                                to="/dashboard/notifications"
                                label={t('userMenu.items.notifications')}
                                icon={Bell}
                            />
                            <MenuLink
                                to="/dashboard/profile"
                                label={t('userMenu.items.accountSettings')}
                                icon={UserCog}
                            />
                        </div>
                    </div>
                )}

                {/* 2. STAFF MENU (WAITER, CASHIER, CHEF - Direct 1-click access without clumsy nested accordions) */}
                {['WAITER', 'CASHIER', 'CHEF'].includes(user?.role) && (
                    <div className="space-y-3">
                        <div className="space-y-1">
                            <div className="px-3 pt-1 pb-0.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                                <Briefcase className="w-3.5 h-3.5 text-primary shrink-0" />
                                <span>{getStaffWorkspaceTitle()}</span>
                            </div>

                            {['WAITER', 'CASHIER'].includes(user?.role) && (
                                <>
                                    {user?.role === 'WAITER' && (
                                        <MenuLink
                                            to="/dashboard/table"
                                            label={t('userMenu.items.table')}
                                            icon={Utensils}
                                        />
                                    )}
                                    <MenuLink
                                        to="/dashboard/table-orders"
                                        label={t('userMenu.items.tableOrders')}
                                        icon={ClipboardList}
                                    />
                                    <MenuLink
                                        to="/dashboard/booking"
                                        label={t('userMenu.items.booking')}
                                        icon={CalendarCheck}
                                    />
                                    <MenuLink
                                        to="/dashboard/bill"
                                        label={t('userMenu.items.bill')}
                                        icon={Receipt}
                                    />
                                </>
                            )}

                            {user?.role === 'CHEF' && (
                                <MenuLink
                                    to="/dashboard/kitchen"
                                    label={t('userMenu.items.kitchenManagement')}
                                    icon={ChefHat}
                                />
                            )}
                        </div>

                        <div className="pt-2 border-t border-border/60 space-y-1">
                            <div className="px-3 pb-0.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                                {t('userMenu.groups.internalPersonal')}
                            </div>

                            <MenuLink
                                to="/dashboard/notifications"
                                label={t('userMenu.items.internalNotifications')}
                                icon={Bell}
                            />

                            <MenuLink
                                to="/dashboard/profile"
                                label={t('userMenu.items.personalAccount')}
                                icon={UserCog}
                            />
                        </div>
                    </div>
                )}

                {/* 3. CUSTOMER MENU (USER - Direct 1-click access) */}
                {user?.role === 'USER' && (
                    <div className="space-y-1">
                        <div className="px-3 pt-1 pb-0.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            {t('userMenu.groups.myAccount')}
                        </div>
                        <MenuLink
                            to="/dashboard/profile"
                            label={t('userMenu.items.profileInfo')}
                            icon={UserCog}
                        />
                        <MenuLink
                            to="/dashboard/my-orders"
                            label={t('userMenu.items.myOrders')}
                            icon={ShoppingBag}
                        />
                        <MenuLink
                            to="/dashboard/notifications"
                            label={t('userMenu.items.notifications')}
                            icon={Bell}
                        />
                    </div>
                )}
            </div>

            {/* Logout Footer */}
            <div className="p-2.5 border-t border-border/70 shrink-0">
                <button
                    type="button"
                    onClick={handleLogoutClick}
                    className="w-full h-10 flex items-center justify-center gap-2 text-sm font-bold text-rose-500 bg-rose-500/5 hover:bg-rose-600 hover:text-white rounded-xl border border-rose-500/25 hover:border-rose-600 transition-colors cursor-pointer"
                >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>{t('userMenu.logout')}</span>
                </button>
            </div>

            {openConfirmLogout && (
                <ConfirmBox
                    close={() => setOpenConfirmLogout(false)}
                    cancel={() => setOpenConfirmLogout(false)}
                    confirm={handleLogout}
                    title={t('userMenu.logoutConfirmTitle')}
                    message={t('userMenu.logoutConfirmMessage')}
                    confirmText={t('userMenu.logout')}
                    cancelText={t('common.cancel')}
                    confirmVariant="destructive"
                />
            )}
        </div>
    );
};

export default UserMenu;
