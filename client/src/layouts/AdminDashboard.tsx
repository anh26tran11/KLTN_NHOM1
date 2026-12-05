import '@/index.css';
import { TooltipProvider } from '@/components/ui/tooltip';
import { SettingsProvider } from '@/contexts/settings-context';
import { Outlet, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';

import { Sidebar } from '@/components/adminDashboard/sidebar';
import { TopNav } from '@/components/adminDashboard/top-nav';
import { SupportChatProvider } from '@/contexts/SupportChatContext';

export default function AdminDashboard() {
    const [isMobileOpen, setIsMobileOpen] = useState(false);
    const location = useLocation();
    const isChatWorkspace = location.pathname.startsWith(
        '/dashboard/support-chat'
    );
    // Update colors based on theme
    const [colors, setColors] = useState<string[]>([]);

    const updateColors = () => {
        const s = getComputedStyle(document.documentElement);
        setColors([
            s.getPropertyValue('--ether-1').trim(),
            s.getPropertyValue('--ether-2').trim(),
            s.getPropertyValue('--ether-3').trim(),
        ]);
    };

    useEffect(() => {
        updateColors();
        const observer = new MutationObserver(updateColors);
        observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['class'],
        });
        return () => observer.disconnect();
    }, []);

    return (
        <SettingsProvider>
            <TooltipProvider delayDuration={0}>
                <div className="min-h-screen flex w-full overflow-x-clip bg-background">
                    <Sidebar isMobileOpen={isMobileOpen} setIsMobileOpen={setIsMobileOpen} />
                    <div
                        className={
                            isChatWorkspace
                                ? 'flex-1 min-w-0 h-dvh overflow-hidden w-full flex flex-col'
                                : 'flex-1 min-w-0 overflow-x-clip w-full flex flex-col'
                        }
                    >
                        <TopNav onToggleMobileMenu={() => setIsMobileOpen((prev) => !prev)} />
                        <div
                            className={
                                isChatWorkspace
                                    ? 'w-full p-1.5 sm:p-2.5 flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden'
                                    : 'w-full p-2.5 sm:p-3.5 lg:p-4 flex-1 min-w-0 flex flex-col'
                            }
                        >
                            <main
                                className={
                                    isChatWorkspace
                                        ? 'w-full flex-1 min-h-0 min-w-0 relative flex flex-col overflow-hidden'
                                        : 'w-full flex-1 min-w-0 relative flex flex-col'
                                }
                            >
                                <Outlet />
                            </main>
                        </div>
                    </div>
                </div>
            </TooltipProvider>
        </SettingsProvider>
    );
}
