'use client';
import { useState, useEffect } from 'react';
import {
    BarChart2,
    Package,
    Layers,
    TicketPercent,
    Settings,
    HelpCircle,
    Menu,
    PanelLeftClose,
    LocateIcon,
    Clock,
    FileText,
    MessageSquare,
    ChevronDown,
    Users,
    UserCheck,
    Calendar,
    Utensils,
    CheckSquare,
    LayoutDashboard,
    TrendingUp,
    Bell,
    ChefHat,
    Star,
    Send,
    Briefcase,
    X,
    BookOpen,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
    TooltipProvider,
} from '@/components/ui/tooltip';
import { Link, useLocation } from 'react-router-dom';
import logo from '@/assets/logo.png';
import logoLight from '@/assets/logo2.png';
import { useSelector } from 'react-redux';
import { RootState } from '@/store/store';
import { useSupportChat } from '@/contexts/SupportChatContext';
import {
    getDefaultWorkspaceByRole,
    isRestaurantStaff,
} from '@/utils/routePermissions';
// TypeScript types for navigation
interface NavigationItem {
    name: string;
    href: string;
    icon: any;
    roles?: string[];
}
interface NavigationSection {
    key: string;
    title: string;
    icon: any;
    roles: string[];
    items: NavigationItem[];
}
// Grouped navigation sections
const navigationSections: NavigationSection[] = [
    {
        key: 'products',
        title: 'Quản lý Thực đơn',
        icon: Package,
        roles: ['MANAGER'],
        items: [
            { name: 'Danh mục', href: '/dashboard/category', icon: Layers },
            {
                name: 'Loại sản phẩm',
                href: '/dashboard/sub-category',
                icon: Layers,
            },
            { name: 'Sản phẩm', href: '/dashboard/product', icon: Package },
        ],
    },
    {
        key: 'restaurant',
        title: 'Nhà hàng & Bếp',
        icon: Utensils,
        roles: ['MANAGER', 'WAITER', 'CASHIER', 'CHEF'],
        items: [
            {
                name: 'Bàn ăn',
                href: '/dashboard/table',
                icon: Utensils,
                roles: ['MANAGER'],
            },
            {
                name: 'Đơn gọi món (POS)',
                href: '/dashboard/table-orders',
                icon: FileText,
                roles: ['MANAGER', 'WAITER', 'CASHIER'],
            },
            {
                name: 'Màn hình Bếp (KDS)',
                href: '/dashboard/kitchen',
                icon: ChefHat,
                roles: ['MANAGER', 'CHEF'],
            },
            {
                name: 'Đặt bàn',
                href: '/dashboard/booking',
                icon: Calendar,
                roles: ['MANAGER', 'WAITER', 'CASHIER'],
            },
            {
                name: 'Hóa đơn',
                href: '/dashboard/bill',
                icon: FileText,
                roles: ['MANAGER', 'WAITER', 'CASHIER'],
            },
            {
                name: 'Đánh giá món ăn',
                href: '/dashboard/review-management',
                icon: Star,
                roles: ['MANAGER'],
            },
            {
                name: 'Báo cáo',
                href: '/dashboard/report',
                icon: BarChart2,
                roles: ['MANAGER'],
            },
        ],
    },
    {
        key: 'hr',
        title: 'Nhân sự & Khách hàng',
        icon: Users,
        roles: ['MANAGER'],
        items: [
            {
                name: 'Tài khoản khách hàng',
                href: '/dashboard/user-management',
                icon: UserCheck,
            },
            {
                name: 'Hồ sơ nhân viên',
                href: '/dashboard/employee-management',
                icon: Users,
            },
            {
                name: 'Tạo thông báo',
                href: '/dashboard/notification-management',
                icon: Send,
            },
        ],
    },
    {
        key: 'reports',
        title: 'Khuyến mãi & CSKH',
        icon: TicketPercent,
        roles: ['MANAGER'],
        items: [
            {
                name: 'Mã giảm giá',
                href: '/dashboard/voucher',
                icon: TicketPercent,
            },
            {
                name: 'Tri thức Chatbot AI',
                href: '/dashboard/knowledge',
                icon: BookOpen,
            },
        ],
    },
    {
        key: 'employee',
        title: 'Khu vực Nhân viên',
        icon: Briefcase,
        roles: ['MANAGER', 'WAITER', 'CHEF', 'CASHIER'],
        items: [
            {
                name: 'Thông báo',
                href: '/dashboard/notifications',
                icon: Bell,
            },
        ],
    },
    {
        key: 'personal',
        title: 'Cá nhân',
        icon: Settings,
        roles: ['USER'],
        items: [
            {
                name: 'Đơn món & Tiến độ món',
                href: '/dashboard/my-orders',
                icon: Clock,
            },
            {
                name: 'Thông báo',
                href: '/dashboard/notifications',
                icon: Bell,
            },
        ],
    },
];
const bottomNavigation = [
    { name: 'Tài khoản', href: '/dashboard/profile', icon: Settings },
    {
        name: 'Hỗ trợ khách hàng',
        href: '/dashboard/support-chat',
        icon: MessageSquare,
        roles: ['MANAGER'],
    },
];

