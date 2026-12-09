'use client';
import { useState } from 'react';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { useSelector } from 'react-redux';
import defaultAvatar from '@/assets/defaultAvatar.png';
import logo from '@/assets/logo.png';
import logoLight from '@/assets/logo2.png';
import { ThemeToggle } from '../theme-toggle';
import LanguageToggle from '../LanguageToggle';
import UserMenu from '../UserMenu';
import { MessageSquare, Menu } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useSupportChat } from '@/contexts/SupportChatContext';
import NotificationBell from '../NotificationBell';
import {
    getDefaultWorkspaceByRole,
    isRestaurantStaff,
} from '@/utils/routePermissions';
import { useLanguage } from '@/context/LanguageContext';

interface TopNavProps {
    onToggleMobileMenu?: () => void;
}

export function TopNav({ onToggleMobileMenu }: TopNavProps) {
    const { t } = useLanguage();
    const user = useSelector((state: any) => state.user);
    const { unreadCount } = useSupportChat();
    const [openDropdown, setOpenDropdown] = useState(false);

    // Safely get initials from fullName
    const getInitials = (name: string | null | undefined) => {
        if (!name || typeof name !== 'string') return 'U';
        const words = name.trim().split(/\s+/);
        return (
            words
                .slice(0, 2) // Take first two words max
                .map((word) => word[0] || '')
                .filter(Boolean)
                .join('')
                .toUpperCase() || 'U'
        );
    };

    return (
        <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur-xs">
            <div className="flex h-16 items-center justify-between px-3 sm:px-4 md:px-6 w-full">
                {/* Mobile Menu Toggle & Brand */}
                <div className="flex items-center gap-2 lg:hidden">
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={onToggleMobileMenu}
                        className="h-9 w-9 p-0 text-foreground"
                        aria-label={t('dashboardNav.openNavMenu')}
                    >
                        <Menu className="h-5 w-5" />
                    </Button>
                    <Link
                        to={
                            isRestaurantStaff(user?.role)
                                ? getDefaultWorkspaceByRole(user?.role)
                                : '/'
                        }
                        className="flex items-center gap-1.5 font-semibold text-sm shrink-0"
                    >
                        <img src={logoLight} alt="RestoHub logo" width={24} height={24} className="dark:hidden object-contain shrink-0" />
                        <img src={logo} alt="RestoHub logo" width={24} height={24} className="hidden dark:block object-contain shrink-0" />
                        <span className="hidden min-[420px]:inline font-bold tracking-tight">RestoHub</span>
                    </Link>
                </div>

                <div className="flex items-center gap-1.5 sm:gap-3 ml-auto shrink-0">
                    {user?.role === 'MANAGER' && (
                        <Link
                            to="/dashboard/support-chat"
                            className="relative p-2 rounded-full hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                            title={t('dashboardNav.items.supportChat')}
                            aria-label={t('dashboardNav.items.supportChat')}
                        >
                            <MessageSquare className="h-5 w-5" />
                            {unreadCount > 0 && (
                                <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[9px] font-bold text-white border-2 border-background">
                                    {unreadCount > 9 ? '9+' : unreadCount}
                                </span>
                            )}
                        </Link>
                    )}
                    <NotificationBell />
                    <LanguageToggle compact />
                    <ThemeToggle />
                    <DropdownMenu open={openDropdown} onOpenChange={setOpenDropdown}>
                        <DropdownMenuTrigger asChild>
                            <Button
                                variant="ghost"
                                className="relative h-8 w-8 rounded-full"
                                aria-label={t('dashboardNav.accountMenuAria')}
                            >
                                <Avatar className="h-8 w-8">
                                    {user?.avatar ? (
                                        <AvatarImage
                                            src={user.avatar || defaultAvatar}
                                            alt={user.name || t('userMenu.defaultUser')}
                                            className="object-cover"
                                        />
                                    ) : null}
                                    <AvatarFallback>
                                        {getInitials(user?.name)}
                                    </AvatarFallback>
                                </Avatar>
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                            align="end"
                            className="w-72 sm:w-80 max-w-[calc(100vw-1.5rem)] p-0 border-0 bg-transparent shadow-none mr-2 sm:mr-4"
                            onPointerDownOutside={(e) => {
                                if (
                                    (e.target as HTMLElement)?.closest?.('[role="dialog"]') ||
                                    (e.target as HTMLElement)?.closest?.('[data-modal="true"]')
                                ) {
                                    e.preventDefault();
                                }
                            }}
                        >
                            <UserMenu close={() => setOpenDropdown(false)} />
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>
        </header>
    );
}
