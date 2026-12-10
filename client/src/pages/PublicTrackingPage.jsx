import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
    CalendarDays,
    CheckCircle2,
    ChefHat,
    Clock,
    CreditCard,
    Flame,
    Home,
    Loader2,
    MapPin,
    Radio,
    RefreshCw,
    ShieldCheck,
    Users,
    UtensilsCrossed,
    XCircle,
    AlertTriangle,
    Armchair,
} from 'lucide-react';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import { getSocket } from '../utils/socket';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { useLanguage } from '../context/LanguageContext';
import { DisplayPriceInVND } from '../utils/DisplayPriceInVND';

const STATUS_ORDER = ['pending', 'confirmed', 'completed'];

function formatDateDisplay(dateValue, language) {
    if (!dateValue) return '—';
    try {
        return new Date(dateValue).toLocaleDateString(language === 'en' ? 'en-US' : 'vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh',
            weekday: 'short',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
        });
    } catch {
        return '—';
    }
}

function formatDateTimeDisplay(dateValue, language) {
    if (!dateValue) return '—';
    try {
        return new Date(dateValue).toLocaleString(language === 'en' ? 'en-US' : 'vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh',
            hour: '2-digit',
            minute: '2-digit',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
        });
    } catch {
        return '—';
    }
}

function getBookingStatusStyle(status) {
    switch (status) {
        case 'confirmed':
            return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
        case 'completed':
            return 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30';
        case 'cancelled':
            return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';
        case 'pending':
        default:
            return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
    }
}

function getDishStatusBadge(status, t) {
    switch (status) {
        case 'cooking':
            return {
                label: t('common.dishStatus.cooking'),
                className: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30',
                icon: <Flame className="w-3.5 h-3.5 animate-pulse" />,
            };
        case 'done':
            return {
                label: t('common.dishStatus.done'),
                className: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
                icon: <ChefHat className="w-3.5 h-3.5" />,
            };
        case 'served':
            return {
                label: t('common.dishStatus.served'),
                className: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
                icon: <CheckCircle2 className="w-3.5 h-3.5" />,
            };
        case 'pending':
        default:
            return {
                label: t('common.dishStatus.pending'),
                className: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
                icon: <Clock className="w-3.5 h-3.5" />,
            };
    }
}

function getDepositStatusMeta(data, t) {
    const hasDepositAmount = Number(data?.depositAmount || 0) > 0;

    if (data?.status === 'cancelled') {
        if (data.depositPaid) {
            if (data.depositRefunded || data.refundStatus === 'refunded') {
                return {
                    label: t('tracking.depositRefunded'),
                    textClass: 'text-sky-600 dark:text-sky-400',
                    iconClass: 'text-sky-500',
                };
            }
            if (data.refundStatus === 'pending_manual') {
                return {
                    label: t('tracking.depositRefundPending'),
                    textClass: 'text-amber-600 dark:text-amber-400',
                    iconClass: 'text-amber-500',
                };
            }
            return {
                label: t('tracking.depositCancelledNonRefundable'),
                textClass: 'text-rose-600 dark:text-rose-400',
                iconClass: 'text-rose-500',
            };
        }

        if (hasDepositAmount) {
            return {
                label: t('tracking.depositCancelledUnpaid'),
                textClass: 'text-rose-600 dark:text-rose-400',
                iconClass: 'text-rose-500',
            };
        }

        return {
            label: t('tracking.depositFree'),
            textClass: 'text-muted-foreground',
            iconClass: 'text-muted-foreground',
        };
    }

    if (data?.depositPaid) {
        return {
            label: t('tracking.depositPaid'),
            textClass: 'text-emerald-600 dark:text-emerald-400',
            iconClass: 'text-emerald-500',
        };
    }

    if (hasDepositAmount) {
        return {
            label: t('tracking.depositUnpaid'),
            textClass: 'text-amber-600 dark:text-amber-400',
            iconClass: 'text-amber-500',
        };
    }

    return {
        label: t('tracking.depositFree'),
        textClass: 'text-foreground',
        iconClass: 'text-muted-foreground',
    };
}

