import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    ChefHat,
    Clock,
    CheckCircle2,
    Flame,
    RefreshCw,
    Volume2,
    VolumeX,
    Timer,
    LayoutGrid,
    UtensilsCrossed,
    FilterX,
    RotateCcw,
    AlertTriangle,
    MessageSquareWarning,
} from 'lucide-react';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import { getSocket } from '../utils/socket';
import toast from 'react-hot-toast';
import { useLanguage } from '@/context/LanguageContext';

// Image component with fallback to avoid broken image icons
function DishImage({ src, alt }) {
    const [imgError, setImgError] = useState(false);

    if (!src || imgError) {
        return (
            <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-xl sm:rounded-2xl bg-muted/60 border border-border flex items-center justify-center text-2xl sm:text-3xl shrink-0 select-none shadow-xs">
                🍲
            </div>
        );
    }

    return (
        <img
            src={src}
            alt={alt}
            onError={() => setImgError(true)}
            className="w-14 h-14 sm:w-20 sm:h-20 rounded-xl sm:rounded-2xl object-cover border border-border shrink-0 shadow-xs"
        />
    );
}

export default function KitchenPage() {
    const { t, language, localize } = useLanguage();
    const tRef = useRef(t);
    tRef.current = t;
    const [kitchenItems, setKitchenItems] = useState([]);
    const [loading, setLoading] = useState(false);
    const [selectedTable, setSelectedTable] = useState('ALL');
    const [statusFilter, setStatusFilter] = useState('ALL');
    const [updatingItemId, setUpdatingItemId] = useState(null);
    const [soundEnabled, setSoundEnabled] = useState(true);

    const playChime = () => {
        try {
            const ctx = new (window.AudioContext || window.webkitAudioContext)();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(440, ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(
                880,
                ctx.currentTime + 0.2
            );
            gain.gain.setValueAtTime(0.15, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.4);
        } catch {
            // AudioContext may be blocked before user gesture
        }
    };

    const fetchKitchenItems = useCallback(async () => {
        try {
            setLoading(true);
            const res = await Axios({
                ...SummaryApi.get_kitchen_items,
            });
            if (res.data.success) {
                setKitchenItems(res.data.data || []);
            }
        } catch (error) {
            console.error('Error fetching kitchen items:', error);
            toast.error(tRef.current('staffKitchen.toasts.loadError'));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchKitchenItems();

        const socket = getSocket();
        if (!socket.connected) socket.connect();

        const handleNewKitchenOrder = (data) => {
            if (soundEnabled) playChime();
            toast(`🍳 ${tRef.current('staffKitchen.toasts.newOrder', { table: data?.tableNumber || '' })}`, {
                icon: '👨‍🍳',
                duration: 5000,
            });
            fetchKitchenItems();
        };

        const handleTableOrderUpdate = () => {
            fetchKitchenItems();
        };

        socket.on('kitchen:new_order', handleNewKitchenOrder);
        socket.on('table_order:updated', handleTableOrderUpdate);

        // Auto refresh every 20 seconds
        const timer = setInterval(fetchKitchenItems, 20000);

        return () => {
            socket.off('kitchen:new_order', handleNewKitchenOrder);
            socket.off('table_order:updated', handleTableOrderUpdate);
            clearInterval(timer);
        };
    }, [fetchKitchenItems, soundEnabled]);

    const handleUpdateStatus = async (
        orderId,
        itemId,
        newStatus,
        dishName,
        tableNumber
    ) => {
        try {
            setUpdatingItemId(itemId);
            const res = await Axios({
                ...SummaryApi.update_kitchen_item_status,
                data: {
                    orderId,
                    itemId,
                    status: newStatus,
                },
            });

            if (res.data.success) {
                if (newStatus === 'done') {
                    if (soundEnabled) playChime();
                    toast.success(
                        t('staffKitchen.toasts.doneSuccess', {
                            dish: dishName,
                            table: tableNumber,
                        }),
                        {
                            icon: '🚀',
                        }
                    );
                } else if (newStatus === 'cooking') {
                    toast.success(t('staffKitchen.toasts.cookingSuccess', { dish: dishName }));
                } else if (newStatus === 'pending') {
                    toast.success(
                        t('staffKitchen.toasts.pendingSuccess', { dish: dishName })
                    );
                }

                // Update local state immediately
                setKitchenItems((prev) =>
                    prev.map((item) =>
                        item.itemId === itemId
                            ? { ...item, status: newStatus }
                            : item
                    )
                );
            }
        } catch (error) {
            console.error('Error updating status:', error);
            toast.error(
                error.response?.data?.message || t('staffKitchen.toasts.updateError')
            );
        } finally {
            setUpdatingItemId(null);
        }
    };

    // Extract unique tables with item count per table
    const tableCounts = kitchenItems.reduce((acc, item) => {
        if (item.tableNumber) {
            acc[item.tableNumber] = (acc[item.tableNumber] || 0) + 1;
        }
        return acc;
    }, {});
    const uniqueTables = Object.keys(tableCounts);

    // Filter items
    const filteredItems = kitchenItems.filter((item) => {
        if (selectedTable !== 'ALL' && item.tableNumber !== selectedTable)
            return false;
        if (statusFilter !== 'ALL' && item.status !== statusFilter)
            return false;
        return true;
    });

    const pendingCount = kitchenItems.filter(
        (i) => i.status === 'pending'
    ).length;
    const cookingCount = kitchenItems.filter(
        (i) => i.status === 'cooking'
    ).length;
    const doneCount = kitchenItems.filter((i) => i.status === 'done').length;

    const hasActiveFilters =
        statusFilter !== 'ALL' || selectedTable !== 'ALL';

    const resetFilters = () => {
        setStatusFilter('ALL');
        setSelectedTable('ALL');
    };

    // Helper to calculate raw wait minutes
    const getWaitMinutes = (addedAt) => {
        if (!addedAt) return 0;
        const diffMs = Date.now() - new Date(addedAt).getTime();
        return Math.max(0, Math.floor(diffMs / 60000));
    };

    // Format human-friendly elapsed time without overflowing long numbers
    const formatWaitTime = (addedAt) => {
        const mins = getWaitMinutes(addedAt);
        if (mins < 1) return t('staffKitchen.waitTime.justNow');
        if (mins < 60) return t('staffKitchen.waitTime.minutesAgo', { mins });
        const hours = Math.floor(mins / 60);
        const remMins = mins % 60;
        if (hours < 24) {
            return remMins > 0
                ? t('staffKitchen.waitTime.hoursMinutesAgo', { hours, mins: remMins })
                : t('staffKitchen.waitTime.hoursAgo', { hours });
        }
        const days = Math.floor(hours / 24);
        return t('staffKitchen.waitTime.daysAgo', { days });
    };

    // Format badge text for late items
    const formatWaitBadge = (addedAt) => {
        const mins = getWaitMinutes(addedAt);
        if (mins < 60) return t('staffKitchen.waitTime.lateMinutes', { mins });
        const hours = Math.floor(mins / 60);
        if (hours < 24) return t('staffKitchen.waitTime.waitOverHours', { hours });
        const days = Math.floor(hours / 24);
        return t('staffKitchen.waitTime.waitOverDays', { days });
    };

    // Format order time (today vs older dates)
    const formatAddedTime = (addedAt) => {
        if (!addedAt) return '';
        const d = new Date(addedAt);
        const now = new Date();
        const isToday =
            d.getDate() === now.getDate() &&
            d.getMonth() === now.getMonth() &&
            d.getFullYear() === now.getFullYear();

        const timeStr = d.toLocaleTimeString(language === 'en' ? 'en-GB' : 'vi-VN', {
            hour: '2-digit',
            minute: '2-digit',
        });
        if (isToday) return timeStr;
        const dateStr = `${String(d.getDate()).padStart(2, '0')}/${String(
            d.getMonth() + 1
        ).padStart(2, '0')}`;
        return `${dateStr} ${timeStr}`;
    };

    const filterTabs = [
        {
            key: 'ALL',
            label: t('staffKitchen.tabs.all'),
            count: kitchenItems.length,
            icon: LayoutGrid,
        },
        {
            key: 'pending',
            label: t('staffKitchen.tabs.pending'),
            count: pendingCount,
            icon: Clock,
        },
        {
            key: 'cooking',
            label: t('staffKitchen.tabs.cooking'),
            count: cookingCount,
            icon: Flame,
        },
        {
            key: 'done',
            label: t('staffKitchen.tabs.done'),
            count: doneCount,
            icon: CheckCircle2,
        },
    ];

    return (
        <section className="w-full space-y-3.5 sm:space-y-4 pb-4 min-w-0">
            {/* Header */}
            <Card className="p-4 sm:p-6 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3.5 sm:gap-4 border-border/80 shadow-xs bg-card rounded-2xl sm:rounded-xl w-full min-w-0">
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                        <ChefHat className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                            {t('staffKitchen.title')}
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-snug">
                            {t('staffKitchen.subtitle')}
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-2 lg:flex lg:items-center gap-2.5 w-full lg:w-auto shrink-0">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => setSoundEnabled(!soundEnabled)}
                        className={`h-10 px-3 sm:px-3.5 has-[>svg]:px-3 sm:has-[>svg]:px-3.5 text-xs sm:text-sm font-semibold flex items-center gap-1.5 sm:gap-2 rounded-xl cursor-pointer w-full lg:w-auto justify-center transition-colors ${
                            soundEnabled
                                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20'
                                : 'border-border/80 bg-muted/60 text-muted-foreground hover:bg-muted'
                        }`}
                        title={
                            soundEnabled
                                ? t('staffKitchen.soundOnTooltip')
                                : t('staffKitchen.soundOffTooltip')
                        }
                    >
                        {soundEnabled ? (
                            <Volume2 className="w-4 h-4 shrink-0" />
                        ) : (
                            <VolumeX className="w-4 h-4 shrink-0" />
                        )}
                        <span>
                            {soundEnabled ? t('staffKitchen.soundOn') : t('staffKitchen.soundOff')}
                        </span>
                    </Button>

                    <Button
                        type="button"
                        variant="outline"
                        onClick={fetchKitchenItems}
                        disabled={loading}
                        className="h-10 px-3 sm:px-3.5 has-[>svg]:px-3 sm:has-[>svg]:px-3.5 text-xs sm:text-sm font-semibold flex items-center gap-1.5 sm:gap-2 rounded-xl cursor-pointer w-full lg:w-auto justify-center"
                    >
                        <RefreshCw
                            className={`w-3.5 h-3.5 shrink-0 ${
                                loading ? 'animate-spin text-primary' : ''
                            }`}
                        />
                        <span>{t('staffKitchen.refresh')}</span>
                    </Button>
                </div>
            </Card>

            {/* Interactive Metric Counters */}
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
                <button
                    type="button"
                    onClick={() =>
                        setStatusFilter(
                            statusFilter === 'pending' ? 'ALL' : 'pending'
                        )
                    }
                    className={`text-left rounded-2xl sm:rounded-xl p-3 sm:p-4 border transition-all cursor-pointer flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5 shadow-xs ${
                        statusFilter === 'pending'
                            ? 'bg-amber-500/15 border-amber-500 ring-1 ring-amber-500/30'
                            : 'bg-card border-border/80 hover:border-amber-500/50 hover:bg-amber-500/5'
                    }`}
                >
                    <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full sm:rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                        <Clock className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 flex-1 w-full">
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-base sm:text-2xl font-extrabold sm:font-bold text-amber-600 dark:text-amber-400 tracking-tight leading-tight">
                                {t('staffKitchen.dishesUnit', { count: pendingCount })}
                            </span>
                            {statusFilter === 'pending' && (
                                <span className="hidden sm:inline-flex text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-500 text-white">
                                    {t('staffKitchen.filteringBadge')}
                                </span>
                            )}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            {t('staffKitchen.status.pending')}
                        </div>
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() =>
                        setStatusFilter(
                            statusFilter === 'cooking' ? 'ALL' : 'cooking'
                        )
                    }
                    className={`text-left rounded-2xl sm:rounded-xl p-3 sm:p-4 border transition-all cursor-pointer flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5 shadow-xs ${
                        statusFilter === 'cooking'
                            ? 'bg-orange-500/15 border-orange-500 ring-1 ring-orange-500/30'
                            : 'bg-card border-border/80 hover:border-orange-500/50 hover:bg-orange-500/5'
                    }`}
                >
                    <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full sm:rounded-xl bg-orange-500/15 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
                        <Flame className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 flex-1 w-full">
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-base sm:text-2xl font-extrabold sm:font-bold text-orange-600 dark:text-orange-400 tracking-tight leading-tight">
                                {t('staffKitchen.dishesUnit', { count: cookingCount })}
                            </span>
                            {statusFilter === 'cooking' && (
                                <span className="hidden sm:inline-flex text-[11px] font-semibold px-2 py-0.5 rounded-full bg-orange-600 text-white">
                                    {t('staffKitchen.filteringBadge')}
                                </span>
                            )}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            {t('staffKitchen.status.cooking')}
                        </div>
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() =>
                        setStatusFilter(
                            statusFilter === 'done' ? 'ALL' : 'done'
                        )
                    }
                    className={`text-left rounded-2xl sm:rounded-xl p-3 sm:p-4 border transition-all cursor-pointer flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5 shadow-xs ${
                        statusFilter === 'done'
                            ? 'bg-emerald-500/15 border-emerald-500 ring-1 ring-emerald-500/30'
                            : 'bg-card border-border/80 hover:border-emerald-500/50 hover:bg-emerald-500/5'
                    }`}
                >
                    <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full sm:rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 flex-1 w-full">
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-base sm:text-2xl font-extrabold sm:font-bold text-emerald-600 dark:text-emerald-400 tracking-tight leading-tight">
                                {t('staffKitchen.dishesUnit', { count: doneCount })}
                            </span>
                            {statusFilter === 'done' && (
                                <span className="hidden sm:inline-flex text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-600 text-white">
                                    {t('staffKitchen.filteringBadge')}
                                </span>
                            )}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            {t('staffKitchen.status.done')}
                        </div>
                    </div>
                </button>
            </div>

            {/* Filter Bar: Status Pills + Table Filter Row */}
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 sm:bg-card sm:p-3.5 sm:rounded-xl sm:border sm:border-border/80 sm:shadow-xs">
                {/* Status Filter Buttons */}
                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap items-center">
                    {filterTabs.map((tab) => {
                        const isActive = statusFilter === tab.key;
                        const TabIcon = tab.icon;
                        return (
                            <button
                                key={tab.key}
                                type="button"
                                onClick={() => setStatusFilter(tab.key)}
                                className={`h-10 px-3 rounded-xl text-xs sm:text-[13px] font-semibold inline-flex items-center justify-between sm:justify-start gap-2 border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                                    isActive
                                        ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                                        : 'bg-card sm:bg-background hover:bg-muted/70 text-foreground/85 hover:text-foreground border-border/80 shadow-xs sm:shadow-none'
                                }`}
                            >
                                <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                                    <TabIcon className="hidden sm:block size-3.5 shrink-0" />
                                    <span className="truncate">{tab.label}</span>
                                </span>
                                <span
                                    className={`text-xs sm:text-[11px] sm:px-1.5 sm:py-0.5 sm:rounded-md font-bold sm:min-w-[20px] text-center tabular-nums shrink-0 ${
                                        isActive
                                            ? 'text-primary-foreground sm:bg-primary-foreground/20'
                                            : 'text-foreground sm:bg-muted'
                                    }`}
                                >
                                    {tab.count}
                                </span>
                            </button>
                        );
                    })}
                </div>

                {/* Table Select + Compact Reset Button on ONE Row */}
                <div className="flex items-center gap-2 w-full xl:w-auto shrink-0">
                    <Select
                        value={selectedTable}
                        onValueChange={(val) => setSelectedTable(val)}
                    >
                        <SelectTrigger className="flex-1 min-w-0 sm:flex-initial sm:w-52 h-10 rounded-xl bg-card sm:bg-background border-border/80 text-xs sm:text-[13px] font-medium px-3 shadow-xs sm:shadow-none">
                            <div className="flex items-center gap-2 truncate">
                                <UtensilsCrossed className="hidden sm:block size-3.5 text-muted-foreground shrink-0" />
                                <SelectValue placeholder={t('staffKitchen.selectTablePlaceholder')} />
                            </div>
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="ALL" className="text-xs sm:text-sm">
                                {t('staffKitchen.allTablesOption', { count: uniqueTables.length })}
                            </SelectItem>
                            {uniqueTables.map((tbl) => (
                                <SelectItem
                                    key={tbl}
                                    value={tbl}
                                    className="text-xs sm:text-sm"
                                >
                                    {t('staffKitchen.tableOption', { table: tbl, count: tableCounts[tbl] })}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>

                    <Button
                        type="button"
                        variant="outline"
                        disabled={!hasActiveFilters}
                        onClick={resetFilters}
                        className="h-10 px-3 has-[>svg]:px-3 text-xs sm:text-[13px] font-medium rounded-xl cursor-pointer shrink-0 bg-card sm:bg-background border-border/80 shadow-xs sm:shadow-none"
                    >
                        <FilterX className="size-3.5" />
                        <span>{t('staffKitchen.resetBtn')}</span>
                    </Button>
                </div>
            </div>

            {/* Dishes Grid */}
            {filteredItems.length === 0 ? (
                <Card className="py-16 px-4 text-center text-muted-foreground border-dashed rounded-xl bg-card/50">
                    <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-500 mb-3 opacity-85" />
                    <p className="text-base sm:text-lg font-bold text-foreground">
                        {hasActiveFilters
                            ? t('staffKitchen.emptyFilteredTitle')
                            : t('staffKitchen.emptyAllTitle')}
                    </p>
                    <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-md mx-auto">
                        {hasActiveFilters
                            ? t('staffKitchen.emptyFilteredDesc')
                            : t('staffKitchen.emptyAllDesc')}
                    </p>
                    {hasActiveFilters && (
                        <Button
                            type="button"
                            variant="outline"
                            onClick={resetFilters}
                            className="mt-4 h-11 px-5 text-sm font-bold rounded-xl cursor-pointer mx-auto"
                        >
                            <FilterX className="size-4" />
                            {t('staffKitchen.viewAllDishes')}
                        </Button>
                    )}
                </Card>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3.5 sm:gap-5">
                    {filteredItems.map((item) => {
                        const isUpdating = updatingItemId === item.itemId;
                        const dishName =
                            localize(item, 'name') ||
                            localize(item?.productId, 'name') ||
                            item.name;
                        const waitMins = getWaitMinutes(item.addedAt);
                        const isLate =
                            waitMins >= 15 &&
                            item.status !== 'done' &&
                            item.status !== 'served';

                        return (
                            <div
                                key={item.itemId}
                                className={`min-w-0 rounded-2xl border-2 shadow-xs hover:shadow-md p-3.5 sm:p-4 flex flex-col justify-between transition-all bg-card ${
                                    isLate
                                        ? 'border-rose-600/80 dark:border-rose-500/80 shadow-rose-500/10'
                                        : item.status === 'pending'
                                          ? 'border-amber-500/60'
                                          : item.status === 'cooking'
                                            ? 'border-primary/70 dark:border-orange-500/70'
                                            : 'border-emerald-600/70 dark:border-emerald-500/70'
                                }`}
                            >
                                <div className="space-y-3 sm:space-y-4">
                                    {/* Card Header: Prominent Table Badge + Late Badge + Status Badge */}
                                    <div className="flex items-center justify-between gap-1.5 sm:gap-2 flex-wrap">
                                        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-wrap">
                                            <span className="font-extrabold sm:font-black text-xs sm:text-sm px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full sm:rounded-xl bg-foreground text-background shrink-0 shadow-xs tracking-wide">
                                                {t('staffKitchen.tableBadge', { table: item.tableNumber })}
                                            </span>
                                            {isLate && (
                                                <span className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full sm:rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/35 text-[11px] sm:text-xs font-extrabold whitespace-nowrap">
                                                    <AlertTriangle className="size-3 sm:size-3.5 shrink-0" />
                                                    {formatWaitBadge(
                                                        item.addedAt
                                                    )}
                                                </span>
                                            )}
                                        </div>

                                        <Badge
                                            variant="outline"
                                            className={`text-[11px] sm:text-xs font-bold shrink-0 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full sm:rounded-xl flex items-center gap-1.5 ${
                                                item.status === 'pending'
                                                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35'
                                                    : item.status === 'cooking'
                                                      ? 'bg-primary/15 text-primary dark:text-orange-300 border-primary/35'
                                                      : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                                            }`}
                                        >
                                            {item.status === 'pending' && (
                                                <>
                                                    <Clock className="hidden sm:block size-3.5" />
                                                    <span>{t('staffKitchen.status.pending')}</span>
                                                </>
                                            )}
                                            {item.status === 'cooking' && (
                                                <>
                                                    <Flame className="hidden sm:block size-3.5" />
                                                    <span>{t('staffKitchen.status.cooking')}</span>
                                                </>
                                            )}
                                            {item.status === 'done' && (
                                                <>
                                                    <CheckCircle2 className="hidden sm:block size-3.5" />
                                                    <span>{t('staffKitchen.status.done')}</span>
                                                </>
                                            )}
                                            {item.status === 'served' && (
                                                <span>{t('staffKitchen.status.served')}</span>
                                            )}
                                        </Badge>
                                    </div>

                                    {/* Dish Information + High-Contrast Quantity */}
                                    <div className="flex items-start gap-3 sm:gap-3.5 pt-0.5">
                                        <DishImage
                                            src={item.image?.[0]}
                                            alt={dishName}
                                        />
                                        <div className="flex-1 min-w-0 space-y-1.5 sm:space-y-2">
                                            <h4
                                                className="font-bold sm:font-extrabold text-[15px] sm:text-lg text-foreground leading-snug line-clamp-2"
                                                title={dishName}
                                            >
                                                {dishName}
                                            </h4>

                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span
                                                    className={`inline-flex items-center gap-1 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full sm:rounded-xl text-xs sm:text-base font-extrabold sm:font-black border ${
                                                        item.quantity > 1
                                                            ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                                                            : 'bg-primary/15 text-primary dark:text-orange-300 border-primary/30'
                                                    }`}
                                                >
                                                    <span className="text-[11px] sm:text-xs font-bold uppercase opacity-90">
                                                        {t('staffKitchen.qtyLabel')}
                                                    </span>
                                                    <span>
                                                        × {item.quantity}
                                                    </span>
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Selected Options & Customer Notes */}
                                    {(item.selectedOptions?.length > 0 ||
                                        item.notes) && (
                                        <div className="space-y-2 pt-0.5">
                                            {item.selectedOptions?.length >
                                                0 && (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {item.selectedOptions.map(
                                                        (opt, idx) => (
                                                            <span
                                                                key={idx}
                                                                className="inline-flex items-center px-2.5 py-1 rounded-lg bg-muted text-foreground text-xs font-semibold border border-border/80"
                                                            >
                                                                {opt.optionName
                                                                    ? `${opt.optionName}: `
                                                                    : ''}
                                                                {opt.choiceName}
                                                            </span>
                                                        )
                                                    )}
                                                </div>
                                            )}

                                            {item.notes && (
                                                <div className="flex items-start gap-2 text-xs sm:text-sm text-amber-800 dark:text-amber-300 font-semibold bg-amber-500/15 px-3 py-2 rounded-xl border border-amber-500/30 break-words">
                                                    <MessageSquareWarning className="size-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                                                    <span>
                                                        {t('staffKitchen.noteLabel', { note: item.notes })}
                                                    </span>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {/* Order Timestamp & Wait Timer */}
                                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground pt-2.5 sm:pt-3 border-t border-border/60">
                                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                                            <Clock className="hidden sm:block size-3.5 shrink-0" />
                                            <span>
                                                {t('staffKitchen.orderedAtLabel')}{' '}
                                                <strong className="text-foreground font-semibold">
                                                    {formatAddedTime(
                                                        item.addedAt
                                                    )}
                                                </strong>
                                            </span>
                                        </div>
                                        <div
                                            className={`flex items-center gap-1 font-bold whitespace-nowrap ${
                                                isLate
                                                    ? 'text-rose-600 dark:text-rose-400'
                                                    : 'text-foreground/80'
                                            }`}
                                        >
                                            <Timer className="hidden sm:block size-3.5 shrink-0" />
                                            <span>
                                                {formatWaitTime(item.addedAt)}
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                {/* Touch-Friendly Action Buttons */}
                                <div className="pt-3 sm:pt-4 sm:border-t sm:border-border/60 mt-1 sm:mt-4">
                                    {item.status === 'pending' && (
                                        <Button
                                            type="button"
                                            className="w-full h-11 sm:h-12 bg-primary hover:bg-primary/90 text-primary-foreground font-bold sm:font-extrabold flex items-center justify-center gap-2 rounded-xl shadow-xs cursor-pointer text-sm sm:text-[15px] tracking-wide"
                                            disabled={isUpdating}
                                            onClick={() =>
                                                handleUpdateStatus(
                                                    item.orderId,
                                                    item.itemId,
                                                    'cooking',
                                                    dishName,
                                                    item.tableNumber
                                                )
                                            }
                                        >
                                            <Flame className="size-4 sm:size-5" />
                                            <span>
                                                {isUpdating
                                                    ? t('staffKitchen.actions.updating')
                                                    : t('staffKitchen.actions.startCooking')}
                                            </span>
                                        </Button>
                                    )}

                                    {item.status === 'cooking' && (
                                        <div className="flex flex-wrap items-center gap-2">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                disabled={isUpdating}
                                                onClick={() =>
                                                    handleUpdateStatus(
                                                        item.orderId,
                                                        item.itemId,
                                                        'pending',
                                                        dishName,
                                                        item.tableNumber
                                                    )
                                                }
                                                title={t('staffKitchen.actions.revertPendingTitle')}
                                                className="h-11 sm:h-12 px-2.5 sm:px-3 has-[>svg]:px-2.5 sm:has-[>svg]:px-3 gap-1.5 rounded-xl font-bold text-xs sm:text-[13px] cursor-pointer shrink-0"
                                            >
                                                <RotateCcw className="size-3.5 sm:size-4" />
                                                <span>{t('staffKitchen.actions.backToPending')}</span>
                                            </Button>

                                            <Button
                                                type="button"
                                                className="flex-1 shrink min-w-[128px] h-11 sm:h-12 px-2.5 sm:px-3 has-[>svg]:px-2.5 sm:has-[>svg]:px-3 bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center gap-1.5 font-bold text-xs sm:text-sm shadow-sm rounded-xl cursor-pointer"
                                                disabled={isUpdating}
                                                onClick={() =>
                                                    handleUpdateStatus(
                                                        item.orderId,
                                                        item.itemId,
                                                        'done',
                                                        dishName,
                                                        item.tableNumber
                                                    )
                                                }
                                            >
                                                <CheckCircle2 className="size-4" />
                                                <span className="truncate">
                                                    {isUpdating
                                                        ? t('staffKitchen.actions.saving')
                                                        : t('staffKitchen.actions.markDone')}
                                                </span>
                                            </Button>
                                        </div>
                                    )}

                                    {item.status === 'done' && (
                                        <div className="flex flex-wrap items-center justify-between gap-2 min-h-11 sm:min-h-12 px-2.5 sm:px-3 py-2 bg-emerald-500/15 rounded-xl border border-emerald-500/30">
                                            <div className="flex items-center gap-1.5 text-xs sm:text-[13px] text-emerald-700 dark:text-emerald-400 font-bold min-w-0">
                                                <CheckCircle2 className="size-4 shrink-0" />
                                                <span className="leading-snug truncate">
                                                    {t('staffKitchen.actions.notifiedWaiter')}
                                                </span>
                                            </div>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                disabled={isUpdating}
                                                onClick={() =>
                                                    handleUpdateStatus(
                                                        item.orderId,
                                                        item.itemId,
                                                        'cooking',
                                                        dishName,
                                                        item.tableNumber
                                                    )
                                                }
                                                title={t('staffKitchen.actions.revertCookingTitle')}
                                                className="h-8 px-2.5 has-[>svg]:px-2 gap-1 rounded-lg text-xs font-bold cursor-pointer shrink-0 bg-card hover:bg-muted"
                                            >
                                                <RotateCcw className="size-3.5" />
                                                <span>{t('staffKitchen.actions.cookAgain')}</span>
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </section>
    );
}
