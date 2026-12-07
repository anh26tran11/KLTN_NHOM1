import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import {
    Bell,
    ExternalLink,
    Volume2,
    VolumeX,
    ChefHat,
    Utensils,
    CreditCard,
    Megaphone,
    CheckCheck,
    X
} from 'lucide-react';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import { getSocket } from '../utils/socket';
import toast from 'react-hot-toast';
import { formatTime } from '../utils/formatTime';
import { useLanguage } from '../context/LanguageContext';
import { localizeNotificationText } from '../i18n/serverMessages';

// Simple synthesized beep / chime using Web Audio API
function playNotificationSound() {
    try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5
        osc.frequency.exponentialRampToValueAtTime(880, audioCtx.currentTime + 0.15); // A5

        gainNode.gain.setValueAtTime(0.2, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.5);

        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);

        osc.start();
        osc.stop(audioCtx.currentTime + 0.5);
    } catch {
        // AudioContext might be blocked until user gesture, ignore
    }
}

export default function NotificationBell({ enableRealtime = true }) {
    const { t, language } = useLanguage();
    const navigate = useNavigate();
    const user = useSelector((state) => state.user);
    const [notifications, setNotifications] = useState([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const [isOpen, setIsOpen] = useState(false);
    const [soundEnabled, setSoundEnabled] = useState(true);
    const [activeTab, setActiveTab] = useState('ALL'); // 'ALL' or 'UNREAD'
    const dropdownRef = useRef(null);

    const fetchNotifications = useCallback(async () => {
        if (!user?._id) return;
        try {
            const res = await Axios({
                ...SummaryApi.get_my_notifications
            });
            if (res.data.success) {
                setNotifications(res.data.data.items || []);
                setUnreadCount(res.data.data.unreadCount || 0);
            }
        } catch (error) {
            console.error('Failed to load notifications:', error);
        }
    }, [user?._id]);

    useEffect(() => {
        fetchNotifications();
    }, [fetchNotifications]);

    // Socket real-time listeners
    useEffect(() => {
        if (!user?._id) return;

        const socket = getSocket();
        if (!socket.connected) {
            socket.connect();
        }

        if (!enableRealtime) {
            const handleSilentRefresh = () => {
                fetchNotifications();
            };
            socket.on('notification:new', handleSilentRefresh);
            return () => {
                socket.off('notification:new', handleSilentRefresh);
            };
        }

        const registerUser = () => {
            socket.emit('user:register', {
                userId: user._id,
                role: user.role,
                token: localStorage.getItem('accesstoken') || ''
            });
        };
        registerUser();

        const handleNewNotification = (notification) => {
            const isDirectRecipient =
                notification.recipient &&
                String(notification.recipient?._id || notification.recipient) === String(user._id);

            // Strict role guard on incoming socket notification
            if (!isDirectRecipient) {
                if (user.role === 'USER' && ['DISH_DONE', 'NEW_ORDER', 'PAYMENT_REQUEST'].includes(notification.type)) {
                    return;
                }
                if (user.role === 'CHEF' && ['DISH_DONE', 'PAYMENT', 'PAYMENT_REQUEST'].includes(notification.type)) {
                    return;
                }
            }

            if (soundEnabled) playNotificationSound();

            const isPayment =
                ['PAYMENT', 'PAYMENT_REQUEST'].includes(notification.type) ||
                notification.title?.includes('SePay') ||
                notification.title?.includes('thanh toán');
            const iconBadge = isPayment ? '💳' : (notification.type === 'DISH_DONE' ? '🍽️' : (notification.type === 'NEW_ORDER' ? '🍳' : '🔔'));

            toast.custom(
                (toastItem) => (
                    <div
                        onClick={() => {
                            toast.dismiss(toastItem.id);
                            handleNotificationItemClick(notification);
                        }}
                        className={`${
                            toastItem.visible ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 -translate-y-2 scale-95'
                        } transform transition-all duration-300 ease-out pointer-events-auto flex items-start gap-3 w-full max-w-sm sm:max-w-md p-4 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-2xl ring-1 ring-black/5 dark:ring-white/10 cursor-pointer hover:bg-stone-50 dark:hover:bg-stone-850`}
                    >
                        <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-lg border ${
                                isPayment
                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                                    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25'
                            }`}
                        >
                            {iconBadge}
                        </div>
                        <div className="flex-1 min-w-0 pt-0.5">
                            <h4
                                className={`text-sm font-bold leading-snug ${
                                    isPayment
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-amber-700 dark:text-amber-400'
                                }`}
                            >
                                {localizeNotificationText(notification.title, language)}
                            </h4>
                            <p className="mt-1 text-xs text-stone-700 dark:text-stone-300 leading-relaxed font-medium">
                                {localizeNotificationText(notification.message, language)}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => toast.dismiss(toastItem.id)}
                            className="text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 p-1 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors shrink-0 -mr-1 -mt-1 cursor-pointer"
                            title={t('notifications.bell.closeToast')}
                        >
                            <X size={16} />
                        </button>
                    </div>
                ),
                { duration: 6000 }
            );
            fetchNotifications();
        };

        const handleDishReady = (data) => {
            if (['WAITER', 'CASHIER', 'MANAGER'].includes(user.role)) {
                if (soundEnabled) playNotificationSound();
                toast(
                    (toastItem) => (
                        <div
                            onClick={() => {
                                toast.dismiss(toastItem.id);
                                if (data?.tableNumber) {
                                    navigate(
                                        `/dashboard/table-orders?table=${encodeURIComponent(
                                            data.tableNumber.toUpperCase().trim()
                                        )}`
                                    );
                                } else {
                                    navigate('/dashboard/table-orders');
                                }
                            }}
                            className="flex items-center gap-2 cursor-pointer font-medium text-xs"
                        >
                            <span>
                                {t('notifications.bell.dishReadyToast', {
                                    table: data.tableNumber,
                                    dish: data.dishName,
                                })}{' '}
                                <strong className="text-orange-600 underline">
                                    {t('notifications.bell.tapToServe')}
                                </strong>.
                            </span>
                        </div>
                    ),
                    {
                        duration: 8000,
                        icon: '🚀',
                    }
                );
                fetchNotifications();
            }
        };

        const handleKitchenNewOrder = (data) => {
            if (['CHEF', 'MANAGER'].includes(user.role)) {
                if (soundEnabled) playNotificationSound();
                toast(
                    t('notifications.bell.kitchenNewOrderToast', {
                        table: data.tableNumber,
                    }),
                    {
                        icon: '👨‍🍳',
                        duration: 6000,
                    }
                );
                fetchNotifications();
            }
        };

        socket.on('connect', registerUser);
        socket.on('notification:new', handleNewNotification);
        socket.on('dish:ready', handleDishReady);
        socket.on('kitchen:new_order', handleKitchenNewOrder);

        return () => {
            socket.off('connect', registerUser);
            socket.off('notification:new', handleNewNotification);
            socket.off('dish:ready', handleDishReady);
            socket.off('kitchen:new_order', handleKitchenNewOrder);
        };
    }, [user?._id, user?.role, soundEnabled, enableRealtime, fetchNotifications, t]);

    // Handle outside clicks
    useEffect(() => {
        const handleClickOutside = (e) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const markAllRead = async () => {
        try {
            await Axios({ ...SummaryApi.mark_all_notifications_read });
            setUnreadCount(0);
            setNotifications((prev) =>
                prev.map((n) => (n.isRead ? n : { ...n, isRead: true }))
            );
            toast.success(t('notifications.toastMarkAllRead'));
        } catch (error) {
            console.error('Error marking all read:', error);
        }
    };

    const markOneRead = async (id) => {
        try {
            await Axios({
                url: SummaryApi.mark_notification_read.url.replace(':id', id),
                method: SummaryApi.mark_notification_read.method
            });
            let decremented = false;
            setNotifications((prev) =>
                prev.map((n) => {
                    if (n._id === id && !n.isRead) {
                        decremented = true;
                        return { ...n, isRead: true };
                    }
                    return n;
                })
            );
            if (decremented) {
                setUnreadCount((c) => Math.max(0, c - 1));
            }
        } catch (error) {
            console.error('Error marking read:', error);
        }
    };

    // Điều hướng thông minh khi nhân viên bấm vào thông báo
    const handleNotificationItemClick = (item) => {
        if (!item.isRead) {
            markOneRead(item._id);
        }
        setIsOpen(false);

        // 1. Món ăn đã hoàn tất cần phục vụ: Chuyển tới POS và hiển thị đúng bàn
        const isDishDone =
            item.type === 'DISH_DONE' ||
            item.title?.toLowerCase().includes('món ăn đã xong') ||
            item.title?.toLowerCase().includes('hoàn tất') ||
            item.message?.toLowerCase().includes('đã hoàn tất') ||
            item.message?.toLowerCase().includes('phục vụ cho khách');

        if (isDishDone) {
            if (user.role === 'USER') {
                navigate('/dashboard/my-orders');
                return;
            }
            let tableNumber = item.metadata?.tableNumber;
            if (!tableNumber) {
                const match = (item.title + ' ' + item.message).match(/Bàn\s+([A-Za-z0-9_-]+)/i);
                if (match) tableNumber = match[1];
            }
            if (tableNumber) {
                navigate(`/dashboard/table-orders?table=${encodeURIComponent(tableNumber.toUpperCase().trim())}`);
            } else {
                navigate('/dashboard/table-orders');
            }
            return;
        }

        // 2. Thanh toán hóa đơn / yêu cầu thanh toán
        const isPayment =
            ['PAYMENT', 'PAYMENT_REQUEST'].includes(item.type) ||
            item.title?.toLowerCase().includes('sepay') ||
            item.title?.toLowerCase().includes('thanh toán');

        if (isPayment) {
            if (user.role === 'USER') {
                navigate('/dashboard/my-orders');
            } else if (['MANAGER', 'WAITER', 'CASHIER'].includes(user.role)) {
                navigate('/dashboard/bill');
            }
            return;
        }

        // 3. Bếp nhận đơn mới
        if (item.type === 'NEW_ORDER') {
            if (user.role === 'USER') {
                navigate('/dashboard/my-orders');
            } else if (['CHEF', 'MANAGER'].includes(user.role)) {
                navigate('/dashboard/kitchen');
            } else {
                navigate('/dashboard/table-orders');
            }
            return;
        }

        // 4. Đặt bàn mới
        if (item.type === 'BOOKING' || item.title?.toLowerCase().includes('đặt bàn')) {
            if (user.role === 'USER') {
                navigate('/dashboard/profile');
            } else if (['MANAGER', 'WAITER', 'CASHIER'].includes(user.role)) {
                navigate('/dashboard/booking');
            }
            return;
        }
    };

    if (!user?._id) return null;

    // Server already scopes items by role and computes boolean isRead + unreadCount
    const unreadNotifications = notifications.filter((n) => !n.isRead);
    const effectiveUnread = unreadCount;

    const listToShow = activeTab === 'UNREAD' ? unreadNotifications : notifications;

    const getTypeIcon = (type) => {
        switch (type) {
            case 'DISH_DONE':
                return <Utensils size={14} className="text-green-600" />;
            case 'NEW_ORDER':
                return <ChefHat size={14} className="text-amber-600" />;
            case 'PAYMENT':
            case 'PAYMENT_REQUEST':
                return <CreditCard size={14} className="text-blue-600" />;
            default:
                return <Megaphone size={14} className="text-orange-600" />;
        }
    };

    return (
        <div className="relative inline-block" ref={dropdownRef}>
            <button
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                className="relative p-2 rounded-full hover:bg-muted transition-colors text-muted-foreground hover:text-foreground focus:outline-none"
                title={t('notifications.title')}
            >
                <Bell className="h-5 w-5" />
                {effectiveUnread > 0 && (
                    <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white shadow ring-2 ring-background">
                        {effectiveUnread > 9 ? '9+' : effectiveUnread}
                    </span>
                )}
            </button>

            {isOpen && (
                <div className="fixed inset-x-3 top-[4.5rem] sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 w-auto sm:w-96 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-border bg-card shadow-2xl z-50 overflow-hidden text-card-foreground animate-in fade-in zoom-in-95 duration-150">
                    {/* Header */}
                    <div className="flex items-center justify-between border-b border-border px-4 py-3 bg-muted/30">
                        <div className="flex items-center gap-2">
                            <span className="font-bold text-sm">{t('notifications.title')}</span>
                            {effectiveUnread > 0 && (
                                <span className="bg-red-500/15 text-red-600 text-xs px-2 py-0.5 rounded-full font-bold">
                                    {t('notifications.unreadBadge', { count: effectiveUnread })}
                                </span>
                            )}
                        </div>

                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => setSoundEnabled(!soundEnabled)}
                                className="text-muted-foreground hover:text-foreground p-1 rounded-lg hover:bg-muted"
                                title={soundEnabled ? t('notifications.bell.muteSound') : t('notifications.bell.unmuteSound')}
                            >
                                {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} className="text-red-400" />}
                            </button>
                            {effectiveUnread > 0 && (
                                <button
                                    type="button"
                                    onClick={markAllRead}
                                    className="text-xs text-orange-600 hover:underline flex items-center gap-1 font-bold pl-1"
                                    title={t('notifications.bell.markAllReadTitle')}
                                >
                                    <CheckCheck size={14} /> {t('notifications.markAllRead')}
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Filter Tabs */}
                    <div className="flex border-b border-border bg-muted/20 px-3 py-1.5 gap-2 text-xs">
                        <button
                            type="button"
                            onClick={() => setActiveTab('ALL')}
                            className={`px-2.5 py-1 rounded-lg font-bold transition-colors ${
                                activeTab === 'ALL'
                                    ? 'bg-card text-foreground shadow-sm'
                                    : 'text-muted-foreground hover:text-foreground'
                            }`}
                        >
                            {t('notifications.bell.tabAll', { count: notifications.length })}
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('UNREAD')}
                            className={`px-2.5 py-1 rounded-lg font-bold transition-colors ${
                                activeTab === 'UNREAD'
                                    ? 'bg-card text-foreground shadow-sm'
                                    : 'text-muted-foreground hover:text-foreground'
                            }`}
                        >
                            {t('notifications.bell.tabUnread', { count: effectiveUnread })}
                        </button>
                    </div>

                    {/* Notification Items List */}
                    <div className="max-h-80 overflow-y-auto divide-y divide-border/60">
                        {listToShow.length === 0 ? (
                            <div className="py-10 text-center text-xs text-muted-foreground space-y-1">
                                <Bell className="mx-auto h-6 w-6 text-muted-foreground/30 mb-1" />
                                <p className="font-semibold">{t('notifications.bell.empty')}</p>
                            </div>
                        ) : (
                            listToShow.slice(0, 8).map((item) => {
                                const isRead = Boolean(item.isRead);
                                return (
                                    <div
                                        key={item._id}
                                        onClick={() => handleNotificationItemClick(item)}
                                        className={`p-3 text-xs cursor-pointer hover:bg-muted/40 transition-colors flex items-start gap-2.5 ${
                                            !isRead ? 'bg-orange-500/5 font-medium border-l-4 border-l-orange-500' : 'opacity-85'
                                        }`}
                                    >
                                        <div className="w-7 h-7 rounded-lg bg-muted flex items-center justify-center shrink-0 mt-0.5">
                                            {getTypeIcon(item.type)}
                                        </div>

                                        <div className="flex-1 min-w-0 space-y-0.5">
                                            <div className="flex items-center justify-between gap-1">
                                                <span className="font-bold text-[11px] text-foreground truncate">
                                                    {localizeNotificationText(item.title, language)}
                                                </span>
                                                <span className="text-[10px] text-muted-foreground shrink-0">
                                                    {formatTime(item.createdAt, language)}
                                                </span>
                                            </div>
                                            <p className="text-[11px] text-muted-foreground line-clamp-2 leading-relaxed">
                                                {localizeNotificationText(item.message, language)}
                                            </p>
                                        </div>

                                        {!isRead && (
                                            <span className="w-2 h-2 rounded-full bg-orange-600 shrink-0 mt-1.5" />
                                        )}
                                    </div>
                                );
                            })
                        )}
                    </div>

                    {/* Footer */}
                    <div className="border-t border-border p-2.5 bg-muted/20 text-center">
                        <Link
                            to="/dashboard/notifications"
                            onClick={() => setIsOpen(false)}
                            className="text-xs text-orange-600 hover:underline font-bold inline-flex items-center gap-1"
                        >
                            {t('notifications.bell.viewAll')} <ExternalLink size={12} />
                        </Link>
                    </div>
                </div>
            )}
        </div>
    );
}