export default function PublicTrackingPage() {
    const { code } = useParams();
    const { t, language } = useLanguage();
    const [loading, setLoading] = useState(true);
    const [notFound, setNotFound] = useState(false);
    const [revoked, setRevoked] = useState(false);
    const [data, setData] = useState(null);
    const [liveConnected, setLiveConnected] = useState(false);
    const [refreshing, setRefreshing] = useState(false);

    const fetchTracking = useCallback(
        async (silent = false) => {
            if (!code) {
                setNotFound(true);
                setLoading(false);
                return;
            }
            try {
                if (!silent) setLoading(true);
                else setRefreshing(true);
                const res = await Axios({
                    url: SummaryApi.public_booking_track.url.replace(
                        ':code',
                        encodeURIComponent(code)
                    ),
                    method: SummaryApi.public_booking_track.method,
                });
                if (res.data?.success && res.data?.data) {
                    setData(res.data.data);
                    setNotFound(false);
                    setRevoked(false);
                } else {
                    setData(null);
                    setNotFound(true);
                }
            } catch {
                setData(null);
                setNotFound(true);
            } finally {
                setLoading(false);
                setRefreshing(false);
            }
        },
        [code]
    );

    useEffect(() => {
        fetchTracking(false);
    }, [fetchTracking]);

    // Real-time Socket.IO room subscription (`track:<shareCode>`)
    useEffect(() => {
        if (!code || notFound) return;

        const socket = getSocket();
        if (!socket.connected) socket.connect();

        const joinRoom = () => {
            socket.emit('track:join', { shareCode: code });
        };

        const handleJoined = (payload) => {
            if (payload?.shareCode === code) {
                setLiveConnected(true);
            }
        };

        const handleUpdated = (payload) => {
            if (payload && payload.shareCode === code) {
                setData(payload);
                setNotFound(false);
                setRevoked(false);
            }
        };

        const handleRevoked = (payload) => {
            if (!payload?.shareCode || payload.shareCode === code) {
                setData(null);
                setRevoked(true);
                setNotFound(true);
                setLiveConnected(false);
            }
        };

        const handleDisconnect = () => {
            setLiveConnected(false);
        };

        if (socket.connected) joinRoom();
        socket.on('connect', joinRoom);
        socket.on('track:joined', handleJoined);
        socket.on('tracking:updated', handleUpdated);
        socket.on('tracking:revoked', handleRevoked);
        socket.on('disconnect', handleDisconnect);

        return () => {
            socket.off('connect', joinRoom);
            socket.off('track:joined', handleJoined);
            socket.off('tracking:updated', handleUpdated);
            socket.off('tracking:revoked', handleRevoked);
            socket.off('disconnect', handleDisconnect);
        };
    }, [code, notFound]);

    if (loading) {
        return (
            <section className="container mx-auto max-w-3xl px-4 py-16 flex flex-col items-center justify-center gap-3 min-h-[65vh]">
                <Loader2 className="w-9 h-9 text-primary animate-spin" />
                <p className="text-sm font-medium text-muted-foreground">
                    {t('common.loading')}
                </p>
            </section>
        );
    }

    if (notFound || !data) {
        return (
            <section className="container mx-auto max-w-xl px-4 py-14 min-h-[68vh] flex items-center justify-center">
                <Card
                    data-testid="tracking-not-found"
                    className="w-full rounded-3xl border border-border/80 bg-card shadow-lg overflow-hidden p-0 gap-0"
                >
                    <div className="h-1.5 w-full bg-gradient-to-r from-rose-500 via-amber-500 to-orange-500" />
                    <CardContent className="p-6 sm:p-8 text-center space-y-4">
                        <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-center text-rose-500">
                            <AlertTriangle className="w-8 h-8" />
                        </div>
                        <h1 className="text-xl sm:text-2xl font-bold text-foreground">
                            {t('tracking.notFoundTitle')}
                        </h1>
                        <p className="text-sm text-muted-foreground leading-relaxed max-w-md mx-auto">
                            {revoked
                                ? t('tracking.revokedNotice')
                                : t('tracking.notFoundDesc')}
                        </p>
                        <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
                            <Link to="/">
                                <Button
                                    variant="outline"
                                    className="w-full sm:w-auto h-10 px-5 rounded-xl font-semibold cursor-pointer"
                                >
                                    <Home className="w-4 h-4" />
                                    <span>{t('tracking.goHome')}</span>
                                </Button>
                            </Link>
                            <Link to="/booking">
                                <Button className="w-full sm:w-auto h-10 px-5 rounded-xl bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 text-white font-bold cursor-pointer">
                                    <CalendarDays className="w-4 h-4" />
                                    <span>{t('tracking.bookNow')}</span>
                                </Button>
                            </Link>
                        </div>
                    </CardContent>
                </Card>
            </section>
        );
    }

    const activeOrder = data.activeTableOrder;
    const isCancelled = data.status === 'cancelled';
    const depositMeta = getDepositStatusMeta(data, t);
    const activeStepIdx = STATUS_ORDER.indexOf(data.status);
    const totalDishes = activeOrder?.items?.length || 0;
    const servedDishes =
        activeOrder?.items?.filter((i) => i.status === 'served').length || 0;
    const progressPct = totalDishes > 0 ? Math.round((servedDishes / totalDishes) * 100) : 0;

    return (
        <section
            data-testid="public-tracking-page"
            className="container mx-auto max-w-4xl px-3 sm:px-4 py-6 sm:py-10 space-y-5"
        >
            {/* Hero Status Card */}
            <Card className="rounded-3xl border border-border/80 bg-card shadow-md overflow-hidden p-0 gap-0">
                <div className="h-1.5 w-full bg-gradient-to-r from-orange-500 via-amber-500 to-emerald-500" />
                <CardHeader className="px-5 sm:px-7 pt-6 pb-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 border border-primary/25 text-xs font-bold text-primary">
                            <UtensilsCrossed className="w-3.5 h-3.5" />
                            <span>{t('tracking.badge')}</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                                    liveConnected
                                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                        : 'bg-muted text-muted-foreground border-border'
                                }`}
                            >
                                <Radio
                                    className={`w-3 h-3 ${
                                        liveConnected ? 'text-emerald-500 animate-pulse' : ''
                                    }`}
                                />
                                <span>
                                    {liveConnected
                                        ? t('tracking.liveBadge')
                                        : t('tracking.reconnecting')}
                                </span>
                            </span>
                            <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                onClick={() => fetchTracking(true)}
                                disabled={refreshing}
                                className="h-8 w-8 rounded-full cursor-pointer"
                                title={t('common.retry')}
                            >
                                <RefreshCw
                                    className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                                />
                            </Button>
                        </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-3">
                        <div>
                            <CardTitle className="text-2xl sm:text-3xl font-extrabold text-foreground">
                                {t('tracking.title')}
                            </CardTitle>
                            <CardDescription className="text-xs sm:text-sm mt-1">
                                {t('tracking.subtitle')}
                            </CardDescription>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-sm font-black px-3 py-1.5 rounded-xl bg-muted border border-border text-foreground">
                                {data.bookingRef || `#${data.bookingCode || ''}`}
                            </span>
                            <span
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border ${getBookingStatusStyle(
                                    data.status
                                )}`}
                            >
                                {isCancelled ? (
                                    <XCircle className="w-3.5 h-3.5" />
                                ) : (
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                )}
                                <span>{t(`common.bookingStatus.${data.status}`)}</span>
                            </span>
                        </div>
                    </div>
                </CardHeader>

                <CardContent className="px-5 sm:px-7 pb-6 space-y-5">
                    {/* Status Timeline */}
                    <div className="rounded-2xl border border-border/70 bg-background/60 p-4">
                        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">
                            {t('tracking.timelineTitle')}
                        </p>
                        {isCancelled ? (
                            <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-400 text-sm font-semibold">
                                <XCircle className="w-5 h-5 shrink-0" />
                                <span>{t('common.bookingStatus.cancelled')}</span>
                            </div>
                        ) : (
                            <div className="grid grid-cols-3 gap-2 sm:gap-4">
                                {STATUS_ORDER.map((step, idx) => {
                                    const completed = activeStepIdx >= idx;
                                    const current = activeStepIdx === idx;
                                    return (
                                        <div
                                            key={step}
                                            className={`rounded-xl p-2.5 sm:p-3 border flex items-center gap-2 transition-all ${
                                                completed
                                                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                                    : 'border-border/60 bg-card/40 text-muted-foreground'
                                            } ${current ? 'ring-2 ring-emerald-500/30' : ''}`}
                                        >
                                            <span
                                                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                                                    completed
                                                        ? 'bg-emerald-500 text-white'
                                                        : 'bg-muted text-muted-foreground'
                                                }`}
                                            >
                                                {completed ? (
                                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                                ) : (
                                                    idx + 1
                                                )}
                                            </span>
                                            <span className="text-xs sm:text-sm font-semibold leading-tight">
                                                {t(`common.bookingStatus.${step}`)}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* Reservation Details Grid (Strict PII-Free Whitelist) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        <div className="rounded-2xl border border-border/70 bg-background/60 p-3.5 flex items-start gap-3">
                            <CalendarDays className="w-5 h-5 text-orange-500 shrink-0 mt-0.5" />
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                    {t('tracking.date')}
                                </p>
                                <p className="text-sm font-bold text-foreground mt-0.5">
                                    {formatDateDisplay(data.bookingDate, language)}
                                </p>
                            </div>
                        </div>

                        <div className="rounded-2xl border border-border/70 bg-background/60 p-3.5 flex items-start gap-3">
                            <Clock className="w-5 h-5 text-orange-500 shrink-0 mt-0.5" />
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                    {t('tracking.time')}
                                </p>
                                <p className="text-sm font-bold text-foreground mt-0.5">
                                    {data.bookingTime || '—'}
                                </p>
                            </div>
                        </div>

                        <div className="rounded-2xl border border-border/70 bg-background/60 p-3.5 flex items-start gap-3">
                            <Users className="w-5 h-5 text-orange-500 shrink-0 mt-0.5" />
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                    {t('tracking.guests')}
                                </p>
                                <p className="text-sm font-bold text-foreground mt-0.5">
                                    {data.numberOfGuests} {t('common.guests')}
                                </p>
                            </div>
                        </div>

                        <div className="rounded-2xl border border-border/70 bg-background/60 p-3.5 flex items-start gap-3">
                            <Armchair className="w-5 h-5 text-indigo-500 shrink-0 mt-0.5" />
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                    {t('tracking.table')}
                                </p>
                                <p className="text-sm font-bold text-foreground mt-0.5">
                                    {data.table?.tableNumber
                                        ? `${data.table.tableNumber}${
                                              data.table.capacity
                                                  ? ` (${t('tracking.seatsUnit', {
                                                        count: data.table.capacity,
                                                    })})`
                                                  : ''
                                          }`
                                        : t('tracking.unassigned')}
                                </p>
                            </div>
                        </div>

                        <div className="rounded-2xl border border-border/70 bg-background/60 p-3.5 flex items-start gap-3">
                            <MapPin className="w-5 h-5 text-indigo-500 shrink-0 mt-0.5" />
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                    {t('tracking.area')}
                                </p>
                                <p className="text-sm font-bold text-foreground mt-0.5">
                                    {data.table?.location || t('booking.commonArea')}
                                </p>
                            </div>
                        </div>

                        <div className="rounded-2xl border border-border/70 bg-background/60 p-3.5 flex items-start gap-3">
                            <CreditCard
                                className={`w-5 h-5 shrink-0 mt-0.5 ${depositMeta.iconClass}`}
                            />
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                    {t('tracking.depositLabel')}
                                </p>
                                <p
                                    className={`text-sm font-bold mt-0.5 ${depositMeta.textClass}`}
                                >
                                    {depositMeta.label}
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Live KDS Dish Progress */}
                    <div className="rounded-2xl border border-border/80 bg-card/80 p-4 sm:p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                                <div className="w-9 h-9 rounded-xl bg-orange-500/15 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
                                    <ChefHat className="w-5 h-5" />
                                </div>
                                <div>
                                    <h2 className="text-base font-bold text-foreground">
                                        {t('tracking.kdsTitle')}
                                    </h2>
                                    <p className="text-xs text-muted-foreground">
                                        {t('tracking.kdsSubtitle')}
                                    </p>
                                </div>
                            </div>
                            {activeOrder && (
                                <span className="text-xs font-bold px-3 py-1 rounded-full bg-primary/10 text-primary border border-primary/25">
                                    {t('tracking.kdsItemsProgress', {
                                        served: servedDishes,
                                        total: totalDishes,
                                    })}
                                </span>
                            )}
                        </div>

                        {activeOrder && activeOrder.items?.length > 0 ? (
                            <div className="space-y-3">
                                <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
                                    <div
                                        className="h-full bg-gradient-to-r from-orange-500 to-emerald-500 transition-all duration-500"
                                        style={{ width: `${progressPct}%` }}
                                    />
                                </div>

                                <div className="divide-y divide-border/60 rounded-xl border border-border/70 bg-background/60 overflow-hidden">
                                    {activeOrder.items.map((item, idx) => {
                                        const badge = getDishStatusBadge(item.status, t);
                                        return (
                                            <div
                                                key={`${item.name}-${idx}`}
                                                className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                                            >
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <span className="inline-flex items-center justify-center min-w-7 h-6 px-1.5 rounded-lg bg-primary/10 text-primary font-bold text-xs shrink-0">
                                                        x{item.quantity}
                                                    </span>
                                                    <span className="font-semibold text-foreground truncate">
                                                        {item.name}
                                                    </span>
                                                </div>
                                                <span
                                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border shrink-0 ${badge.className}`}
                                                >
                                                    {badge.icon}
                                                    <span>{badge.label}</span>
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>

                                {activeOrder.totalAmount > 0 && (
                                    <div className="flex items-center justify-between text-sm pt-1 px-1">
                                        <span className="text-muted-foreground font-medium">
                                            {t('tracking.kdsEstTotal')}
                                            {activeOrder.orderCode ? ` (${activeOrder.orderCode})` : ''}
                                        </span>
                                        <span className="font-extrabold text-primary text-base">
                                            {DisplayPriceInVND(activeOrder.totalAmount)}
                                        </span>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <p className="text-xs sm:text-sm text-muted-foreground italic py-2">
                                {t('tracking.kdsEmpty')}
                            </p>
                        )}
                    </div>

                    {/* Privacy Notice & Footer Metadata */}
                    <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 flex items-start gap-3">
                        <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <div className="space-y-0.5">
                            <p className="text-xs sm:text-sm font-bold text-emerald-800 dark:text-emerald-300">
                                {t('tracking.privacyTitle')}
                            </p>
                            <p className="text-xs text-muted-foreground leading-relaxed">
                                {t('tracking.privacyDesc')}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground pt-1">
                        <span>
                            {t('tracking.lastUpdated')}:{' '}
                            <strong className="text-foreground">
                                {formatDateTimeDisplay(data.updatedAt, language)}
                            </strong>
                        </span>
                        <Link
                            to="/"
                            className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                        >
                            <Home className="w-3.5 h-3.5" />
                            <span>{t('tracking.goHome')}</span>
                        </Link>
                    </div>
                </CardContent>
            </Card>
        </section>
    );
}