// Helper to determine which section a route belongs to
const findSectionForPath = (path: string): string | null => {
    for (const section of navigationSections) {
        if (
            section.items.some(
                (item) =>
                    path === item.href ||
                    (item.href !== '/dashboard' && path.startsWith(item.href))
            )
        ) {
            return section.key;
        }
    }
    return null;
};

const SIDEBAR_EASE =
    'duration-300 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none';

interface SidebarNavItemProps {
    item: NavigationItem;
    pathname: string;
    collapsed: boolean;
    unreadCount: number;
    onNavigate: () => void;
}

// Defined outside Sidebar so React preserves DOM nodes and CSS transitions play smoothly
function SidebarNavItem({
    item,
    pathname,
    collapsed,
    unreadCount,
    onNavigate,
}: SidebarNavItemProps) {
    return (
        <Tooltip delayDuration={0}>
            <TooltipTrigger asChild>
                <Link
                    to={item.href}
                    onClick={onNavigate}
                    className={cn(
                        'relative flex items-center rounded-xl py-2 text-sm font-medium overflow-hidden transition-[padding,background-color,color]',
                        SIDEBAR_EASE,
                        pathname === item.href
                            ? 'bg-primary/15 text-primary font-semibold'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                        collapsed ? 'px-[19px]' : 'px-3'
                    )}
                >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <span
                        className={cn(
                            'truncate whitespace-nowrap overflow-hidden transition-[max-width,opacity,transform,margin] duration-200 ease-out motion-reduce:transition-none',
                            collapsed
                                ? 'ml-0 max-w-0 opacity-0 -translate-x-1 pointer-events-none'
                                : 'ml-3 max-w-[180px] opacity-100 translate-x-0'
                        )}
                    >
                        {item.name}
                    </span>
                    {item.name === 'Hỗ trợ khách hàng' && unreadCount > 0 && (
                        <span
                            className={cn(
                                'flex items-center justify-center rounded-full bg-red-500 font-bold text-white shrink-0 transition-all duration-200 motion-reduce:transition-none',
                                collapsed
                                    ? 'absolute top-0.5 right-1 h-4 min-w-4 px-0.5 text-[9px]'
                                    : 'ml-auto h-5 min-w-5 px-1 text-[10px]'
                            )}
                        >
                            {unreadCount > 9 ? '9+' : unreadCount}
                        </span>
                    )}
                </Link>
            </TooltipTrigger>
            {collapsed && (
                <TooltipContent
                    side="right"
                    className="flex items-center gap-4"
                >
                    {item.name}
                </TooltipContent>
            )}
        </Tooltip>
    );
}

interface SidebarMenuSectionProps {
    section: NavigationSection;
    userRole: string;
    pathname: string;
    collapsed: boolean;
    isExpanded: boolean;
    unreadCount: number;
    onToggle: (sectionKey: string) => void;
    onNavigate: () => void;
}

