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
    // NavItem component for individual links
    const NavItem = ({
        item,
        isBottom = false,
    }: {
        item: NavigationItem;
        isBottom?: boolean;
    }) => (
        <Tooltip delayDuration={0}>
            <TooltipTrigger asChild>
                <Link
                    to={item.href}
                    onClick={() => {
                        if (typeof setIsMobileOpen === 'function') {
                            setIsMobileOpen(false);
                        }
                    }}
                    className={cn(
                        'relative flex items-center rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                        pathname === item.href
                            ? 'bg-primary/15 text-primary font-semibold'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                        isCollapsed && 'justify-center px-2'
                    )}
                >
                    <item.icon
                        className={cn('h-4 w-4 shrink-0', !isCollapsed && 'mr-3')}
                    />
                    {!isCollapsed && <span className="truncate">{item.name}</span>}
                    {item.name === 'Hỗ trợ khách hàng' && unreadCount > 0 && (
                        <span
                            className={cn(
                                'ml-auto flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white',
                                isCollapsed && 'absolute -top-1 -right-1'
                            )}
                        >
                            {unreadCount > 9 ? '9+' : unreadCount}
                        </span>
                    )}
                </Link>
            </TooltipTrigger>
            {isCollapsed && (
                <TooltipContent
                    side="right"
                    className="flex items-center gap-4"
                >
                    {item.name}
                </TooltipContent>
            )}
        </Tooltip>
    );
    // MenuSection component for collapsible groups
    const MenuSection = ({ section }: { section: NavigationSection }) => {
        // Filter items by role
        const visibleItems = section.items.filter(
            (item) => !item.roles || item.roles.includes(user.role)
        );
        if (visibleItems.length === 0) return null;
        const isExpanded = expandedSections[section.key];

        // Format section title and icon depending on role
        const sectionTitle =
            section.key === 'restaurant'
                ? user.role === 'CHEF'
                    ? 'Khu vực Bếp'
                    : user.role === 'WAITER'
                      ? 'Nghiệp vụ Phục vụ'
                      : user.role === 'CASHIER'
                        ? 'Nghiệp vụ Thu ngân'
                        : section.title
                : section.title;

        const SectionIcon =
            section.key === 'restaurant' && user.role === 'CHEF'
                ? ChefHat
                : section.icon;

        return (
            <div className="mb-1">
                <Tooltip delayDuration={0}>
                    <TooltipTrigger asChild>
                        <button
                            type="button"
                            onClick={() => toggleSection(section.key)}
                            className={cn(
                                'w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left cursor-pointer',
                                'text-sm font-semibold text-foreground/85',
                                'hover:bg-muted hover:text-foreground',
                                'transition-colors',
                                isCollapsed && 'justify-center px-2'
                            )}
                        >
                            {!isCollapsed && (
                                <>
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <SectionIcon className="h-4 w-4 text-primary shrink-0" />
                                        <span className="truncate">
                                            {sectionTitle}
                                        </span>
                                    </div>
                                    <ChevronDown
                                        className={cn(
                                            'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200',
                                            isExpanded && 'rotate-180'
                                        )}
                                    />
                                </>
                            )}
                            {isCollapsed && (
                                <SectionIcon className="h-4 w-4 text-primary shrink-0" />
                            )}
                        </button>
                    </TooltipTrigger>
                    {isCollapsed && (
                        <TooltipContent side="right">
                            {sectionTitle}
                        </TooltipContent>
                    )}
                </Tooltip>
                {isExpanded && !isCollapsed && (
                    <div className="ml-4 pl-2.5 border-l border-border/70 mt-1 space-y-0.5">
                        {visibleItems.map((item) => (
                            <NavItem key={item.href} item={item} />
                        ))}
                    </div>
                )}
            </div>
        );
    };
    // Filter sections by user role
    const visibleSections = navigationSections.filter((section) =>
        section.roles.includes(user.role)
    );
    return (
        <TooltipProvider>
            <>
                {/* Mobile Backdrop */}
                {isMobileOpen && (
                    <div
                        className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 lg:hidden transition-opacity"
                        onClick={() => setIsMobileOpen(false)}
                        aria-hidden="true"
                    />
                )}

                <aside
                    className={cn(
                        'fixed inset-y-0 left-0 z-50 flex flex-col bg-background border-r border-border transition-transform duration-300 ease-in-out lg:sticky lg:top-0 lg:h-dvh lg:z-auto shrink-0 shadow-2xl lg:shadow-none',
                        isCollapsed ? 'w-[72px]' : 'w-72 max-w-[85vw]',
                        isMobileOpen
                            ? 'translate-x-0'
                            : '-translate-x-full lg:translate-x-0'
                    )}
                >
                    <div className="border-b border-border">
                        <div
                            className={cn(
                                'flex h-16 items-center gap-2 px-4',
                                isCollapsed && 'justify-center px-2'
                            )}
                        >
                            <Link
                                to={
                                    isRestaurantStaff(user?.role)
                                        ? getDefaultWorkspaceByRole(user?.role)
                                        : '/'
                                }
                                onClick={() => setIsMobileOpen(false)}
                                className="flex items-center gap-2 font-semibold"
                            >
                                <img
                                    src={logo}
                                    alt="RestoHub logo"
                                    width={26}
                                    height={26}
                                />
                                {(!isCollapsed || isMobileOpen) && (
                                    <span className="tracking-wide font-bold">
                                        RestoHub
                                    </span>
                                )}
                            </Link>

                            {/* Mobile close button */}
                            <Button
                                variant="ghost"
                                size="icon"
                                className="ml-auto h-8 w-8 lg:hidden"
                                onClick={() => setIsMobileOpen(false)}
                                aria-label="Đóng menu"
                            >
                                <X className="h-5 w-5" />
                            </Button>

                            {/* Desktop collapse button */}
                            <Button
                                variant="ghost"
                                size="icon"
                                className={cn(
                                    'ml-auto h-8 w-8 hidden lg:inline-flex items-center justify-center',
                                    isCollapsed && 'ml-0'
                                )}
                                onClick={() => setIsCollapsed(!isCollapsed)}
                            >
                                <PanelLeftClose
                                    className={cn(
                                        'h-5 w-5 transition-transform',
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
                    <div className="flex-1 overflow-auto">
                        <nav className="flex-1 space-y-1 px-2 py-4">
                            {visibleSections.map((section) => (
                                <MenuSection
                                    key={section.key}
                                    section={section}
                                />
                            ))}
                        </nav>
                    </div>
                    <div className="border-t border-border p-2">
                        <nav className="space-y-1">
                            {bottomNavigation
                                .filter((item) => !item.roles || item.roles.includes(user.role))
                                .map((item) => (
                                    <NavItem key={item.name} item={item} isBottom />
                                ))}
                        </nav>
                    </div>
                </aside>
            </>
        </TooltipProvider>
    );
}
