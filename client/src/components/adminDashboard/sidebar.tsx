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
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
import { useLanguage } from '@/context/LanguageContext';
// TypeScript types for navigation
interface NavigationItem {
    labelKey: string;
    href: string;
    icon: any;
    roles?: string[];
}
interface NavigationSection {
    key: string;
    titleKey: string;
    icon: any;
    roles: string[];
    items: NavigationItem[];
}
// Grouped navigation sections
const navigationSections: NavigationSection[] = [
    {
        key: 'products',
        titleKey: 'dashboardNav.sections.products',
        icon: Package,
        roles: ['MANAGER'],
        items: [
            { labelKey: 'dashboardNav.items.category', href: '/dashboard/category', icon: Layers },
            {
                labelKey: 'dashboardNav.items.subCategory',
                href: '/dashboard/sub-category',
                icon: Layers,
            },
            { labelKey: 'dashboardNav.items.product', href: '/dashboard/product', icon: Package },
        ],
    },
    {
        key: 'restaurant',
        titleKey: 'dashboardNav.sections.restaurant',
        icon: Utensils,
        roles: ['MANAGER', 'WAITER', 'CASHIER', 'CHEF'],
        items: [
            {
                labelKey: 'dashboardNav.items.table',
                href: '/dashboard/table',
                icon: Utensils,
                roles: ['MANAGER', 'WAITER'],
            },
            {
                labelKey: 'dashboardNav.items.tableOrders',
                href: '/dashboard/table-orders',
                icon: FileText,
                roles: ['MANAGER', 'WAITER', 'CASHIER'],
            },
            {
                labelKey: 'dashboardNav.items.kitchen',
                href: '/dashboard/kitchen',
                icon: ChefHat,
                roles: ['MANAGER', 'CHEF'],
            },
            {
                labelKey: 'dashboardNav.items.booking',
                href: '/dashboard/booking',
                icon: Calendar,
                roles: ['MANAGER', 'WAITER', 'CASHIER'],
            },
            {
                labelKey: 'dashboardNav.items.bill',
                href: '/dashboard/bill',
                icon: FileText,
                roles: ['MANAGER', 'WAITER', 'CASHIER'],
            },
            {
                labelKey: 'dashboardNav.items.reviews',
                href: '/dashboard/review-management',
                icon: Star,
                roles: ['MANAGER'],
            },
            {
                labelKey: 'dashboardNav.items.report',
                href: '/dashboard/report',
                icon: BarChart2,
                roles: ['MANAGER'],
            },
        ],
    },
    {
        key: 'hr',
        titleKey: 'dashboardNav.sections.hr',
        icon: Users,
        roles: ['MANAGER'],
        items: [
            {
                labelKey: 'dashboardNav.items.userManagement',
                href: '/dashboard/user-management',
                icon: UserCheck,
            },
            {
                labelKey: 'dashboardNav.items.employeeManagement',
                href: '/dashboard/employee-management',
                icon: Users,
            },
            {
                labelKey: 'dashboardNav.items.notificationManagement',
                href: '/dashboard/notification-management',
                icon: Send,
            },
        ],
    },
    {
        key: 'reports',
        titleKey: 'dashboardNav.sections.marketing',
        icon: TicketPercent,
        roles: ['MANAGER'],
        items: [
            {
                labelKey: 'dashboardNav.items.voucher',
                href: '/dashboard/voucher',
                icon: TicketPercent,
            },
            {
                labelKey: 'dashboardNav.items.knowledge',
                href: '/dashboard/knowledge',
                icon: BookOpen,
            },
        ],
    },
    {
        key: 'employee',
        titleKey: 'dashboardNav.sections.employee',
        icon: Briefcase,
        roles: ['MANAGER', 'WAITER', 'CHEF', 'CASHIER'],
        items: [
            {
                labelKey: 'dashboardNav.items.notifications',
                href: '/dashboard/notifications',
                icon: Bell,
            },
        ],
    },
    {
        key: 'personal',
        titleKey: 'dashboardNav.sections.personal',
        icon: Settings,
        roles: ['USER'],
        items: [
            {
                labelKey: 'dashboardNav.items.myOrders',
                href: '/dashboard/my-orders',
                icon: Clock,
            },
            {
                labelKey: 'dashboardNav.items.notifications',
                href: '/dashboard/notifications',
                icon: Bell,
            },
        ],
    },
];
const bottomNavigation: NavigationItem[] = [
    { labelKey: 'dashboardNav.items.profile', href: '/dashboard/profile', icon: Settings },
    {
        labelKey: 'dashboardNav.items.supportChat',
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
    const { t } = useLanguage();
    const label = t(item.labelKey);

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
                        {label}
                    </span>
                    {item.href === '/dashboard/support-chat' && unreadCount > 0 && (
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
                    {label}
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
    const { t } = useLanguage();
    const [flyoutOpen, setFlyoutOpen] = useState(false);

    useEffect(() => {
        if (!collapsed) setFlyoutOpen(false);
    }, [collapsed]);

    const visibleItems = section.items.filter(
        (item) => !item.roles || item.roles.includes(userRole)
    );
    if (visibleItems.length === 0) return null;

    const sectionTitle =
        section.key === 'restaurant'
            ? userRole === 'CHEF'
                ? t('dashboardNav.sections.kitchenArea')
                : userRole === 'WAITER'
                  ? t('dashboardNav.sections.waiterOps')
                  : userRole === 'CASHIER'
                    ? t('dashboardNav.sections.cashierOps')
                    : t(section.titleKey)
            : t(section.titleKey);

    const SectionIcon =
        section.key === 'restaurant' && userRole === 'CHEF'
            ? ChefHat
            : section.icon;

    const hasActiveItem = visibleItems.some(
        (item) =>
            pathname === item.href ||
            (item.href !== '/dashboard' && pathname.startsWith(item.href + '/'))
    );
    const isOpen = isExpanded && !collapsed;

    if (collapsed) {
        return (
            <div className="mb-1">
                <DropdownMenu open={flyoutOpen} onOpenChange={setFlyoutOpen}>
                    <Tooltip delayDuration={0} open={flyoutOpen ? false : undefined}>
                        <TooltipTrigger asChild>
                            <DropdownMenuTrigger asChild>
                                <button
                                    type="button"
                                    aria-label={sectionTitle}
                                    aria-expanded={flyoutOpen}
                                    className={cn(
                                        'w-full flex items-center py-2.5 px-[19px] rounded-xl text-left cursor-pointer overflow-hidden',
                                        'text-sm font-semibold transition-[padding,background-color,color]',
                                        SIDEBAR_EASE,
                                        hasActiveItem || flyoutOpen
                                            ? 'bg-primary/15 text-primary'
                                            : 'text-foreground/85 hover:bg-muted hover:text-foreground'
                                    )}
                                >
                                    <SectionIcon className="h-4 w-4 text-primary shrink-0" />
                                </button>
                            </DropdownMenuTrigger>
                        </TooltipTrigger>
                        <TooltipContent side="right">{sectionTitle}</TooltipContent>
                    </Tooltip>
                    <DropdownMenuContent
                        side="right"
                        align="start"
                        sideOffset={10}
                        className="w-56 p-1.5 rounded-xl border border-border bg-popover shadow-xl"
                    >
                        <DropdownMenuLabel className="px-2.5 py-1.5 text-xs font-bold text-muted-foreground uppercase tracking-wider">
                            {sectionTitle}
                        </DropdownMenuLabel>
                        <DropdownMenuSeparator className="my-1" />
                        <div className="space-y-0.5">
                            {visibleItems.map((item) => {
                                const isActive = pathname === item.href;
                                return (
                                    <DropdownMenuItem key={item.href} asChild className="p-0 focus:bg-transparent">
                                        <Link
                                            to={item.href}
                                            onClick={() => {
                                                setFlyoutOpen(false);
                                                onNavigate();
                                            }}
                                            className={cn(
                                                'flex items-center gap-2.5 w-full rounded-lg px-2.5 py-2 text-sm font-medium transition-colors cursor-pointer',
                                                isActive
                                                    ? 'bg-primary/15 text-primary font-semibold'
                                                    : 'text-foreground/85 hover:bg-muted hover:text-foreground'
                                            )}
                                        >
                                            <item.icon className="h-4 w-4 shrink-0" />
                                            <span className="truncate flex-1">{t(item.labelKey)}</span>
                                            {item.href === '/dashboard/support-chat' && unreadCount > 0 && (
                                                <span className="flex items-center justify-center rounded-full bg-red-500 font-bold text-white h-5 min-w-5 px-1 text-[10px]">
                                                    {unreadCount > 9 ? '9+' : unreadCount}
                                                </span>
                                            )}
                                        </Link>
                                    </DropdownMenuItem>
                                );
                            })}
                        </div>
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>
        );
    }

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
                            'px-3'
                        )}
                    >
                        <SectionIcon className="h-4 w-4 text-primary shrink-0" />
                        <span className="truncate whitespace-nowrap overflow-hidden ml-2.5 max-w-[175px] opacity-100 translate-x-0 flex-1 transition-[max-width,opacity,transform,margin] duration-200 ease-out motion-reduce:transition-none">
                            {sectionTitle}
                        </span>
                        <ChevronDown
                            className={cn(
                                'h-4 shrink-0 text-muted-foreground ml-2 w-4 opacity-100 transition-[transform,opacity,width,margin] duration-200 ease-out motion-reduce:transition-none',
                                isExpanded && 'rotate-180'
                            )}
                        />
                    </button>
                </TooltipTrigger>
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
    const { t } = useLanguage();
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
                                aria-label={t('dashboardNav.closeMenu')}
                            >
                                <X className="h-5 w-5" />
                            </Button>

                            {/* Desktop collapse button */}
                            <Button
                                variant="ghost"
                                size="icon"
                                title={
                                    isCollapsed
                                        ? t('dashboardNav.expandSidebar')
                                        : t('dashboardNav.collapseSidebar')
                                }
                                aria-label={
                                    isCollapsed
                                        ? t('dashboardNav.expandSidebar')
                                        : t('dashboardNav.collapseSidebar')
                                }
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
                                    {isCollapsed
                                        ? t('dashboardNav.expandSidebar')
                                        : t('dashboardNav.collapseSidebar')}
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
                                        key={item.href}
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