function SidebarMenuSection({
    section,
    userRole,
    pathname,
    collapsed,
    isExpanded,
    unreadCount,
    onToggle,
    onNavigate,
}: SidebarMenuSectionProps) {
    const visibleItems = section.items.filter(
        (item) => !item.roles || item.roles.includes(userRole)
    );
    if (visibleItems.length === 0) return null;

    const sectionTitle =
        section.key === 'restaurant'
            ? userRole === 'CHEF'
                ? 'Khu vực Bếp'
                : userRole === 'WAITER'
                  ? 'Nghiệp vụ Phục vụ'
                  : userRole === 'CASHIER'
                    ? 'Nghiệp vụ Thu ngân'
                    : section.title
            : section.title;

    const SectionIcon =
        section.key === 'restaurant' && userRole === 'CHEF'
            ? ChefHat
            : section.icon;

    const isOpen = isExpanded && !collapsed;

    return (
        <div className="mb-1">
            <Tooltip delayDuration={0}>
                <TooltipTrigger asChild>
                    <button
                        type="button"
                        onClick={() => onToggle(section.key)}
                        aria-expanded={isOpen}
                        className={cn(
                            'w-full flex items-center py-2.5 rounded-xl text-left cursor-pointer overflow-hidden',
                            'text-sm font-semibold text-foreground/85',
                            'hover:bg-muted hover:text-foreground',
                            'transition-[padding,background-color,color]',
                            SIDEBAR_EASE,
                            collapsed ? 'px-[19px]' : 'px-3'
                        )}
                    >
                        <SectionIcon className="h-4 w-4 text-primary shrink-0" />
                        <span
                            className={cn(
                                'truncate whitespace-nowrap overflow-hidden transition-[max-width,opacity,transform,margin] duration-200 ease-out motion-reduce:transition-none',
                                collapsed
                                    ? 'ml-0 max-w-0 opacity-0 -translate-x-1 pointer-events-none'
                                    : 'ml-2.5 max-w-[175px] opacity-100 translate-x-0 flex-1'
                            )}
                        >
                            {sectionTitle}
                        </span>
                        <ChevronDown
                            className={cn(
                                'h-4 shrink-0 text-muted-foreground transition-[transform,opacity,width,margin] duration-200 ease-out motion-reduce:transition-none',
                                isExpanded && 'rotate-180',
                                collapsed
                                    ? 'ml-0 w-0 opacity-0 overflow-hidden'
                                    : 'ml-2 w-4 opacity-100'
                            )}
                        />
                    </button>
                </TooltipTrigger>
                {collapsed && (
                    <TooltipContent side="right">{sectionTitle}</TooltipContent>
                )}
            </Tooltip>
            <div
                className={cn(
                    'grid transition-[grid-template-rows,opacity,margin,visibility]',
                    SIDEBAR_EASE,
                    isOpen
                        ? 'grid-rows-[1fr] opacity-100 mt-1 visible'
                        : 'grid-rows-[0fr] opacity-0 mt-0 invisible pointer-events-none'
                )}
                aria-hidden={!isOpen}
            >
                <div className="overflow-hidden">
                    <div className="ml-4 pl-2.5 border-l border-border/70 space-y-0.5 py-0.5">
                        {visibleItems.map((item) => (
                            <SidebarNavItem
                                key={item.href}
                                item={item}
                                pathname={pathname}
                                collapsed={false}
                                unreadCount={unreadCount}
                                onNavigate={onNavigate}
                            />
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}

interface SidebarProps {
    isMobileOpen?: boolean;
    setIsMobileOpen?: React.Dispatch<React.SetStateAction<boolean>> | ((open: boolean) => void);
}

export function Sidebar({
    isMobileOpen: propMobileOpen,
    setIsMobileOpen: propSetMobileOpen,
}: SidebarProps = {}) {
    const { pathname } = useLocation();
    const [isCollapsed, setIsCollapsed] = useState(false);
    const [localMobileOpen, setLocalMobileOpen] = useState(false);

    const isMobileOpen = propMobileOpen !== undefined ? propMobileOpen : localMobileOpen;
    const setIsMobileOpen = propSetMobileOpen || setLocalMobileOpen;
    const collapsed = isCollapsed && !isMobileOpen;

    // Helper to find which section matches the current path
    const activeSectionKey = findSectionForPath(pathname);

    // State for collapsible menu sections with sessionStorage preservation
    const [expandedSections, setExpandedSections] = useState<
        Record<string, boolean>
    >(() => {
        const initial: Record<string, boolean> = {
            products: false,
            restaurant: false,
            hr: false,
            reports: false,
            employee: false,
            personal: false,
        };
        try {
            const saved = sessionStorage.getItem('admin_sidebar_expanded');
            if (saved) {
                Object.assign(initial, JSON.parse(saved));
            }
        } catch (_) {}
        if (activeSectionKey) {
            initial[activeSectionKey] = true;
        }
        return initial;
    });

    const user = useSelector((state: RootState) => state.user);
    const { unreadCount } = useSupportChat();

    // When navigating to any route, ensure its parent section is open without collapsing sections the user expanded
    useEffect(() => {
        const activeKey = findSectionForPath(pathname);
        if (activeKey) {
            setExpandedSections((prev) => {
                if (prev[activeKey]) return prev;
                const next = { ...prev, [activeKey]: true };
                try {
                    sessionStorage.setItem('admin_sidebar_expanded', JSON.stringify(next));
                } catch (_) {}
                return next;
            });
        }
    }, [pathname]);

    // Toggle section expand/collapse and save to sessionStorage
    const toggleSection = (sectionKey: string) => {
        setExpandedSections((prev) => {
            const next = {
                ...prev,
                [sectionKey]: !prev[sectionKey],
            };
            try {
                sessionStorage.setItem('admin_sidebar_expanded', JSON.stringify(next));
            } catch (_) {}
            return next;
        });
    };

    const closeMobile = () => {
        if (typeof setIsMobileOpen === 'function') {
            setIsMobileOpen(false);
        }
    };

    // Filter sections by user role
    const visibleSections = navigationSections.filter((section) =>
        section.roles.includes(user.role)
    );
    return (
        <TooltipProvider>
            <>
                {/* Mobile Backdrop */}
                <div
                    className={cn(
                        'fixed inset-0 bg-black/60 backdrop-blur-xs z-50 lg:hidden transition-opacity duration-300 ease-out motion-reduce:transition-none',
                        isMobileOpen
                            ? 'opacity-100 pointer-events-auto'
                            : 'opacity-0 pointer-events-none'
                    )}
                    onClick={closeMobile}
                    aria-hidden="true"
                />

                <aside
                    className={cn(
                        'fixed inset-y-0 left-0 z-50 flex flex-col bg-background border-r border-border overflow-hidden transition-[width,transform] lg:sticky lg:top-0 lg:h-dvh lg:z-auto shrink-0 shadow-2xl lg:shadow-none will-change-[width,transform]',
                        SIDEBAR_EASE,
                        collapsed ? 'w-72 max-w-[85vw] lg:w-[72px]' : 'w-72 max-w-[85vw]',
                        isMobileOpen
                            ? 'translate-x-0'
                            : '-translate-x-full lg:translate-x-0'
                    )}
                >
                    <div className="border-b border-border">
                        <div
                            className={cn(
                                'flex h-16 items-center overflow-hidden transition-[padding]',
                                SIDEBAR_EASE,
                                collapsed ? 'px-1.5' : 'px-4'
                            )}
                        >
                            <Link
                                to={
                                    isRestaurantStaff(user?.role)
                                        ? getDefaultWorkspaceByRole(user?.role)
                                        : '/'
                                }
                                onClick={closeMobile}
                                className="flex items-center font-semibold min-w-0 shrink-0"
                            >
                                <img
                                    src={logoLight}
                                    alt="RestoHub logo"
                                    className={cn(
                                        'dark:hidden shrink-0 object-contain transition-[width,height]',
                                        SIDEBAR_EASE,
                                        collapsed ? 'w-6 h-6' : 'w-[26px] h-[26px]'
                                    )}
                                />
                                <img
                                    src={logo}
                                    alt="RestoHub logo"
                                    className={cn(
                                        'hidden dark:block shrink-0 object-contain transition-[width,height]',
                                        SIDEBAR_EASE,
                                        collapsed ? 'w-6 h-6' : 'w-[26px] h-[26px]'
                                    )}
                                />
                                <span
                                    className={cn(
                                        'tracking-wide font-bold whitespace-nowrap overflow-hidden transition-[max-width,opacity,transform,margin] duration-200 ease-out motion-reduce:transition-none',
                                        collapsed
                                            ? 'ml-0 max-w-0 opacity-0 -translate-x-1 pointer-events-none'
                                            : 'ml-2 max-w-[140px] opacity-100 translate-x-0'
                                    )}
                                >
                                    RestoHub
                                </span>
                            </Link>

                            {/* Mobile close button */}
                            <Button
                                variant="ghost"
                                size="icon"
                                className="ml-auto h-8 w-8 lg:hidden shrink-0"
                                onClick={closeMobile}
                                aria-label="Đóng menu"
                            >
                                <X className="h-5 w-5" />
                            </Button>

                            {/* Desktop collapse button */}
                            <Button
                                variant="ghost"
                                size="icon"
                                title={isCollapsed ? 'Mở rộng menu' : 'Thu gọn menu'}
                                className="ml-auto h-8 w-8 hidden lg:inline-flex items-center justify-center shrink-0"
                                onClick={() => setIsCollapsed(!isCollapsed)}
                            >
                                <PanelLeftClose
                                    className={cn(
                                        'h-5 w-5 transition-transform',
                                        SIDEBAR_EASE,
                                        isCollapsed && 'rotate-180'
                                    )}
                                />
                                <span className="sr-only">
                                    {isCollapsed ? 'Expand' : 'Collapse'}{' '}
                                    Sidebar
                                </span>
                            </Button>
                        </div>
                    </div>
                    <div className="flex-1 overflow-y-auto overflow-x-hidden scrollbarCustom">
                        <nav className="flex-1 space-y-1 px-2 py-4">
                            {visibleSections.map((section) => (
                                <SidebarMenuSection
                                    key={section.key}
                                    section={section}
                                    userRole={user.role}
                                    pathname={pathname}
                                    collapsed={collapsed}
                                    isExpanded={Boolean(expandedSections[section.key])}
                                    unreadCount={unreadCount}
                                    onToggle={toggleSection}
                                    onNavigate={closeMobile}
                                />
                            ))}
                        </nav>
                    </div>
                    <div className="border-t border-border p-2">
                        <nav className="space-y-1">
                            {bottomNavigation
                                .filter((item) => !item.roles || item.roles.includes(user.role))
                                .map((item) => (
                                    <SidebarNavItem
                                        key={item.name}
                                        item={item}
                                        pathname={pathname}
                                        collapsed={collapsed}
                                        unreadCount={unreadCount}
                                        onNavigate={closeMobile}
                                    />
                                ))}
                        </nav>
                    </div>
                </aside>
            </>
        </TooltipProvider>
    );
}
