import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { IoClose, IoWarningOutline, IoLogOutOutline, IoInformationCircleOutline } from 'react-icons/io5';
import Loading from './Loading';
import { Card, CardContent } from './ui/card';
import { Button } from './ui/button';
import { useLanguage } from '../context/LanguageContext';

const ConfirmBox = ({
    cancel,
    confirm,
    close,
    title,
    message,
    confirmText,
    cancelText,
    confirmVariant = 'destructive', // 'default' | 'destructive'
    iconType = 'logout', // 'logout' | 'warning' | 'info'
}) => {
    const { t } = useLanguage();
    const resolvedTitle = title ?? t('userMenu.logoutConfirmTitle');
    const resolvedMessage = message ?? t('userMenu.logoutConfirmMessage');
    const resolvedConfirmText = confirmText ?? t('userMenu.logout');
    const resolvedCancelText = cancelText ?? t('common.cancel');
    const [confirmLoading, setConfirmLoading] = useState(false);
    const [cancelLoading, setCancelLoading] = useState(false);

    // Đóng modal khi nhấn phím ESC
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape' && !confirmLoading && !cancelLoading) {
                close?.();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [close, confirmLoading, cancelLoading]);

    const isDestructive = confirmVariant === 'destructive';

    const renderIcon = () => {
        const iconSize = 26;
        if (iconType === 'logout') return <IoLogOutOutline size={iconSize} className="ml-0.5" />;
        if (iconType === 'warning' || isDestructive) return <IoWarningOutline size={iconSize} />;
        return <IoInformationCircleOutline size={iconSize} />;
    };

    const modalContent = (
        <section
            role="dialog"
            aria-modal="true"
            data-modal="true"
            onClick={() => !confirmLoading && !cancelLoading && close?.()}
            className="bg-black/60 backdrop-blur-md z-[9999] fixed inset-0 overflow-y-auto
            flex items-center justify-center p-4 animate-in fade-in duration-200"
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className="relative w-full max-w-[400px] mx-auto my-auto animate-in zoom-in-95 duration-200"
            >
                {/* Nút đóng (X) bên ngoài góc trên khung modal */}
                <button
                    type="button"
                    onClick={close}
                    disabled={confirmLoading || cancelLoading}
                    title={t('imageViewer.closeEsc')}
                    aria-label={t('common.close')}
                    className="absolute -top-3.5 -right-3.5 sm:-top-4 sm:-right-4 z-50 w-9 h-9 sm:w-10 sm:h-10
                        rounded-full bg-card border-2 border-border text-foreground hover:text-rose-500 hover:border-rose-500/50
                        flex items-center justify-center shadow-2xl transition-all duration-150 hover:scale-110 active:scale-95 cursor-pointer disabled:opacity-50"
                >
                    <IoClose size={22} />
                </button>

                <Card className="w-full rounded-2xl shadow-2xl border border-border bg-card/95 backdrop-blur-xl overflow-hidden">

                <CardContent className="p-6 sm:p-8 flex flex-col items-center text-center">
                    {/* Vòng tròn Icon */}
                    <div
                        className={`w-14 h-14 rounded-full flex items-center justify-center mb-5 ring-8 transition-all ${
                            isDestructive
                                ? 'bg-destructive/10 text-destructive ring-destructive/5'
                                : 'bg-primary/10 text-primary ring-primary/5'
                        }`}
                    >
                        {renderIcon()}
                    </div>

                    {/* Tiêu đề & Nội dung */}
                    <h3 className="font-bold text-lg sm:text-xl text-foreground font-display tracking-tight mb-2">
                        {resolvedTitle}
                    </h3>
                    <p className="text-sm text-muted-foreground leading-relaxed mb-7 max-w-[300px]">
                        {resolvedMessage}
                    </p>

                    {/* Khu vực Nút bấm */}
                    <div className="grid grid-cols-2 gap-3.5 w-full">
                        {/* Nút Hủy */}
                        <Button
                            variant="outline"
                            onClick={async () => {
                                setCancelLoading(true);
                                try {
                                    await Promise.resolve(cancel?.());
                                } finally {
                                    setCancelLoading(false);
                                }
                            }}
                            disabled={confirmLoading || cancelLoading}
                            className="w-full h-11 rounded-xl text-sm font-medium border-border/80 bg-transparent 
                            hover:bg-muted/80 hover:border-border hover:-translate-y-0.5 hover:shadow-sm
                            text-foreground transition-all duration-200 cursor-pointer active:translate-y-0 active:scale-[0.98]"
                        >
                            {cancelLoading ? <Loading /> : resolvedCancelText}
                        </Button>

                        {/* Nút Đăng xuất / Xác nhận (Có hiệu ứng Nổi + Phát sáng + Vệt sáng lướt qua) */}
                        <Button
                            variant={isDestructive ? 'destructive' : 'default'}
                            onClick={async () => {
                                setConfirmLoading(true);
                                try {
                                    await Promise.resolve(confirm?.());
                                } finally {
                                    setConfirmLoading(false);
                                }
                            }}
                            disabled={cancelLoading || confirmLoading}
                            className={`group relative overflow-hidden w-full h-11 rounded-xl text-sm font-semibold transition-all duration-300 cursor-pointer
                            hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 active:scale-[0.98] ${
                                isDestructive
                                    ? 'bg-destructive text-destructive-foreground shadow-md shadow-destructive/20 hover:shadow-xl hover:shadow-destructive/40'
                                    : 'bg-primary text-primary-foreground shadow-md shadow-primary/20 hover:shadow-xl hover:shadow-primary/40'
                            }`}
                        >
                            {/* Hiệu ứng vệt sáng lướt qua khi Hover */}
                            <span className="absolute inset-0 w-full h-full bg-gradient-to-r from-transparent via-white/25 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-700 ease-out pointer-events-none" />
                            
                            <span className="relative z-10 flex items-center justify-center gap-2">
                                {confirmLoading ? <Loading /> : resolvedConfirmText}
                            </span>
                        </Button>
                    </div>
                </CardContent>
                </Card>
            </div>
        </section>
    );

    return typeof document !== 'undefined'
        ? createPortal(modalContent, document.body)
        : modalContent;
};

export default ConfirmBox;