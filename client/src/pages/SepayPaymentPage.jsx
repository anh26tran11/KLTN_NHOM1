import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { FaCopy, FaTimesCircle, FaCheckCircle, FaSpinner } from 'react-icons/fa';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import SummaryApi from '../common/SummaryApi';
import Axios from '../utils/Axios';
import { DisplayPriceInVND } from '../utils/DisplayPriceInVND';
import { getSocket } from '../utils/socket';
import PaymentQrImage from '../components/PaymentQrImage';
import { useLanguage } from '../context/LanguageContext';

const CANCEL_TOKEN_STORAGE_PREFIX = 'restohub_booking_cancel_';

function readStoredCancelToken(paymentId, stateToken) {
    if (typeof stateToken === 'string' && stateToken.trim()) return stateToken.trim();
    if (!paymentId) return '';
    try {
        return sessionStorage.getItem(`${CANCEL_TOKEN_STORAGE_PREFIX}${paymentId}`) || '';
    } catch {
        return '';
    }
}

function clearStoredCancelToken(paymentId) {
    if (!paymentId) return;
    try {
        sessionStorage.removeItem(`${CANCEL_TOKEN_STORAGE_PREFIX}${paymentId}`);
    } catch {
        // ignore storage errors
    }
}

function buildSuccessPath(paymentId, details) {
    const params = new URLSearchParams({ session_id: paymentId });
    if (details?.isBooking) {
        if (details.bookingId) {
            params.set('booking_id', details.bookingId);
        } else if (details.bookingCode) {
            params.set('booking_code', details.bookingCode);
        }
        if (details.orderId) {
            params.set('order_id', details.orderId);
        }
        return `/booking/success?${params.toString()}`;
    }
    return `/success?${params.toString()}`;
}

