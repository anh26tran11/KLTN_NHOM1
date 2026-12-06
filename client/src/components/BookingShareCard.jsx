import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    Check,
    Copy,
    ExternalLink,
    Link2,
    Loader2,
    RefreshCw,
    ShieldCheck,
    EyeOff,
    Eye,
} from 'lucide-react';
import toast from 'react-hot-toast';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import AxiosToastError from '../utils/AxiosToastError';
import { Button } from '@/components/ui/button';
import { useLanguage } from '../context/LanguageContext';

export default function BookingShareCard({ booking, onBookingUpdated, compact = false }) {
    const { t } = useLanguage();
    const [shareCode, setShareCode] = useState(booking?.shareCode || '');
    const [shareEnabled, setShareEnabled] = useState(booking?.shareEnabled !== false);
    const [copied, setCopied] = useState(false);
    const [busyToggle, setBusyToggle] = useState(false);
    const [busyRegen, setBusyRegen] = useState(false);
    const [confirmRegen, setConfirmRegen] = useState(false);

    useEffect(() => {
        setShareCode(booking?.shareCode || '');
        setShareEnabled(booking?.shareEnabled !== false);
    }, [booking?._id, booking?.shareCode, booking?.shareEnabled]);

    const bookingId = booking?._id;
    const sharePath = shareCode ? `/track/${shareCode}` : '';
    const fullUrl =
        sharePath && typeof window !== 'undefined'
            ? `${window.location.origin}${sharePath}`
            : sharePath;

    const handleCopy = async () => {
        if (!fullUrl) return;
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(fullUrl);
            } else {
                const ta = document.createElement('textarea');
                ta.value = fullUrl;
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
            }
            setCopied(true);
            toast.success(t('tracking.shareCard.copied'));
            setTimeout(() => setCopied(false), 2000);
        } catch {
            toast.error(t('tracking.shareCard.copyFailed'));
        }
    };

    const handleToggleShare = async () => {
        if (!bookingId || busyToggle) return;
        try {
            setBusyToggle(true);
            const nextEnabled = !shareEnabled;
            const res = await Axios({
                url: SummaryApi.toggle_booking_share.url.replace(':id', bookingId),
                method: SummaryApi.toggle_booking_share.method,
                data: { shareEnabled: nextEnabled },
            });
            if (res.data?.success) {
                const updated = res.data.data || {};
                setShareEnabled(Boolean(updated.shareEnabled));
                if (updated.shareCode) setShareCode(updated.shareCode);
                toast.success(
                    updated.shareEnabled
                        ? t('tracking.shareCard.statusUpdatedOn')
                        : t('tracking.shareCard.statusUpdatedOff')
                );
                onBookingUpdated?.(updated);
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setBusyToggle(false);
        }
    };

    const handleRegenerate = async () => {
        if (!bookingId || busyRegen) return;
        try {
            setBusyRegen(true);
            const res = await Axios({
                url: SummaryApi.regenerate_booking_share.url.replace(':id', bookingId),
                method: SummaryApi.regenerate_booking_share.method,
            });
            if (res.data?.success) {
                const updated = res.data.data || {};
                if (updated.shareCode) setShareCode(updated.shareCode);
                setShareEnabled(updated.shareEnabled !== false);
                setConfirmRegen(false);
                toast.success(t('tracking.shareCard.regeneratedToast'));
                onBookingUpdated?.(updated);
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setBusyRegen(false);
        }
    };

    if (!bookingId && !shareCode) return null;

    return (
        <div
            className={`rounded-2xl border border-indigo-500/25 bg-indigo-500/5 dark:bg-indigo-950/20 ${
                compact ? 'p-3 space-y-2.5' : 'p-4 space-y-3'
            }`}
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                        <Link2 className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-foreground leading-tight">
                            {t('tracking.shareCard.title')}
                        </p>
                        {!compact && (
                            <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">
                                {t('tracking.shareCard.desc')}
                            </p>
                        )}
                    </div>
                </div>
                <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold border shrink-0 ${
                        shareEnabled
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                            : 'bg-zinc-500/10 text-muted-foreground border-border'
                    }`}
                >
                    <ShieldCheck className="w-3 h-3" />
                    {shareEnabled
                        ? t('tracking.shareCard.enabled')
                        : t('tracking.shareCard.disabled')}
                </span>
            </div>

            {shareCode && (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <div className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-background/80 border border-border/70 font-mono text-[11px] sm:text-xs text-foreground truncate select-all">
                        {fullUrl}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={handleCopy}
                            disabled={!shareEnabled}
                            className="h-8 px-2.5 rounded-xl text-xs font-semibold cursor-pointer"
                        >
                            {copied ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                                <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>
                                {copied
                                    ? t('common.copied')
                                    : t('tracking.shareCard.copyLink')}
                            </span>
                        </Button>
                        {shareEnabled && (
                            <Link
                                to={sharePath}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors"
                            >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>{t('tracking.shareCard.openPreview')}</span>
                            </Link>
                        )}
                    </div>
                </div>
            )}

            {bookingId && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/50">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <button
                            type="button"
                            disabled={busyToggle}
                            onClick={handleToggleShare}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg border border-border/70 bg-background/70 hover:bg-muted text-foreground transition-colors cursor-pointer disabled:opacity-50"
                        >
                            {busyToggle ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                            ) : shareEnabled ? (
                                <EyeOff className="w-3 h-3 text-amber-500" />
                            ) : (
                                <Eye className="w-3 h-3 text-emerald-500" />
                            )}
                            <span>
                                {shareEnabled
                                    ? t('tracking.shareCard.disableBtn')
                                    : t('tracking.shareCard.enableBtn')}
                            </span>
                        </button>

                        {!confirmRegen ? (
                            <button
                                type="button"
                                disabled={busyRegen}
                                onClick={() => setConfirmRegen(true)}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg border border-border/70 bg-background/70 hover:bg-muted text-foreground transition-colors cursor-pointer disabled:opacity-50"
                            >
                                <RefreshCw className="w-3 h-3 text-indigo-500" />
                                <span>{t('tracking.shareCard.regenerateBtn')}</span>
                            </button>
                        ) : (
                            <div className="flex flex-wrap items-center gap-1.5 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2 py-1 text-[11px]">
                                <span className="text-amber-800 dark:text-amber-200 font-medium">
                                    {t('tracking.shareCard.regenerateConfirm')}
                                </span>
                                <button
                                    type="button"
                                    disabled={busyRegen}
                                    onClick={handleRegenerate}
                                    className="px-2 py-0.5 rounded bg-amber-600 text-white font-bold hover:bg-amber-700 cursor-pointer"
                                >
                                    {busyRegen ? '...' : t('common.confirm')}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setConfirmRegen(false)}
                                    className="px-2 py-0.5 rounded bg-muted text-foreground font-semibold hover:bg-muted/80 cursor-pointer"
                                >
                                    {t('common.cancel')}
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
