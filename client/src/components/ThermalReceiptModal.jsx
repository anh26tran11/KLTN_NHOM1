import React, { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Printer, QrCode, CheckCircle2, Clock, Sparkles, Banknote } from 'lucide-react';
import { DisplayPriceInVND } from '../utils/DisplayPriceInVND';
import { numberToCurrencyWords } from '../utils/numberToVietnameseWords';
import { format } from 'date-fns';
import { vi, enUS } from 'date-fns/locale';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import { getSocket } from '../utils/socket';
import toast from 'react-hot-toast';
import PaymentQrImage from './PaymentQrImage';
import { useLanguage } from '@/context/LanguageContext';
import {
    usePaymentConfig,
    formatBankDisplayName,
    buildVietQRUrl,
} from '../utils/paymentConfig';

export default function ThermalReceiptModal({ open, onClose, order, cashierName, onPaymentSuccess }) {
    const { t, language, localize } = useLanguage();
    const tRef = useRef(t);
    tRef.current = t;
    const dateLocale = language === 'en' ? enUS : vi;
    const displayCashierName = cashierName || t('staffPos.receipt.defaultCashier');
    const getItemName = (it) =>
        localize(it, 'name') ||
        localize(it?.product_details, 'name') ||
        it?.name ||
        it?.product_details?.name ||
        t('staffPos.receipt.defaultDish');
    // Tính toán các khoản tiền (đồng bộ 0% VAT mặc định, trừ đủ Voucher & Cọc đặt bàn)
    const subTotal = order?.subTotal || order?.items?.reduce((s, it) => s + (it.subTotalAmt || (it.price * it.quantity) || it.totalAmt || 0), 0) || 0;
    const discount = order?.discountAmt ?? order?.voucherDiscount ?? 0;
    const depositAmt = order?.depositAmount || 0;
    const billAfterDiscount = Math.max(0, subTotal - discount);
    const depositSurplus = Math.max(0, depositAmt - billAfterDiscount);
    const taxableAmt = Math.max(0, billAfterDiscount - depositAmt);
    const vatAmt = order?.vatAmt !== undefined ? order.vatAmt : 0;
    const totalWithVAT = order?.totalAmt !== undefined ? order.totalAmt : (taxableAmt + vatAmt);

    // Tên hiển thị mã đơn
    const displayOrderId = order?.orderId
        || (order?.tableNumber ? `TB-BÀN${order.tableNumber}-${String(order._id || '').slice(-6).toUpperCase()}` : `HD-${String(order?._id || '').slice(-6).toUpperCase()}`);

    // Tạo mã thanh toán SePay chuẩn bắt buộc bắt đầu bằng tiền tố RSH để SePay nhận diện webhook
    const getSepayPaymentCode = () => {
        if (!order) return '';
        // 1. Nếu đơn hàng đã có paymentId bắt đầu bằng RSH
        if (order.paymentId && typeof order.paymentId === 'string' && order.paymentId.trim() !== '') {
            const clean = order.paymentId.trim().toUpperCase();
            if (clean.startsWith('RSH')) return clean;
            return `RSH${clean.replace(/[^A-Za-z0-9]/g, '').slice(-6)}`;
        }
        // 2. Nếu orderId có chứa RSH
        if (order.orderId && typeof order.orderId === 'string' && order.orderId.toUpperCase().includes('RSH')) {
            const match = order.orderId.match(/RSH[A-Za-z0-9_-]+/i);
            if (match) return match[0].toUpperCase();
        }
        // 3. Nếu có orderId, trích xuất số hoặc ký tự cuối và gắn RSH
        if (order.orderId) {
            const digits = String(order.orderId).replace(/\D/g, '');
            if (digits.length >= 4) {
                return `RSH${digits.slice(-6)}`;
            }
            const cleanHex = String(order.orderId).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
            return `RSH${cleanHex.slice(-6)}`;
        }
        // 4. Nếu có tableOrder _id
        if (order._id) {
            const cleanHex = String(order._id).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
            return `RSH${cleanHex.slice(-6)}`;
        }
        return `RSH${Date.now().toString().slice(-6)}`;
    };

    const memo = getSepayPaymentCode();

    const detectInitialPaidVia = (ord) => {
        if (!ord || !(ord.payment_status === 'Đã thanh toán' || ord.status === 'paid')) return null;
        const pm = String(ord.paymentMethod || ord.payment_method || ord.rawOrders?.[0]?.paymentMethod || '').toLowerCase();
        return pm === 'cash' || pm.includes('tiền mặt') ? 'cash' : 'sepay';
    };

    // Trạng thái thanh toán tự động Realtime (all hooks strictly above early return)
    const [isPaid, setIsPaid] = useState(
        Boolean(order && (order.payment_status === 'Đã thanh toán' || order.status === 'paid'))
    );
    const [isCancelled, setIsCancelled] = useState(
        Boolean(order && (order.status === 'cancelled' || order.payment_status === 'Đã hủy' || order.payment_status === 'Hoàn tiền'))
    );
    const [paidVia, setPaidVia] = useState(() => detectInitialPaidVia(order));
    const [justPaidVia, setJustPaidVia] = useState(null);
    const [modalOpenTime, setModalOpenTime] = useState(() => new Date());
    const [confirmingCash, setConfirmingCash] = useState(false);
    const pollIntervalRef = useRef(null);
    const joinGraceTimerRef = useRef(null);
    const statusAbortRef = useRef(null);
    const socketSubscribedRef = useRef(false);
    const paidHandledRef = useRef(false);
    const cashConfirmInFlightRef = useRef(false);
    const assignedMemoKeyRef = useRef(null);
    const lastModalOrderKeyRef = useRef(null);
    const onPaymentSuccessRef = useRef(onPaymentSuccess);
    onPaymentSuccessRef.current = onPaymentSuccess;

    const orderKey = order ? String(order._id || order.orderId || memo || '') : '';
    const orderPaymentId = order?.paymentId || '';
    const rawOrderIdsKey = Array.isArray(order?.rawOrders)
        ? order.rawOrders.map((o) => o?._id).filter(Boolean).join(',')
        : '';
    const orderDocPaid = Boolean(order && (order.payment_status === 'Đã thanh toán' || order.status === 'paid'));
    const orderDocCancelled = Boolean(
        order && (order.status === 'cancelled' || order.payment_status === 'Đã hủy' || order.payment_status === 'Hoàn tiền')
    );
    const initialPaidVia = detectInitialPaidVia(order);

    // Lấy cấu hình ngân hàng từ Backend (không hardcode STK/chủ TK trên Frontend)
    const {
        config: paymentConfig,
        loading: paymentConfigLoading,
        error: paymentConfigError,
        reload: reloadPaymentConfig,
    } = usePaymentConfig({
        enabled: Boolean(open && order && !isPaid && !isCancelled),
        initialConfig: order,
    });

    const displayBankName = paymentConfig
        ? formatBankDisplayName(paymentConfig.bankCode, paymentConfig.bankName)
        : '';
    const accountNumber = paymentConfig?.accountNumber || '';
    const accountName = paymentConfig?.accountName || '';
    const qrUrl = buildVietQRUrl(paymentConfig, totalWithVAT, memo);

    useEffect(() => {
        const modalKey = `${open ? '1' : '0'}:${orderKey}`;
        if (lastModalOrderKeyRef.current !== modalKey) {
            lastModalOrderKeyRef.current = modalKey;
            paidHandledRef.current = orderDocPaid;
            cashConfirmInFlightRef.current = false;
            assignedMemoKeyRef.current = null;
            setIsPaid(orderDocPaid);
            setIsCancelled(orderDocCancelled);
            setPaidVia(initialPaidVia);
            setJustPaidVia(null);
            if (open) {
                setModalOpenTime(new Date());
            }
            return;
        }
        // Same open order refreshed from parent: only upgrade terminal flags monotonically
        if (orderDocPaid) {
            paidHandledRef.current = true;
            setIsPaid(true);
            setPaidVia((prev) => prev || initialPaidVia);
        }
        if (orderDocCancelled) {
            setIsCancelled(true);
        }
    }, [open, orderKey, orderDocPaid, orderDocCancelled, initialPaidVia]);

    // 1. Tự động lưu mã paymentId (RSH...) vào database cho cả OrderModel và TableOrderModel ngay khi mở bill
    useEffect(() => {
        if (!open || !orderKey || isPaid || isCancelled || !memo || orderPaymentId === memo) return;

        const normalizedMemo = memo.trim().toUpperCase();
        const assignKey = `${orderKey}:${normalizedMemo}`;
        if (assignedMemoKeyRef.current === assignKey) return;
        assignedMemoKeyRef.current = assignKey;

        let cancelled = false;
        const controller = new AbortController();
        const orderIds = rawOrderIdsKey ? rawOrderIdsKey.split(',') : [];

        const rejoinAfterAssign = () => {
            if (cancelled) return;
            const socket = getSocket();
            if (socket.connected && !socketSubscribedRef.current) {
                socket.emit('payment:join', { paymentCode: normalizedMemo });
            }
        };

        if (orderIds.length > 0) {
            Axios({
                ...SummaryApi.assign_sepay_code,
                data: {
                    orderIds,
                    paymentCode: memo
                },
                signal: controller.signal
            })
                .then(rejoinAfterAssign)
                .catch(err => {
                    if (cancelled || err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError' || err?.name === 'AbortError') return;
                    if (assignedMemoKeyRef.current === assignKey) assignedMemoKeyRef.current = null;
                    console.warn('Could not auto-assign SePay code to orders:', err.message);
                });
        } else if (order?._id) {
            Axios({
                ...SummaryApi.assign_sepay_code,
                data: {
                    tableOrderId: order._id,
                    paymentCode: memo
                },
                signal: controller.signal
            })
                .then(rejoinAfterAssign)
                .catch(err => {
                    if (cancelled || err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError' || err?.name === 'AbortError') return;
                    if (assignedMemoKeyRef.current === assignKey) assignedMemoKeyRef.current = null;
                    console.warn('Could not auto-assign SePay code to tableOrder:', err.message);
                });
        }

        return () => {
            cancelled = true;
            controller.abort();
        };
    }, [open, orderKey, orderPaymentId, rawOrderIdsKey, memo, isPaid, isCancelled, order?._id]);

    // 2. Ưu tiên Socket.IO Realtime; chỉ bật polling dự phòng (5s) khi Socket disconnected hoặc chưa vào room payment
    useEffect(() => {
        if (!open || !orderKey || !memo || isPaid || isCancelled) return;

        let active = true;
        const normalizedMemo = memo.trim().toUpperCase();
        socketSubscribedRef.current = false;

        const stopPolling = () => {
            if (pollIntervalRef.current) {
                clearInterval(pollIntervalRef.current);
                pollIntervalRef.current = null;
            }
        };

        const clearGraceTimer = () => {
            if (joinGraceTimerRef.current) {
                clearTimeout(joinGraceTimerRef.current);
                joinGraceTimerRef.current = null;
            }
        };

        const abortPendingStatusRequest = () => {
            if (statusAbortRef.current) {
                statusAbortRef.current.abort();
                statusAbortRef.current = null;
            }
        };

        const triggerPaymentSuccess = () => {
            if (!active || paidHandledRef.current) return;
            paidHandledRef.current = true;
            active = false;
            stopPolling();
            clearGraceTimer();
            abortPendingStatusRequest();
            setIsPaid(true);
            setPaidVia('sepay');
            setJustPaidVia('sepay');
            toast.success(`🎉 ${tRef.current('staffPos.receipt.autoPaidToast', { orderId: displayOrderId })}`, {
                duration: 6000,
                icon: '💰'
            });

            // Backend (handleSePayWebhook) is the single source of truth for SePay confirmation & table release;
            // never issue a redundant client confirm_table_payment request here.
            onPaymentSuccessRef.current && onPaymentSuccessRef.current();
        };

        const pollPaymentStatusOnce = async () => {
            if (!active) return;
            abortPendingStatusRequest();
            const controller = new AbortController();
            statusAbortRef.current = controller;
            try {
                const res = await Axios({
                    url: `${SummaryApi.get_payment_status.url.replace(':paymentId', encodeURIComponent(memo))}`,
                    method: SummaryApi.get_payment_status.method,
                    signal: controller.signal
                });

                if (!active) return;
                if (res.data?.success && res.data?.isPaid) {
                    triggerPaymentSuccess();
                } else if (res.data?.success && res.data?.status === 'cancelled') {
                    active = false;
                    stopPolling();
                    clearGraceTimer();
                    setIsCancelled(true);
                }
            } catch {
                // polling silent error (including AbortError)
            } finally {
                if (statusAbortRef.current === controller) {
                    statusAbortRef.current = null;
                }
            }
        };

        const startFallbackPolling = () => {
            if (!active || pollIntervalRef.current) return;
            pollIntervalRef.current = setInterval(() => {
                if (!active) {
                    stopPolling();
                    return;
                }
                if (socket.connected && socketSubscribedRef.current) {
                    stopPolling();
                    return;
                }
                pollPaymentStatusOnce();
            }, 5000);
        };

        const socket = getSocket();
        if (!socket.connected) socket.connect();

        const joinPaymentRoom = () => {
            if (!active) return;
            socket.emit('payment:join', { paymentCode: normalizedMemo });
        };

        const handlePaymentJoined = (data) => {
            if (!active) return;
            if (String(data?.paymentCode || '').toUpperCase() !== normalizedMemo) return;
            const wasPolling = Boolean(pollIntervalRef.current);
            socketSubscribedRef.current = true;
            clearGraceTimer();
            stopPolling();
            if (wasPolling) {
                pollPaymentStatusOnce();
            }
        };

        const handleSocketFallback = () => {
            socketSubscribedRef.current = false;
            startFallbackPolling();
        };

        const handleOrderPaid = (data) => {
            const eventCode = String(data?.paymentCode || data?.orderId || '').toUpperCase();
            if (
                eventCode === normalizedMemo ||
                data?.paymentCode === memo ||
                data?.orderId === memo ||
                (order?.orderId && data?.orderId === order.orderId) ||
                data?.orderId === displayOrderId
            ) {
                triggerPaymentSuccess();
            }
        };

        if (socket.connected) {
            joinPaymentRoom();
        }
        // Chỉ bật polling dự phòng nếu sau 2.5s Socket vẫn chưa vào được room payment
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
        socket.on('order:paid', handleOrderPaid);

        return () => {
            active = false;
            socketSubscribedRef.current = false;
            socket.off('connect', joinPaymentRoom);
            socket.off('payment:joined', handlePaymentJoined);
            socket.off('payment:error', handleSocketFallback);
            socket.off('disconnect', handleSocketFallback);
            socket.off('connect_error', handleSocketFallback);
            socket.off('order:paid', handleOrderPaid);
            stopPolling();
            clearGraceTimer();
            abortPendingStatusRequest();
        };
    }, [open, orderKey, memo, isPaid, isCancelled, order?.orderId, displayOrderId]);

    if (!order) return null;

    // Thu tiền mặt tại bàn / quầy
    const handleConfirmCashPayment = async () => {
        if (cashConfirmInFlightRef.current || paidHandledRef.current || isPaid || isCancelled) return;
        cashConfirmInFlightRef.current = true;
        try {
            setConfirmingCash(true);
            if (order._id && (order.tableNumber || !order.rawOrders)) {
                await Axios({
                    ...SummaryApi.confirm_table_payment,
                    data: {
                        orderId: order._id,
                        paymentMethod: 'cash'
                    }
                });
            } else if (order.rawOrders && order.rawOrders.length > 0) {
                const firstRaw = order.rawOrders[0];
                await Axios({
                    url: `${SummaryApi.update_order_status.url}/${firstRaw._id}`,
                    method: SummaryApi.update_order_status.method,
                    data: {
                        status: 'Đã thanh toán'
                    }
                });
            }
            paidHandledRef.current = true;
            if (pollIntervalRef.current) {
                clearInterval(pollIntervalRef.current);
                pollIntervalRef.current = null;
            }
            if (statusAbortRef.current) {
                statusAbortRef.current.abort();
                statusAbortRef.current = null;
            }
            setIsPaid(true);
            setPaidVia('cash');
            setJustPaidVia('cash');
            if (depositSurplus > 0) {
                toast.success(
                    t('staffPos.receipt.surplusConfirmedToast', {
                        amount: DisplayPriceInVND(depositSurplus),
                        orderId: displayOrderId,
                    })
                );
            } else if (totalWithVAT <= 0) {
                toast.success(
                    t('staffPos.receipt.zeroConfirmedToast', { orderId: displayOrderId })
                );
            } else {
                toast.success(
                    t('staffPos.receipt.cashConfirmedToast', { orderId: displayOrderId })
                );
            }
            onPaymentSuccessRef.current && onPaymentSuccessRef.current();
        } catch (err) {
            console.error('Error confirming cash payment:', err);
            toast.error(err.response?.data?.message || t('staffPos.receipt.cashConfirmError'));
            if (err.response?.status === 409) {
                onPaymentSuccessRef.current && onPaymentSuccessRef.current();
            }
        } finally {
            cashConfirmInFlightRef.current = false;
            setConfirmingCash(false);
        }
    };

    // Thời gian vào: lấy thời gian đặt món (createdAt hoặc thời gian món đầu tiên)
    const timeInRaw = order.timeIn
        || order.createdAt
        || order.rawOrders?.[0]?.createdAt
        || order.items?.[0]?.addedAt
        || order.items?.[0]?.createdAt;
    const timeInDate = timeInRaw ? new Date(timeInRaw) : new Date();
    const formattedTimeIn = format(timeInDate, 'dd/MM/yyyy HH:mm:ss', { locale: dateLocale });

    // Thời gian ra: lấy thời gian khi khách hàng yêu cầu thanh toán và nhân viên bấm in bill trên hệ thống
    const timeOutRaw = order.timeOut
        || order.endedAt
        || ((order.paidAt && (order.payment_status === 'Đã thanh toán' || order.status === 'paid')) ? order.paidAt : null)
        || modalOpenTime;
    const timeOutDate = new Date(timeOutRaw);
    const formattedTimeOut = format(timeOutDate, 'dd/MM/yyyy HH:mm:ss', { locale: dateLocale });

    // Tên khách hàng & SĐT
    const rawCustomerName =
        order.customer?.name ||
        order.userId?.name ||
        order.customerContact?.name ||
        order.customerName ||
        '';
    const customerName =
        !rawCustomerName || rawCustomerName === 'Khách vãng lai'
            ? t('staffPos.receipt.defaultGuest')
            : rawCustomerName;
    const customerPhone =
        order.customer?.mobile ||
        order.userId?.mobile ||
        order.customerContact?.phone ||
        order.customerPhone ||
        '';
    const isCashPaid = paidVia === 'cash';
    const amountInWords = numberToCurrencyWords(totalWithVAT, language);

    // Hàm gọi in bill nhiệt K80
    const handlePrintThermal = () => {
        const escHtml = (v) =>
            String(v ?? '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');

        const printWindow = window.open('', '_blank', 'width=450,height=700');
        if (!printWindow) {
            alert(t('staffPos.receipt.popupBlockedAlert'));
            return;
        }

        const itemsHtml = (order.items || []).map((it, idx) => `
            <tr>
                <td style="padding: 4px 0; vertical-align: top;">${idx + 1}.</td>
                <td style="padding: 4px 4px; vertical-align: top;">
                    <strong>${escHtml(getItemName(it))}</strong>
                </td>
                <td style="padding: 4px 0; text-align: center; vertical-align: top;">${it.quantity}</td>
                <td style="padding: 4px 0; text-align: right; vertical-align: top;">${(it.price || Math.round((it.totalAmt || 0) / it.quantity)).toLocaleString('vi-VN')}</td>
                <td style="padding: 4px 0; text-align: right; vertical-align: top; font-weight: bold;">${(it.totalAmt || (it.price * it.quantity)).toLocaleString('vi-VN')}</td>
            </tr>
        `).join('');

        printWindow.document.write(`
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="utf-8">
                <title>${escHtml(t('staffPos.receipt.printDocTitle', { orderId: displayOrderId }))}</title>
                <style>
                    @page {
                        size: 80mm auto;
                        margin: 2mm 3mm;
                    }
                    * {
                        box-sizing: border-box;
                    }
                    body {
                        font-family: 'Courier New', Courier, monospace, 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                        font-size: 12px;
                        line-height: 1.35;
                        color: #000;
                        margin: 0;
                        padding: 6px;
                        width: 78mm;
                        background: #fff;
                    }
                    .text-center { text-align: center; }
                    .text-right { text-align: right; }
                    .text-left { text-align: left; }
                    .font-bold { font-weight: bold; }
                    .restaurant-name { font-size: 16px; font-weight: 900; letter-spacing: 0.5px; }
                    .bill-title { font-size: 14px; font-weight: bold; margin: 6px 0 2px 0; }
                    .divider-dash { border-top: 1px dashed #000; margin: 6px 0; }
                    .divider-double { border-top: 2px solid #000; margin: 6px 0; }
                    .info-row { display: flex; justify-content: space-between; margin-bottom: 2px; }
                    table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
                    th { border-bottom: 1px dashed #000; padding: 4px 2px; font-weight: bold; }
                    .total-box { font-size: 15px; font-weight: 900; }
                    .words { font-style: italic; font-size: 11px; margin-top: 2px; }
                    .qr-section { margin-top: 8px; text-align: center; }
                    .qr-img { width: 155px; height: 155px; object-fit: contain; margin: 4px auto; display: block; }
                    .footer-note { font-size: 11px; margin-top: 8px; }
                </style>
            </head>
            <body>
                <div class="text-center">
                    <div style="font-size: 18px;">🍽️</div>
                    <div class="restaurant-name">${escHtml(t('staffPos.receipt.restaurantBrand'))}</div>
                    <div>${escHtml(t('staffPos.receipt.restaurantTagline'))}</div>
                    <div style="font-size: 11px;">${escHtml(t('staffPos.receipt.restaurantAddress'))}</div>
                    <div style="font-size: 11px;">${escHtml(t('staffPos.receipt.restaurantContactPrint'))}</div>
                    
                    <div class="divider-dash"></div>
                    <div class="bill-title">${escHtml(t('staffPos.receipt.billTitle'))}</div>
                    <div style="font-size: 11px;">${escHtml(t('staffPos.receipt.billSubtitle'))}</div>
                </div>

                <div class="divider-dash"></div>

                <div class="info-row">
                    <span>${escHtml(t('staffPos.receipt.orderNumberLabel'))}</span>
                    <strong>${escHtml(displayOrderId)}</strong>
                </div>
                ${order.tableNumber ? `
                <div class="info-row">
                    <span>${escHtml(t('staffPos.receipt.tableLabel'))}</span>
                    <strong style="font-size: 13px;">${escHtml(t('staffPos.receipt.tableValue', { table: order.tableNumber }))}</strong>
                </div>` : ''}
                <div class="info-row">
                    <span>${escHtml(t('staffPos.receipt.timeInLabel'))}</span>
                    <span>${escHtml(formattedTimeIn)}</span>
                </div>
                <div class="info-row">
                    <span>${escHtml(t('staffPos.receipt.timeOutLabel'))}</span>
                    <strong>${escHtml(formattedTimeOut)}</strong>
                </div>
                <div class="info-row">
                    <span>${escHtml(t('staffPos.receipt.cashierLabel'))}</span>
                    <span>${escHtml(displayCashierName)}</span>
                </div>
                <div class="info-row">
                    <span>${escHtml(t('staffPos.receipt.customerLabel'))}</span>
                    <span>${escHtml(customerName)}${customerPhone ? ` - ${escHtml(customerPhone)}` : ''}</span>
                </div>

                <div class="divider-dash"></div>

                <table>
                    <thead>
                        <tr>
                            <th style="width: 20px; text-align: left;">${escHtml(t('staffPos.receipt.colIndex'))}</th>
                            <th style="text-align: left;">${escHtml(t('staffPos.receipt.colName'))}</th>
                            <th style="width: 25px; text-align: center;">${escHtml(t('staffPos.receipt.colQty'))}</th>
                            <th style="width: 55px; text-align: right;">${escHtml(t('staffPos.receipt.colPrice'))}</th>
                            <th style="width: 65px; text-align: right;">${escHtml(t('staffPos.receipt.colAmount'))}</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${itemsHtml}
                    </tbody>
                </table>

                <div class="divider-dash"></div>

                <div class="info-row">
                    <span>${escHtml(t('staffPos.receipt.subtotalPrint', { count: order.items?.length || 0 }))}</span>
                    <span>${subTotal.toLocaleString('vi-VN')} đ</span>
                </div>
                ${discount > 0 ? `
                <div class="info-row">
                    <span>${escHtml(t('staffPos.receipt.discountPrint'))}</span>
                    <span>-${discount.toLocaleString('vi-VN')} đ</span>
                </div>` : ''}
                ${depositAmt > 0 ? `
                <div class="info-row">
                    <span>${escHtml(t('staffPos.receipt.depositLabel'))}</span>
                    <span>-${depositAmt.toLocaleString('vi-VN')} đ</span>
                </div>` : ''}
                ${vatAmt > 0 ? `
                <div class="info-row">
                    <span>${escHtml(t('staffPos.receipt.vatLabel'))}</span>
                    <span>+${vatAmt.toLocaleString('vi-VN')} đ</span>
                </div>` : ''}

                <div class="divider-double"></div>

                <div class="info-row total-box">
                    <span>${escHtml(t('staffPos.receipt.totalPrint'))}</span>
                    <span style="font-size: 16px;">${totalWithVAT.toLocaleString('vi-VN')} đ</span>
                </div>
                <div class="words">(${escHtml(amountInWords)})</div>
                ${depositSurplus > 0 ? `
                <div class="info-row" style="margin-top: 6px; padding: 5px 6px; border: 1px dashed #0284c7; font-weight: bold; font-size: 12px;">
                    <span>${escHtml(t('staffPos.receipt.depositSurplusPrintLabel'))}</span>
                    <span>${depositSurplus.toLocaleString('vi-VN')} đ</span>
                </div>` : ''}

                <div class="divider-dash"></div>

                <div class="info-row" style="font-size: 11.5px;">
                    <span>${escHtml(t('staffPos.receipt.statusLabel'))}</span>
                    <strong>${isPaid ? `✓ ${escHtml(depositSurplus > 0 ? t('staffPos.receipt.statusPaidRefundSurplus') : isCashPaid ? t('staffPos.receipt.statusPaidCash') : t('staffPos.receipt.statusPaid'))}` : `${escHtml(depositSurplus > 0 ? t('staffPos.receipt.statusWaitingRefundSurplus') : t('staffPos.receipt.statusPendingPrint'))}`}</strong>
                </div>
                <div class="info-row" style="font-size: 11.5px;">
                    <span>${escHtml(t('staffPos.receipt.methodLabel'))}</span>
                    <span>${escHtml(isPaid ? (depositSurplus > 0 ? t('staffPos.receipt.methodPaidRefundSurplus', { surplus: `${depositSurplus.toLocaleString('vi-VN')} đ` }) : isCashPaid ? t('staffPos.receipt.methodPaidCash') : t('staffPos.receipt.methodPaid')) : t('staffPos.receipt.methodPending'))}</span>
                </div>

                ${!isPaid ? (totalWithVAT <= 0 ? `
                <div class="qr-section" style="padding: 6px; border: 1px solid #0284c7; border-radius: 4px;">
                    <div style="font-size: 11px; font-weight: bold; color: #0369a1;">
                        ${escHtml(depositSurplus > 0 ? t('staffPos.receipt.printSurplusNotice', { amount: `${depositSurplus.toLocaleString('vi-VN')} đ` }) : t('staffPos.receipt.printZeroNotice'))}
                    </div>
                    <div style="font-size: 10px; color: #333; margin-top: 3px;">
                        ${escHtml(t('staffPos.receipt.orderCodeLabel'))} <strong>${escHtml(memo)}</strong>
                    </div>
                </div>
                ` : qrUrl && paymentConfig ? `
                <div class="qr-section">
                    <div style="font-size: 11px; font-weight: bold; margin-bottom: 2px;">
                        ${escHtml(t('staffPos.receipt.qrTitlePrint'))}
                    </div>
                    <img class="qr-img" src="${qrUrl}" alt="VietQR SePay" />
                    <div style="font-size: 10px; color: #333;">
                        ${escHtml(t('staffPos.receipt.accountNoShort'))} <strong>${escHtml(accountNumber)}</strong> (${escHtml(displayBankName)})<br>
                        ${escHtml(t('staffPos.receipt.accountHolderShort'))} <strong>${escHtml(accountName)}</strong><br>
                        ${escHtml(t('staffPos.receipt.transferContentPrint'))} <strong>${escHtml(memo)}</strong>${vatAmt > 0 ? `<br>${escHtml(t('staffPos.receipt.vatIncludedNote'))}` : ''}
                    </div>
                </div>
                ` : `
                <div class="qr-section">
                    <div style="font-size: 10.5px; font-weight: bold; color: #b45309;">
                        ${escHtml(t('staffPos.receipt.qrNotConfigured'))}
                    </div>
                    <div style="font-size: 10px; color: #333; margin-top: 3px;">
                        ${escHtml(t('staffPos.receipt.orderCodeLabel'))} <strong>${escHtml(memo)}</strong>
                    </div>
                </div>
                `) : `
                <div style="margin-top: 10px; padding: 6px; border: 1px solid #22c55e; border-radius: 4px; text-align: center; color: #15803d; font-weight: bold;">
                    ✓ ${escHtml(depositSurplus > 0 ? t('staffPos.receipt.statusPaidRefundSurplus') : isCashPaid ? t('staffPos.receipt.paidBoxTitlePrintCash') : t('staffPos.receipt.paidBoxTitlePrint'))}<br>
                    <span style="font-size: 10px; font-weight: normal;">${escHtml(depositSurplus > 0 ? t('staffPos.receipt.paidBoxSubPrintSurplus', { surplus: `${depositSurplus.toLocaleString('vi-VN')} đ` }) : isCashPaid ? t('staffPos.receipt.paidBoxSubPrintCash') : t('staffPos.receipt.paidBoxSubPrint'))}</span>
                </div>
                `}

                <div class="divider-dash"></div>

                <div class="text-center footer-note">
                    <strong>${escHtml(t('staffPos.receipt.thankYou'))}</strong><br>
                    <span style="font-size: 10px;">${escHtml(t('staffPos.receipt.poweredBy'))}</span>
                </div>
            </body>
            </html>
        `);

        printWindow.document.close();
        printWindow.focus();

        setTimeout(() => {
            printWindow.print();
        }, 600);
    };

    return (
        <Dialog open={open} onOpenChange={(val) => !val && onClose()}>
            <DialogContent className="max-w-md w-[95vw] sm:w-full p-3.5 sm:p-6 overflow-hidden max-h-[92vh] flex flex-col">
                <DialogHeader className="pb-2 border-b border-border/80 flex flex-row items-center justify-between">
                    <div>
                        <DialogTitle className="text-base sm:text-lg font-black flex items-center gap-2 text-foreground">
                            <span className="p-1.5 rounded-lg bg-orange-500/10 text-orange-600">
                                <Printer className="h-5 w-5" />
                            </span>
                            {t('staffPos.receipt.modalTitle')}
                        </DialogTitle>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            {t('staffPos.receipt.modalSubtitle')}
                        </p>
                    </div>
                </DialogHeader>

                {/* Banner thông báo khi vừa thanh toán xong (phân biệt SePay vs Tiền mặt) */}
                {justPaidVia && (
                    <div className="bg-green-500/15 border border-green-500/30 text-green-700 dark:text-green-400 p-2.5 rounded-xl text-xs font-bold flex items-center gap-2 animate-bounce my-1">
                        <Sparkles className="h-4 w-4 shrink-0 text-green-600" />
                        <span>
                            {justPaidVia === 'cash'
                                ? t('staffPos.receipt.cashPaidBanner')
                                : t('staffPos.receipt.autoPaidBanner')}
                        </span>
                    </div>
                )}

                {/* Khối giấy in nhiệt cuộn K80 */}
                <div className="flex-1 overflow-y-auto py-2 px-1">
                    <div className="bg-white text-zinc-900 rounded-xl p-4 sm:p-5 shadow-inner border border-zinc-300 font-mono text-xs relative overflow-hidden">
                        {/* Viền răng cưa đầu phiếu */}
                        <div className="text-center text-zinc-400 text-[10px] select-none tracking-widest mb-2">
                            - - - - - - - - - - - - - - - - - - - - - - - - - - -
                        </div>

                        {/* Header nhà hàng */}
                        <div className="text-center space-y-0.5">
                            <div className="text-2xl">🍽️</div>
                            <div className="font-black text-sm tracking-wide text-zinc-950">
                                {t('staffPos.receipt.restaurantBrand')}
                            </div>
                            <div className="text-[11px] font-semibold text-zinc-700">
                                {t('staffPos.receipt.restaurantTagline')}
                            </div>
                            <div className="text-[10px] text-zinc-500">
                                {t('staffPos.receipt.restaurantAddress')}
                            </div>
                            <div className="text-[10px] text-zinc-500">
                                {t('staffPos.receipt.restaurantContactPreview')}
                            </div>
                        </div>

                        {/* Tiêu đề hóa đơn */}
                        <div className="border-t border-dashed border-zinc-400 my-3 pt-2 text-center">
                            <div className="font-black text-xs sm:text-sm uppercase tracking-wider text-zinc-950">
                                {t('staffPos.receipt.billTitle')}
                            </div>
                            <div className="text-[10px] text-zinc-500">
                                {t('staffPos.receipt.billSubtitle')}
                            </div>
                        </div>

                        {/* Thông tin hóa đơn */}
                        <div className="space-y-1 text-[11px] border-b border-dashed border-zinc-400 pb-2.5 mb-2.5">
                            <div className="flex justify-between">
                                <span className="text-zinc-600">{t('staffPos.receipt.orderNumberLabel')}</span>
                                <span className="font-bold text-zinc-950">{displayOrderId}</span>
                            </div>
                            {order.tableNumber && (
                                <div className="flex justify-between items-center">
                                    <span className="text-zinc-600">{t('staffPos.receipt.tableLabel')}</span>
                                    <span className="font-extrabold bg-orange-100 text-orange-700 px-2 py-0.5 rounded text-xs">
                                        {t('staffPos.receipt.tableValue', { table: order.tableNumber })}
                                    </span>
                                </div>
                            )}
                            <div className="flex justify-between">
                                <span className="text-zinc-600">{t('staffPos.receipt.timeInLabel')}</span>
                                <span className="font-medium text-zinc-800">{formattedTimeIn}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-zinc-600 font-semibold text-zinc-800">{t('staffPos.receipt.timeOutLabel')}</span>
                                <span className="font-bold text-zinc-950">{formattedTimeOut}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-zinc-600">{t('staffPos.receipt.cashierLabel')}</span>
                                <span>{displayCashierName}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-zinc-600">{t('staffPos.receipt.customerLabel')}</span>
                                <span className="font-medium text-zinc-900">
                                    {customerName} {customerPhone ? `(${customerPhone})` : ''}
                                </span>
                            </div>
                        </div>

                        {/* Bảng danh sách tất cả các món */}
                        <div className="mb-3">
                            <div className="grid grid-cols-12 font-bold text-[11px] pb-1.5 border-b border-dashed border-zinc-400 text-zinc-700">
                                <div className="col-span-1">#</div>
                                <div className="col-span-5">{t('staffPos.receipt.colName')}</div>
                                <div className="col-span-2 text-center">{t('staffPos.receipt.colQty')}</div>
                                <div className="col-span-2 text-right">{t('staffPos.receipt.colPrice')}</div>
                                <div className="col-span-2 text-right">{t('staffPos.receipt.colAmount')}</div>
                            </div>
                            <div className="divide-y divide-zinc-200">
                                {(order.items || []).map((it, idx) => (
                                    <div key={idx} className="grid grid-cols-12 py-1.5 text-[11px] items-center">
                                        <div className="col-span-1 text-zinc-500">{idx + 1}</div>
                                        <div className="col-span-5 font-semibold text-zinc-900 pr-1 leading-snug">
                                            {getItemName(it)}
                                        </div>
                                        <div className="col-span-2 text-center font-bold text-zinc-800">
                                            {it.quantity}
                                        </div>
                                        <div className="col-span-2 text-right text-zinc-600 text-[10px]">
                                            {((it.price || Math.round((it.totalAmt || 0) / it.quantity)) / 1000).toLocaleString('vi-VN')}k
                                        </div>
                                        <div className="col-span-2 text-right font-bold text-zinc-950">
                                            {((it.totalAmt || (it.price * it.quantity)) / 1000).toLocaleString('vi-VN')}k
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Tổng kết tiền & VAT */}
                        <div className="border-t border-dashed border-zinc-400 pt-2 space-y-1 text-[11px]">
                            <div className="flex justify-between text-zinc-700">
                                <span>{t('staffPos.receipt.subtotalPreview', { count: order.items?.length || 0 })}</span>
                                <span className="font-medium">{DisplayPriceInVND(subTotal)}</span>
                            </div>
                            {discount > 0 && (
                                <div className="flex justify-between text-rose-600">
                                    <span>{t('staffPos.receipt.discountPreview')}</span>
                                    <span>-{DisplayPriceInVND(discount)}</span>
                                </div>
                            )}
                            {depositAmt > 0 && (
                                <div className="flex justify-between text-emerald-700 font-medium">
                                    <span>{t('staffPos.receipt.depositLabel')}</span>
                                    <span>-{DisplayPriceInVND(depositAmt)}</span>
                                </div>
                            )}
                            {vatAmt > 0 && (
                                <div className="flex justify-between text-amber-700 font-medium">
                                    <span>{t('staffPos.receipt.vatLabel')}</span>
                                    <span>+{DisplayPriceInVND(vatAmt)}</span>
                                </div>
                            )}

                            <div className="border-t-2 border-zinc-900 my-1.5 pt-1.5 flex justify-between items-baseline">
                                <span className="font-extrabold text-xs sm:text-sm text-zinc-950">
                                    {t('staffPos.receipt.totalPreview')}
                                </span>
                                <span className="font-black text-sm sm:text-base text-orange-600 tabular-nums">
                                    {DisplayPriceInVND(totalWithVAT)}
                                </span>
                            </div>
                            <div className="text-[10px] text-zinc-500 italic text-right">
                                ({amountInWords})
                            </div>
                            {depositSurplus > 0 && (
                                <div className="mt-2 px-2.5 py-2 rounded-lg bg-sky-50 border border-sky-200 flex justify-between items-center text-sky-800">
                                    <span className="font-bold text-[11px]">
                                        {t('staffPos.receipt.depositSurplusLabel')}
                                    </span>
                                    <span className="font-black text-xs sm:text-sm text-sky-700 tabular-nums">
                                        {DisplayPriceInVND(depositSurplus)}
                                    </span>
                                </div>
                            )}
                        </div>

                        {/* Trạng thái thanh toán - Tự động cập nhật */}
                        <div className={`mt-3 py-2 px-3 rounded-xl flex items-center justify-between gap-2 text-xs transition-all ${
                            isPaid 
                                ? 'bg-green-100 text-green-800 border border-green-300' 
                                : depositSurplus > 0
                                ? 'bg-sky-50 text-sky-900 border border-sky-200'
                                : 'bg-zinc-100 text-zinc-700 border border-zinc-200'
                        }`}>
                            <span className="font-semibold shrink-0">{t('staffPos.receipt.statusOrderLabel')}</span>
                            <span className={`font-bold inline-flex items-center gap-1.5 text-right ${
                                isPaid ? 'text-green-700' : depositSurplus > 0 ? 'text-sky-700' : 'text-amber-700'
                            }`}>
                                {isPaid ? (
                                    <>
                                        <CheckCircle2 size={15} className="text-green-600 shrink-0" />
                                        <span>
                                            {depositSurplus > 0
                                                ? t('staffPos.receipt.statusPaidRefundSurplus')
                                                : isCashPaid
                                                ? t('staffPos.receipt.statusPaidCash')
                                                : t('staffPos.receipt.statusPaid')}
                                        </span>
                                    </>
                                ) : depositSurplus > 0 ? (
                                    <>
                                        <Banknote size={15} className="text-sky-600 shrink-0" />
                                        <span>{t('staffPos.receipt.statusWaitingRefundSurplus')}</span>
                                    </>
                                ) : totalWithVAT <= 0 ? (
                                    <>
                                        <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                                        <span>{t('staffPos.receipt.statusWaitingCloseZero')}</span>
                                    </>
                                ) : (
                                    <>
                                        <Clock size={14} className="text-amber-600 shrink-0" />
                                        <span>{t('staffPos.receipt.statusWaitingQr')}</span>
                                    </>
                                )}
                            </span>
                        </div>

                        {/* Khối thanh toán / hoàn cọc thừa */}
                        {!isPaid ? (
                            depositSurplus > 0 ? (
                                <div className="mt-3 p-3.5 bg-sky-50 border border-sky-200 rounded-xl text-center space-y-1.5">
                                    <div className="text-xs font-extrabold text-sky-800 flex items-center justify-center gap-1.5">
                                        <Banknote className="w-4 h-4 text-sky-600 shrink-0" />
                                        <span>{t('staffPos.receipt.surplusBoxTitle')}</span>
                                    </div>
                                    <div className="text-lg font-black text-sky-700 tabular-nums">
                                        {DisplayPriceInVND(depositSurplus)}
                                    </div>
                                    <p className="text-[11px] text-sky-800/90 leading-relaxed font-sans">
                                        {t('staffPos.receipt.surplusBoxDesc', {
                                            deposit: DisplayPriceInVND(depositAmt),
                                            bill: DisplayPriceInVND(billAfterDiscount),
                                            surplus: DisplayPriceInVND(depositSurplus),
                                        })}
                                    </p>
                                </div>
                            ) : totalWithVAT <= 0 ? (
                                <div className="mt-3 p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-center space-y-1">
                                    <div className="text-xs font-extrabold text-emerald-800 flex items-center justify-center gap-1.5">
                                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                        <span>{t('staffPos.receipt.zeroBoxTitle')}</span>
                                    </div>
                                    <p className="text-[11px] text-emerald-800/85 leading-relaxed font-sans">
                                        {t('staffPos.receipt.zeroBoxDesc')}
                                    </p>
                                </div>
                            ) : (
                                <div className="mt-3 p-3 bg-zinc-50 border border-zinc-200 rounded-xl text-center flex flex-col items-center">
                                    <div className="text-[11px] font-bold text-zinc-800 flex items-center justify-center gap-1.5 mb-1">
                                        <QrCode className="text-orange-600" /> {t('staffPos.receipt.qrTitlePreview')}
                                    </div>
                                    <div className="p-1.5 bg-white border border-zinc-300 rounded-lg shadow-xs my-1">
                                        <PaymentQrImage
                                            src={qrUrl}
                                            alt="VietQR SePay"
                                            className="w-36 h-36 object-contain"
                                            containerClassName="min-w-[144px] min-h-[144px]"
                                            configLoading={paymentConfigLoading}
                                            configError={paymentConfigError}
                                            onRetryConfig={reloadPaymentConfig}
                                            emptyMessage={t('staffPos.receipt.cannotGenerateQr')}
                                        />
                                    </div>
                                    <div className="text-[10px] text-zinc-600 space-y-0.5 mt-1 leading-tight">
                                        {paymentConfig && (
                                            <>
                                                <div>{t('staffPos.receipt.accountNoShort')} <strong className="text-zinc-900">{accountNumber}</strong> ({displayBankName})</div>
                                                <div>{t('staffPos.receipt.accountHolderLabel')} <strong className="text-zinc-900">{accountName}</strong></div>
                                            </>
                                        )}
                                        <div>{t('staffPos.receipt.transferContentPreview')} <strong className="text-orange-600 font-bold">{memo}</strong></div>
                                        <div className="text-[9.5px] text-zinc-500 mt-1 font-sans">
                                            {t('staffPos.receipt.autoConfirmHint')}
                                        </div>
                                    </div>
                                </div>
                            )
                        ) : (
                            <div className="mt-3 p-3.5 bg-green-50 border border-green-200 rounded-xl text-center text-green-800">
                                <div className="font-black text-xs flex items-center justify-center gap-1.5 text-green-700">
                                    <CheckCircle2 size={16} /> {t('staffPos.receipt.paidBoxTitlePreview')}
                                </div>
                                <p className="text-[10px] text-green-700 mt-1">
                                    {depositSurplus > 0
                                        ? t('staffPos.receipt.paidBoxSubPreviewSurplus', {
                                              surplus: DisplayPriceInVND(depositSurplus),
                                          })
                                        : isCashPaid
                                        ? t('staffPos.receipt.paidBoxSubPreviewCash')
                                        : t('staffPos.receipt.paidBoxSubPreview')}
                                </p>
                            </div>
                        )}

                        {/* Footer cảm ơn */}
                        <div className="text-center pt-3 text-[10px] text-zinc-500 space-y-0.5">
                            <div className="font-bold text-zinc-800">
                                {t('staffPos.receipt.thankYou')}
                            </div>
                            <div>{t('staffPos.receipt.poweredBy')}</div>
                        </div>

                        {/* Viền răng cưa đáy phiếu */}
                        <div className="text-center text-zinc-400 text-[10px] select-none tracking-widest mt-2">
                            - - - - - - - - - - - - - - - - - - - - - - - - - - -
                        </div>
                    </div>
                </div>

                {/* Dialog Footer Actions */}
                <div className="pt-3 border-t border-border flex flex-col gap-2">
                    <div className="text-[11px] text-muted-foreground flex items-center justify-between">
                        <span className="whitespace-nowrap">
                            {t('staffPos.receipt.paperSizePrefix')} <strong>{t('staffPos.receipt.paperSizeValue')}</strong>{vatAmt > 0 ? t('staffPos.receipt.vatIncludedShort') : t('staffPos.receipt.vatZeroShort')}
                        </span>
                    </div>
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full justify-end">
                        <Button
                            variant="outline"
                            onClick={onClose}
                            className="text-xs h-9 font-semibold flex-1 sm:flex-initial"
                        >
                            {t('staffPos.receipt.closeBtn')}
                        </Button>
                        {!isPaid && (
                            <Button
                                variant="outline"
                                onClick={handleConfirmCashPayment}
                                disabled={confirmingCash}
                                className={`text-xs h-9 font-bold flex items-center justify-center gap-1.5 flex-1 sm:flex-initial whitespace-nowrap cursor-pointer ${
                                    depositSurplus > 0
                                        ? 'border-sky-600/50 text-sky-700 dark:text-sky-400 hover:bg-sky-500/10'
                                        : 'border-green-600/50 text-green-700 dark:text-green-400 hover:bg-green-500/10'
                                }`}
                                title={
                                    depositSurplus > 0
                                        ? t('staffPos.receipt.refundSurplusTitle')
                                        : totalWithVAT <= 0
                                        ? t('staffPos.receipt.closeZeroOrderTitle')
                                        : t('staffPos.receipt.collectCashTitle')
                                }
                            >
                                {depositSurplus > 0 ? (
                                    <Banknote size={15} className="text-sky-600 shrink-0" />
                                ) : (
                                    <CheckCircle2 size={15} className="text-green-600 shrink-0" />
                                )}
                                <span className="tabular-nums">
                                    {confirmingCash
                                        ? t('staffPos.receipt.savingBtn')
                                        : depositSurplus > 0
                                        ? t('staffPos.receipt.refundSurplusBtn', {
                                              amount: DisplayPriceInVND(depositSurplus),
                                          })
                                        : totalWithVAT <= 0
                                        ? t('staffPos.receipt.closeZeroOrderBtn')
                                        : t('staffPos.receipt.collectCashBtn')}
                                </span>
                            </Button>
                        )}
                        <Button
                            onClick={handlePrintThermal}
                            className="text-xs h-9 bg-orange-600 hover:bg-orange-700 text-white font-bold flex items-center justify-center gap-1.5 shadow-md shadow-orange-600/20 w-full sm:w-auto whitespace-nowrap"
                        >
                            <Printer size={15} />
                            {t('staffPos.receipt.printReceiptBtn')}
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