const SepayPaymentPage = () => {
    const { t } = useLanguage();
    const tRef = useRef(t);
    tRef.current = t;
    const navigate = useNavigate();
    const location = useLocation();
    
    const [paymentId, setPaymentId] = useState('');
    const [paymentDetails, setPaymentDetails] = useState(null);
    const [loadError, setLoadError] = useState('');
    const [loading, setLoading] = useState(true);
    const [checking, setChecking] = useState(false);
    const [timeLeft, setTimeLeft] = useState(600); // 10 minutes (600 seconds)
    const [paymentSuccess, setPaymentSuccess] = useState(false);
    const [detailsReloadCount, setDetailsReloadCount] = useState(0);
    
    const pollingIntervalRef = useRef(null);
    const joinGraceTimerRef = useRef(null);
    const statusAbortRef = useRef(null);
    const socketSubscribedRef = useRef(false);
    const timerIntervalRef = useRef(null);
    const redirectTimeoutRef = useRef(null);
    const isMountedRef = useRef(true);
    const paidHandledRef = useRef(false);
    const paymentDetailsRef = useRef(paymentDetails);
    paymentDetailsRef.current = paymentDetails;
    const isCancelled = paymentDetails?.status === 'cancelled';

    const stopPolling = useCallback(() => {
        if (pollingIntervalRef.current) {
            clearInterval(pollingIntervalRef.current);
            pollingIntervalRef.current = null;
        }
    }, []);

    const triggerPaidSuccess = useCallback(
        (id, details) => {
            if (!isMountedRef.current || paidHandledRef.current) return;
            paidHandledRef.current = true;
            stopPolling();
            clearTimeout(joinGraceTimerRef.current);
            joinGraceTimerRef.current = null;
            if (statusAbortRef.current) {
                statusAbortRef.current.abort();
                statusAbortRef.current = null;
            }
            clearInterval(timerIntervalRef.current);
            timerIntervalRef.current = null;
            clearStoredCancelToken(id);
            setPaymentSuccess(true);
            toast.success(tRef.current('payment.paidSuccessToast'));

            clearTimeout(redirectTimeoutRef.current);
            redirectTimeoutRef.current = setTimeout(() => {
                if (isMountedRef.current) {
                    navigate(buildSuccessPath(id, details));
                }
            }, 2500);
        },
        [navigate, stopPolling]
    );

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            clearTimeout(redirectTimeoutRef.current);
        };
    }, []);

    // Get paymentId from URL query string
    useEffect(() => {
        const params = new URLSearchParams(location.search);
        const id = params.get('paymentId')?.trim();
        if (id) {
            setPaymentId(id);
        } else {
            toast.error(tRef.current('payment.missingPaymentId'));
            navigate('/');
        }
    }, [location.search, navigate]);

    // Fetch payment details
    useEffect(() => {
        if (!paymentId) return;

        let cancelled = false;
        const controller = new AbortController();
        paidHandledRef.current = false;

        const fetchPaymentDetails = async () => {
            setLoading(true);
            setLoadError('');
            try {
                const response = await Axios({
                    url: `${SummaryApi.get_payment_details.url.replace(':paymentId', encodeURIComponent(paymentId))}`,
                    method: SummaryApi.get_payment_details.method,
                    signal: controller.signal,
                });

                if (cancelled || !isMountedRef.current) return;
                if (response.data.success && response.data.data) {
                    const details = response.data.data;
                    setPaymentDetails(details);
                    if (details.isPaid || details.status === 'paid') {
                        triggerPaidSuccess(paymentId, details);
                    } else if (details.status === 'cancelled') {
                        clearStoredCancelToken(paymentId);
                    }
                } else {
                    const msg =
                        response.data.message ||
                        tRef.current('payment.notFoundTitle');
                    setLoadError(msg);
                    toast.error(msg);
                }
            } catch (error) {
                if (
                    cancelled ||
                    !isMountedRef.current ||
                    error?.code === 'ERR_CANCELED' ||
                    error?.name === 'CanceledError' ||
                    error?.name === 'AbortError'
                ) {
                    return;
                }
                console.error('Error fetching payment details:', error);
                const msg =
                    error?.response?.data?.message ||
                    tRef.current('payment.notFoundOrInvalid');
                setLoadError(msg);
                toast.error(msg);
            } finally {
                if (!cancelled && isMountedRef.current) {
                    setLoading(false);
                }
            }
        };

        fetchPaymentDetails();
        return () => {
            cancelled = true;
            controller.abort();
        };
    }, [paymentId, detailsReloadCount, triggerPaidSuccess]);

    // Polling function for status check (manual button & Socket-disconnected fallback)
    const checkPaymentStatus = useCallback(async (silent = true) => {
        if (!isMountedRef.current || !paymentId || paymentSuccess || isCancelled) return;

        if (silent && statusAbortRef.current) {
            statusAbortRef.current.abort();
        }
        const controller = silent ? new AbortController() : null;
        if (controller) {
            statusAbortRef.current = controller;
        }

        try {
            if (!silent) setChecking(true);
            const response = await Axios({
                url: `${SummaryApi.get_payment_status.url.replace(':paymentId', encodeURIComponent(paymentId))}`,
                method: SummaryApi.get_payment_status.method,
                ...(controller ? { signal: controller.signal } : {}),
            });

            if (!isMountedRef.current) return;
            if (response.data.success && response.data.isPaid) {
                triggerPaidSuccess(paymentId, paymentDetailsRef.current);
            } else if (response.data.success && response.data.status === 'cancelled') {
                stopPolling();
                clearTimeout(joinGraceTimerRef.current);
                joinGraceTimerRef.current = null;
                clearInterval(timerIntervalRef.current);
                timerIntervalRef.current = null;
                clearStoredCancelToken(paymentId);
                setPaymentDetails((prev) => (prev ? { ...prev, status: 'cancelled', qrCode: null } : prev));
            } else if (!silent) {
                toast.error(tRef.current('payment.notReceivedYet'));
            }
        } catch (error) {
            if (
                !isMountedRef.current ||
                error?.code === 'ERR_CANCELED' ||
                error?.name === 'CanceledError' ||
                error?.name === 'AbortError'
            ) {
                return;
            }
            console.error('Error checking payment status:', error);
            if (!silent) {
                toast.error(
                    error?.response?.data?.message ||
                        tRef.current('payment.checkStatusErr')
                );
            }
        } finally {
            if (controller && statusAbortRef.current === controller) {
                statusAbortRef.current = null;
            }
            if (!silent && isMountedRef.current) setChecking(false);
        }
    }, [paymentId, paymentSuccess, isCancelled, stopPolling, triggerPaidSuccess]);

    // Realtime payment socket room with conditional fallback polling ONLY when disconnected or room join fails
    const hasPaymentDetails = Boolean(paymentDetails);
    useEffect(() => {
        if (!paymentId || loading || !hasPaymentDetails || paymentSuccess || isCancelled) return;

        let active = true;
        socketSubscribedRef.current = false;
        const socket = getSocket();
        if (!socket.connected) socket.connect();

        const normalizedCode = paymentId.toUpperCase();

        const startFallbackPolling = () => {
            if (!active || pollingIntervalRef.current) return;
            pollingIntervalRef.current = setInterval(() => {
                if (!active) {
                    stopPolling();
                    return;
                }
                if (socket.connected && socketSubscribedRef.current) {
                    stopPolling();
                    return;
                }
                checkPaymentStatus(true);
            }, 5000);
        };

        const joinPaymentRoom = () => {
            if (!active) return;
            const cancelToken = readStoredCancelToken(paymentId, location.state?.cancelToken);
            socket.emit('payment:join', {
                paymentCode: normalizedCode,
                ...(cancelToken ? { cancelToken } : {}),
            });
        };

        const handlePaymentJoined = (data) => {
            if (!active) return;
            if (String(data?.paymentCode || '').toUpperCase() !== normalizedCode) return;
            const wasPolling = Boolean(pollingIntervalRef.current);
            socketSubscribedRef.current = true;
            clearTimeout(joinGraceTimerRef.current);
            joinGraceTimerRef.current = null;
            stopPolling();
            if (wasPolling) {
                checkPaymentStatus(true);
            }
        };

        const handleSocketFallback = () => {
            socketSubscribedRef.current = false;
            startFallbackPolling();
        };

        const handleSocketPaid = (data) => {
            if (!active) return;
            const eventCode = (data?.paymentIntentId || data?.paymentCode || data?.orderId || '').toUpperCase();
            if (eventCode === normalizedCode) {
                active = false;
                triggerPaidSuccess(paymentId, paymentDetailsRef.current);
            }
        };

        if (socket.connected) joinPaymentRoom();
        joinGraceTimerRef.current = setTimeout(() => {
            if (!socket.connected || !socketSubscribedRef.current) {
                startFallbackPolling();
            }
        }, 2500);

        socket.on('connect', joinPaymentRoom);
        socket.on('payment:joined', handlePaymentJoined);
        socket.on('payment:error', handleSocketFallback);
        socket.on('disconnect', handleSocketFallback);
        socket.on('connect_error', handleSocketFallback);
        socket.on('booking:deposit_paid', handleSocketPaid);
        socket.on('order:paid', handleSocketPaid);

        return () => {
            active = false;
            socketSubscribedRef.current = false;
            socket.off('connect', joinPaymentRoom);
            socket.off('payment:joined', handlePaymentJoined);
            socket.off('payment:error', handleSocketFallback);
            socket.off('disconnect', handleSocketFallback);
            socket.off('connect_error', handleSocketFallback);
            socket.off('booking:deposit_paid', handleSocketPaid);
            socket.off('order:paid', handleSocketPaid);
            stopPolling();
            clearTimeout(joinGraceTimerRef.current);
            joinGraceTimerRef.current = null;
            if (statusAbortRef.current) {
                statusAbortRef.current.abort();
                statusAbortRef.current = null;
            }
        };
    }, [paymentId, loading, hasPaymentDetails, paymentSuccess, isCancelled, location.state?.cancelToken, checkPaymentStatus, stopPolling, triggerPaidSuccess]);

    // Countdown timer (independent from fallback polling)
    useEffect(() => {
        if (!paymentId || loading || !hasPaymentDetails || paymentSuccess || isCancelled) return;

        timerIntervalRef.current = setInterval(() => {
            setTimeLeft((prev) => {
                if (prev <= 1) {
                    stopPolling();
                    clearInterval(timerIntervalRef.current);
                    timerIntervalRef.current = null;
                    handleCancelPayment(true); // Auto cancel when time runs out
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);

        return () => {
            clearInterval(timerIntervalRef.current);
            timerIntervalRef.current = null;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [paymentId, loading, hasPaymentDetails, paymentSuccess, isCancelled, stopPolling]);

    // Handle Copy Click
    const handleCopy = (text, label) => {
        navigator.clipboard.writeText(text);
        toast.success(t('payment.copiedItem', { label }));
    };

    // Handle Cancel Click
    const handleCancelPayment = async (autoCancelled = false) => {
        if (!autoCancelled && !window.confirm(tRef.current('payment.cancelConfirm'))) {
            return;
        }

        try {
            setLoading(true);
            const cancelToken = readStoredCancelToken(paymentId, location.state?.cancelToken);

            // Clean up by calling cleanup_cancelled_payment
            await Axios({
                ...SummaryApi.cleanup_cancelled_payment,
                data: {
                    sessionId: paymentId,
                    ...(cancelToken ? { cancelToken } : {}),
                }
            });
            clearStoredCancelToken(paymentId);

            toast.error(
                autoCancelled
                    ? tRef.current('payment.expiredToast')
                    : tRef.current('payment.cancelledToast')
            );
            
            navigate(paymentDetails?.isBooking ? '/booking' : '/cart');
        } catch (error) {
            console.error('Error cancelling payment:', error);
            toast.error(
                error?.response?.data?.message ||
                    tRef.current('payment.cancelErr')
            );
            navigate('/');
        } finally {
            setLoading(false);
        }
    };

    // Format remaining time
    const formatTime = (seconds) => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-background text-foreground flex items-center justify-center">
                <div className="text-center">
                    <FaSpinner className="animate-spin text-5xl text-primary mx-auto mb-4" />
                    <p className="text-lg text-muted-foreground">{t('payment.loadingInfo')}</p>
                </div>
            </div>
        );
    }

    if (loadError || !paymentDetails) {
        return (
            <div className="min-h-screen bg-background text-foreground py-10 px-4 flex items-center justify-center font-sans">
                <div className="max-w-md w-full bg-card border border-border rounded-2xl p-8 text-center shadow-lg">
                    <div className="w-20 h-20 bg-destructive/10 border-2 border-destructive/40 rounded-full flex items-center justify-center mx-auto mb-5 text-destructive text-4xl">
                        <FaTimesCircle />
                    </div>
                    <h2 className="text-2xl font-bold mb-2 text-foreground">{t('payment.notFoundTitle')}</h2>
                    <p className="text-sm text-muted-foreground mb-6">
                        {loadError || t('payment.notFoundDesc')}
                    </p>
                    <div className="flex flex-col sm:flex-row gap-3 justify-center">
                        <button
                            onClick={() => navigate('/booking')}
                            className="px-5 py-2.5 rounded-xl border border-border hover:bg-muted font-medium transition cursor-pointer"
                        >
                            {t('payment.backToBooking')}
                        </button>
                        <button
                            onClick={() => navigate('/')}
                            className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold hover:bg-primary/95 transition cursor-pointer"
                        >
                            {t('common.backHome')}
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    if (isCancelled) {
        return (
            <div className="min-h-screen bg-background text-foreground py-10 px-4 flex items-center justify-center font-sans">
                <div className="max-w-md w-full bg-card border border-border rounded-2xl p-8 text-center shadow-lg">
                    <div className="w-20 h-20 bg-destructive/10 border-2 border-destructive/40 rounded-full flex items-center justify-center mx-auto mb-5 text-destructive text-4xl">
                        <FaTimesCircle />
                    </div>
                    <h2 className="text-2xl font-bold mb-2 text-destructive">{t('payment.txCancelledTitle')}</h2>
                    <p className="text-sm text-muted-foreground mb-6">
                        {t('payment.txCancelledPre')}{' '}
                        <span className="font-mono font-semibold text-foreground">{paymentDetails.paymentId}</span>{' '}
                        {t('payment.txCancelledPost')}
                    </p>
                    <div className="flex flex-col sm:flex-row gap-3 justify-center">
                        <button
                            onClick={() => navigate(paymentDetails.isBooking ? '/booking' : '/cart')}
                            className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold hover:bg-primary/95 transition cursor-pointer"
                        >
                            {paymentDetails.isBooking ? t('payment.bookAgain') : t('payment.backToCart')}
                        </button>
                        <button
                            onClick={() => navigate('/')}
                            className="px-5 py-2.5 rounded-xl border border-border hover:bg-muted font-medium transition cursor-pointer"
                        >
                            {t('common.backHome')}
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-background text-foreground py-10 px-4 flex items-center justify-center font-sans">
            <AnimatePresence mode="wait">
                {paymentSuccess ? (
                    <motion.div
                        key="success"
                        initial={{ scale: 0.8, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.8, opacity: 0 }}
                        className="max-w-md w-full bg-card border border-border rounded-2xl p-8 text-center shadow-lg"
                    >
                        <motion.div
                            initial={{ scale: 0 }}
                            animate={{ scale: [0, 1.2, 1] }}
                            transition={{ delay: 0.2, duration: 0.5 }}
                            className="w-24 h-24 bg-green-500/10 border-2 border-green-500 rounded-full flex items-center justify-center mx-auto mb-6 text-green-600 dark:text-green-400 text-5xl shadow-sm"
                        >
                            <FaCheckCircle />
                        </motion.div>
                        <h2 className="text-3xl font-bold mb-3 text-green-600 dark:text-green-400">{t('payment.paidSuccessTitle')}</h2>
                        <p className="text-muted-foreground mb-6">{t('payment.paidSuccessDesc')}</p>
                        <div className="text-sm bg-muted/50 rounded-xl p-4 border border-border text-muted-foreground">
                            {t('payment.redirecting')}
                        </div>
                    </motion.div>
                ) : (
                    <motion.div
                        key="payment-card"
                        initial={{ y: 20, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        className="max-w-4xl w-full bg-card/90 backdrop-blur-md border border-border rounded-2xl overflow-hidden shadow-2xl flex flex-col md:flex-row"
                    >
                        {/* Left Side: QR and status */}
                        <div className="flex-1 p-4 sm:p-8 bg-muted/30 flex flex-col items-center justify-center border-b md:border-b-0 md:border-r border-border">
                            <div className="relative group max-w-full">
                                <div className="absolute -inset-1 bg-gradient-to-r from-primary to-amber-500 rounded-2xl blur opacity-20 group-hover:opacity-40 transition duration-1000 group-hover:duration-200"></div>
                                <div className="relative bg-white p-3 sm:p-4 rounded-2xl shadow-xl border border-border">
                                    <PaymentQrImage
                                        src={paymentDetails.qrCode || ''}
                                        alt={t('payment.qrAlt')}
                                        className="w-52 h-52 sm:w-64 sm:h-64 mx-auto object-contain rounded-lg"
                                        containerClassName="min-w-[208px] min-h-[208px] sm:min-w-[256px] sm:min-h-[256px]"
                                        onRetryConfig={() => setDetailsReloadCount((c) => c + 1)}
                                        emptyMessage={t('payment.qrEmptyFallback')}
                                    />
                                </div>
                            </div>

                            <div className="mt-6 text-center">
                                <div className="inline-flex items-center space-x-2 text-amber-600 dark:text-amber-400 font-medium bg-amber-500/10 px-4 py-1.5 rounded-full border border-amber-500/20 mb-4 animate-pulse">
                                    <FaSpinner className="animate-spin text-sm" />
                                    <span>{t('payment.waitingTransfer')}</span>
                                </div>
                                <div className="text-muted-foreground text-sm">
                                    {t('payment.timeRemaining')}
                                    <span className="ml-1.5 font-mono text-amber-600 dark:text-amber-400 font-bold text-lg bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                                        {formatTime(timeLeft)}
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* Right Side: Bank details & Actions */}
                        <div className="flex-1 p-4 sm:p-8 flex flex-col justify-between min-w-0">
                            <div>
                                <h2 className="text-xl sm:text-2xl font-bold mb-1 text-foreground">{t('payment.bankDetailsTitle')}</h2>
                                <p className="text-xs text-muted-foreground mb-6">{t('payment.bankDetailsDesc')}</p>

                                <div className="space-y-4">
                                    <div className="bg-muted/40 border border-border/80 rounded-xl p-4 flex justify-between items-center">
                                        <div>
                                            <div className="text-xs text-muted-foreground">{t('payment.bankName')}</div>
                                            <div className="font-bold text-foreground">{paymentDetails.bankName}</div>
                                        </div>
                                    </div>

                                    <div className="bg-muted/40 border border-border/80 rounded-xl p-4 flex justify-between items-center">
                                        <div>
                                            <div className="text-xs text-muted-foreground">{t('payment.accountNumber')}</div>
                                            <div className="font-mono font-bold text-foreground text-lg">{paymentDetails.accountNumber}</div>
                                        </div>
                                        <button
                                            onClick={() => handleCopy(paymentDetails.accountNumber, t('payment.copyAccountNumberLabel'))}
                                            className="text-muted-foreground hover:text-primary p-2 hover:bg-muted rounded-lg transition"
                                            title={t('common.copy')}
                                            aria-label={t('common.copy')}
                                        >
                                            <FaCopy />
                                        </button>
                                    </div>

                                    <div className="bg-muted/40 border border-border/80 rounded-xl p-4 flex justify-between items-center">
                                        <div>
                                            <div className="text-xs text-muted-foreground">{t('payment.accountHolder')}</div>
                                            <div className="font-bold text-foreground uppercase">{paymentDetails.accountName}</div>
                                        </div>
                                    </div>

                                    {paymentDetails.originalAmount && paymentDetails.originalAmount !== paymentDetails.amount && (
                                        <div className="bg-muted/40 border border-border/80 rounded-xl p-4 flex justify-between items-center">
                                            <div>
                                                <div className="text-xs text-muted-foreground">{t('payment.originalBillAmount')}</div>
                                                <div className="font-bold text-muted-foreground text-lg font-mono">
                                                    {DisplayPriceInVND(paymentDetails.originalAmount)}
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    <div className="bg-muted/40 border border-border/80 rounded-xl p-4 flex justify-between items-center">
                                        <div>
                                            <div className="text-xs text-muted-foreground">{t('payment.transferAmountTest')}</div>
                                            <div className="font-bold text-primary text-2xl font-mono">
                                                {DisplayPriceInVND(paymentDetails.amount)}
                                            </div>
                                            {paymentDetails.originalAmount && paymentDetails.originalAmount !== paymentDetails.amount && (
                                                <div className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold mt-1">
                                                    {t('payment.testAmountNote')}
                                                </div>
                                            )}
                                        </div>
                                        <button
                                            onClick={() => handleCopy(paymentDetails.amount.toString(), t('payment.copyAmountLabel'))}
                                            className="text-muted-foreground hover:text-primary p-2 hover:bg-muted rounded-lg transition"
                                            title={t('common.copy')}
                                            aria-label={t('common.copy')}
                                        >
                                            <FaCopy />
                                        </button>
                                    </div>

                                    <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-4 flex justify-between items-center relative overflow-hidden group">
                                        <div className="absolute inset-y-0 left-0 w-1 bg-amber-500"></div>
                                        <div>
                                            <div className="text-xs text-amber-700 dark:text-amber-400 flex items-center">
                                                <span>{t('payment.memoRequired')}</span>
                                            </div>
                                            <div className="font-mono font-black text-amber-700 dark:text-amber-400 text-lg sm:text-xl tracking-wider select-all mt-1 break-all">
                                                {paymentDetails.memo}
                                            </div>
                                        </div>
                                        <button
                                            onClick={() => handleCopy(paymentDetails.memo, t('payment.copyMemoLabel'))}
                                            className="text-amber-700 dark:text-amber-400 hover:text-amber-600 dark:hover:text-amber-300 p-2 hover:bg-amber-500/20 rounded-lg transition"
                                            title={t('common.copy')}
                                            aria-label={t('common.copy')}
                                        >
                                            <FaCopy />
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <div className="mt-8 space-y-3">
                                <button
                                    onClick={() => checkPaymentStatus(false)}
                                    disabled={checking}
                                    className="w-full bg-primary hover:bg-primary/95 text-primary-foreground font-bold py-3.5 px-4 rounded-xl flex items-center justify-center space-x-2 shadow-md active:scale-[0.98] transition duration-200 cursor-pointer"
                                >
                                    {checking ? (
                                        <FaSpinner className="animate-spin" />
                                    ) : (
                                        <span>{t('payment.checkStatusBtn')}</span>
                                    )}
                                </button>
                                
                                <button
                                    onClick={() => handleCancelPayment(false)}
                                    className="w-full bg-transparent hover:bg-destructive/10 text-destructive border border-destructive/30 font-medium py-3 rounded-xl flex items-center justify-center space-x-2 active:scale-[0.98] transition duration-200 cursor-pointer"
                                >
                                    <FaTimesCircle />
                                    <span>{t('payment.cancelTxBtn')}</span>
                                </button>
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default SepayPaymentPage;
