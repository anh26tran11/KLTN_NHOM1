import React, { useState, useEffect, useMemo, useRef } from 'react';
import { RefreshCw, AlertTriangle, Loader2 } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

const QR_LOAD_TIMEOUT_MS = 12_000;

export default function PaymentQrImage({
    src,
    alt = 'VietQR Payment Code',
    className = 'w-48 h-48 object-contain rounded-lg',
    containerClassName = '',
    configLoading = false,
    configError = '',
    onRetryConfig = null,
    emptyMessage,
}) {
    const { t } = useLanguage();
    const resolvedEmptyMessage = emptyMessage || t('qr.defaultEmpty');
    const [retryCount, setRetryCount] = useState(0);
    const [imgStatus, setImgStatus] = useState(src ? 'loading' : 'idle');
    const imgRef = useRef(null);

    useEffect(() => {
        setRetryCount(0);
        setImgStatus(src ? 'loading' : 'idle');
    }, [src]);

    const versionedSrc = useMemo(() => {
        if (!src) return '';
        if (retryCount === 0) return src;
        const sep = src.includes('?') ? '&' : '?';
        return `${src}${sep}_retry=${retryCount}`;
    }, [src, retryCount]);

    // Guard against instant memory-cache hits where img.complete is already true before onLoad fires
    useEffect(() => {
        if (imgStatus === 'loading' && imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
            setImgStatus('loaded');
        }
    }, [versionedSrc, imgStatus]);

    // Bounded load timeout so a hanging QR image service never traps the user on a spinner
    useEffect(() => {
        if (!versionedSrc || imgStatus !== 'loading') return;
        const timer = setTimeout(() => {
            setImgStatus('error');
        }, QR_LOAD_TIMEOUT_MS);
        return () => clearTimeout(timer);
    }, [versionedSrc, imgStatus]);

    const handleRetryImage = () => {
        setImgStatus('loading');
        setRetryCount((prev) => prev + 1);
    };

    if (configLoading) {
        return (
            <div
                className={`flex flex-col items-center justify-center gap-2 text-center p-4 bg-zinc-50 border border-zinc-200 rounded-lg ${containerClassName}`}
                role="status"
            >
                <Loader2 className="w-7 h-7 animate-spin text-orange-500" />
                <span className="text-xs text-zinc-600 font-medium">
                    {t('qr.configLoading')}
                </span>
            </div>
        );
    }

    if (configError || !versionedSrc) {
        return (
            <div
                className={`flex flex-col items-center justify-center gap-2.5 text-center p-4 bg-amber-50 border border-amber-200 rounded-lg ${containerClassName}`}
                role="alert"
            >
                <AlertTriangle className="w-7 h-7 text-amber-600 shrink-0" />
                <p className="text-xs text-amber-900 font-medium leading-snug max-w-[230px]">
                    {configError || resolvedEmptyMessage}
                </p>
                {typeof onRetryConfig === 'function' && (
                    <button
                        type="button"
                        onClick={onRetryConfig}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition cursor-pointer"
                    >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{t('common.retry')}</span>
                    </button>
                )}
            </div>
        );
    }

    if (imgStatus === 'error') {
        return (
            <div
                className={`flex flex-col items-center justify-center gap-2.5 text-center p-4 bg-rose-50 border border-rose-200 rounded-lg ${containerClassName}`}
                role="alert"
            >
                <AlertTriangle className="w-7 h-7 text-rose-600 shrink-0" />
                <p className="text-xs text-rose-900 font-medium leading-snug max-w-[230px]">
                    {t('qr.loadError')}
                </p>
                <button
                    type="button"
                    onClick={handleRetryImage}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold transition cursor-pointer"
                >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{t('qr.retryQr')}</span>
                </button>
            </div>
        );
    }

    return (
        <div className={`relative flex items-center justify-center ${containerClassName}`}>
            {imgStatus === 'loading' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-white/90 rounded-lg z-10">
                    <Loader2 className="w-6 h-6 animate-spin text-orange-500" />
                    <span className="text-[11px] text-zinc-500">{t('qr.generating')}</span>
                </div>
            )}
            <img
                ref={imgRef}
                key={versionedSrc}
                src={versionedSrc}
                alt={alt}
                className={className}
                onLoad={() => setImgStatus('loaded')}
                onError={() => setImgStatus('error')}
            />
        </div>
    );
}
