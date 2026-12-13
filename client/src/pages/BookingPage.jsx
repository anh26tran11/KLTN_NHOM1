import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate, useSearchParams } from 'react-router-dom';
import SummaryApi from '../common/SummaryApi';
import Axios from '../utils/Axios';
import AxiosToastError from '../utils/AxiosToastError';
import { useLanguage } from '../context/LanguageContext';
import BookingShareCard from '../components/BookingShareCard';
import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
    CardDescription,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@radix-ui/react-label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import Divider from '@/components/Divider';
import BookingDatePicker from '@/components/BookingDatePicker';
import { getSocket } from '../utils/socket';
import toast from 'react-hot-toast';
import PaymentQrImage from '../components/PaymentQrImage';
import {
    usePaymentConfig,
    formatBankDisplayName,
    buildVietQRUrl,
} from '../utils/paymentConfig';
import {
    QrCode,
    CheckCircle2,
    Clock,
    Copy,
    Mail,
    Sparkles,
    User,
    Phone,
    Users,
    CalendarDays,
    MapPin,
    Armchair,
    AlertCircle,
    AlertTriangle,
    ShieldCheck,
    MessageSquarePlus,
    Minus,
    Plus,
    UtensilsCrossed,
    ArrowRight,
    Loader2,
    Filter,
    Sun,
    Moon,
    RefreshCw,
    History,
    Check,
} from 'lucide-react';

const DEFAULT_TIME_SLOTS = [
    '10:00',
    '10:30',
    '11:00',
    '11:30',
    '12:00',
    '12:30',
    '13:00',
    '13:30',
    '17:00',
    '17:30',
    '18:00',
    '18:30',
    '19:00',
    '19:30',
    '20:00',
    '20:30',
    '21:00',
    '21:30',
];

const MIN_ADVANCE_MINUTES = 15;
const MAX_ADVANCE_DAYS = 60;
const GUEST_PRESETS = [2, 4, 6, 8, 10];

const SPECIAL_REQUEST_SUGGESTIONS = [
    'Cần ghế trẻ em',
    'Vị trí gần cửa sổ',
    'Không gian yên tĩnh',
    'Trang trí sinh nhật',
    'Dị ứng thực phẩm (ghi rõ)',
];

const parseTimeToMinutes = (timeStr = '00:00') => {
    const [h, m] = String(timeStr).split(':').map(Number);
    return (Number.isNaN(h) ? 0 : h) * 60 + (Number.isNaN(m) ? 0 : m);
};

const getVietnamNowParts = () => {
    const now = new Date();
    const vnStr = now.toLocaleString('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    });
    const [datePart, timePart = '00:00'] = vnStr.split(',').map((s) => s.trim());
    return {
        dateStr: datePart,
        minutes: parseTimeToMinutes(timePart),
    };
};

const addDaysToDateStr = (baseDateStr, daysOffset = 0) => {
    const [y, m, d] = String(baseDateStr).split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + daysOffset, 12, 0, 0));
    return dt.toISOString().slice(0, 10);
};

const getInitialDefaultBookingDate = () => {
    const { dateStr, minutes } = getVietnamNowParts();
    const lastSlotMins = parseTimeToMinutes(
        DEFAULT_TIME_SLOTS[DEFAULT_TIME_SLOTS.length - 1]
    );
    if (minutes + MIN_ADVANCE_MINUTES > lastSlotMins) {
        return addDaysToDateStr(dateStr, 1);
    }
    return dateStr;
};

const normalizeVNPhone = (raw = '') => {
    const cleaned = String(raw).trim().replace(/[\s.-]/g, '');
    if (cleaned.startsWith('+84')) return '0' + cleaned.slice(3);
    return cleaned;
};

const isValidVNPhone = (raw = '') => {
    const p = normalizeVNPhone(raw);
    return /^0(3|5|7|8|9)[0-9]{8}$/.test(p);
};

const isValidEmail = (raw = '') => {
    const e = String(raw).trim();
    if (!e) return false;
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
};

const formatCountdown = (seconds) => {
    const safe = Math.max(0, Math.floor(seconds));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

const BookingPage = () => {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const { t, language, localize } = useLanguage();
    const tRef = useRef(t);
    tRef.current = t;
    const user = useSelector((state) => state.user);
    const [aiPrefillNotice, setAiPrefillNotice] = useState(false);

    const [nowTick, setNowTick] = useState(() => getVietnamNowParts());

    useEffect(() => {
        const timer = setInterval(() => {
            setNowTick(getVietnamNowParts());
        }, 30000);
        return () => clearInterval(timer);
    }, []);

    const today = nowTick.dateStr;
    const tomorrow = useMemo(() => addDaysToDateStr(today, 1), [today]);
    const dayAfterTomorrow = useMemo(() => addDaysToDateStr(today, 2), [today]);
    const maxBookingDate = useMemo(
        () => addDaysToDateStr(today, MAX_ADVANCE_DAYS),
        [today]
    );

    const [initialDefaultDate] = useState(() => getInitialDefaultBookingDate());

    const [loading, setLoading] = useState(false);
    const [availableTables, setAvailableTables] = useState([]);
    const [loadingTables, setLoadingTables] = useState(false);

    // State cho danh sách giờ trống & bộ lọc giờ
    const [slotList, setSlotList] = useState([]);
    const [loadingSlots, setLoadingSlots] = useState(false);
    const [periodFilter, setPeriodFilter] = useState('all'); // 'all' | 'lunch' | 'dinner'
    const [onlyAvailableSlots, setOnlyAvailableSlots] = useState(false);
    const [locationFilter, setLocationFilter] = useState('ALL');

    // State sau khi tạo yêu cầu đặt bàn
    const [bookingSuccess, setBookingSuccess] = useState(false);
    const [bookingId, setBookingId] = useState('');
    const [createdBooking, setCreatedBooking] = useState(null);
    const [isDepositPaid, setIsDepositPaid] = useState(false);
    const [checkingDeposit, setCheckingDeposit] = useState(false);
    const [depositTimeLeft, setDepositTimeLeft] = useState(15 * 60);
    const [depositExpired, setDepositExpired] = useState(false);

    const [touched, setTouched] = useState({
        customerName: false,
        phone: false,
        email: false,
    });

    const [formData, setFormData] = useState({
        customerName: '',
        phone: '',
        email: '',
        numberOfGuests: '2',
        bookingDate: initialDefaultDate,
        bookingTime: '',
        tableId: '',
        specialRequests: '',
    });

    const autoSwitchedTodayRef = useRef(initialDefaultDate !== today);

    useEffect(() => {
        if (user?._id) {
            setFormData((prev) => ({
                ...prev,
                customerName: prev.customerName || user.name || '',
                email: prev.email || user.email || '',
                phone: prev.phone || user.mobile || '',
            }));
        }
    }, [user]);

    // Pre-fill guest count & menu note when navigated from AI Menu Planner (/booking?guests=...&note=...)
    useEffect(() => {
        const rawGuests = searchParams.get('guests');
        const rawNote = searchParams.get('note');
        if (!rawGuests && !rawNote) return;

        const updates = {};
        if (rawGuests) {
            const parsed = Number(rawGuests);
            if (Number.isInteger(parsed) && parsed >= 1) {
                updates.numberOfGuests = String(Math.min(10, Math.max(1, parsed)));
            }
        }
        if (rawNote && rawNote.trim()) {
            updates.specialRequests = rawNote.trim().slice(0, 600);
        }
        if (Object.keys(updates).length > 0) {
            setFormData((prev) => ({ ...prev, ...updates }));
            setAiPrefillNotice(true);
        }
    }, [searchParams]);

    // Kiểm tra hợp lệ thông tin liên hệ
    const isNameValid = formData.customerName.trim().length >= 2;
    const isPhoneValid = isValidVNPhone(formData.phone);
    const isEmailValid = isValidEmail(formData.email);
    const showNameError = touched.customerName && !isNameValid;
    const showPhoneError = touched.phone && !isPhoneValid;
    const showEmailError = touched.email && !isEmailValid;

    // Kiểm tra tính hợp lệ của số lượng khách
    const rawGuestsStr = String(formData.numberOfGuests ?? '').trim();
    const parsedGuests = rawGuestsStr !== '' ? Number(rawGuestsStr) : null;
    const isGuestsTooLow =
        parsedGuests !== null &&
        !Number.isNaN(parsedGuests) &&
        parsedGuests < 1;
    const isGuestsTooHigh =
        parsedGuests !== null &&
        !Number.isNaN(parsedGuests) &&
        parsedGuests > 10;
    const isGuestsNotInteger =
        parsedGuests !== null &&
        !Number.isNaN(parsedGuests) &&
        !isGuestsTooLow &&
        !isGuestsTooHigh &&
        !Number.isInteger(parsedGuests);
    const isGuestsInvalid =
        isGuestsTooLow || isGuestsTooHigh || isGuestsNotInteger;
    const isGuestsValid =
        parsedGuests !== null &&
        Number.isInteger(parsedGuests) &&
        parsedGuests >= 1 &&
        parsedGuests <= 10;

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData((prev) => ({
            ...prev,
            [name]: value,
        }));
    };

    const handleBlur = (field) => {
        setTouched((prev) => ({ ...prev, [field]: true }));
    };

    const handleSelectChange = (name, value) => {
        setFormData((prev) => ({
            ...prev,
            [name]: value,
            ...(name === 'bookingDate' ? { tableId: '' } : {}),
            ...(name === 'bookingTime' ? { tableId: '' } : {}),
        }));
        if (name === 'bookingTime' || name === 'bookingDate') {
            setLocationFilter('ALL');
        }
    };

    const handleStepGuests = (delta) => {
        const current =
            rawGuestsStr === '' || Number.isNaN(Number(rawGuestsStr))
                ? 0
                : Math.trunc(Number(rawGuestsStr));

        if (delta < 0) {
            if (current <= 1) return;
            const next = Math.max(1, Math.min(10, current - 1));
            setFormData((prev) => ({
                ...prev,
                numberOfGuests: String(next),
            }));
            return;
        }

        if (current >= 10) {
            toast.error(t('booking.maxGuestsErr'));
            return;
        }

        const next = current < 1 ? 1 : Math.min(10, current + 1);
        setFormData((prev) => ({
            ...prev,
            numberOfGuests: String(next),
        }));
    };

    const handleToggleSuggestion = (suggestion) => {
        setFormData((prev) => {
            const current = prev.specialRequests || '';
            if (current.includes(suggestion)) {
                const updated = current
                    .split(',')
                    .map((s) => s.trim())
                    .filter((s) => s && s !== suggestion)
                    .join(', ');
                return { ...prev, specialRequests: updated };
            }
            const nextText = current.trim()
                ? `${current.trim().replace(/,\s*$/, '')}, ${suggestion}`
                : suggestion;
            return { ...prev, specialRequests: nextText };
        });
    };

    // Fetch trạng thái còn bàn của toàn bộ khung giờ trong ngày
    const fetchAvailableSlots = useCallback(
        async (silent = false) => {
            if (!formData.bookingDate) {
                setSlotList([]);
                return;
            }

            try {
                if (!silent) setLoadingSlots(true);
                const res = await Axios({
                    ...SummaryApi.get_available_time_slots,
                    data: {
                        bookingDate: formData.bookingDate,
                        numberOfGuests: isGuestsValid ? parsedGuests : 1,
                    },
                });

                if (res.data?.success && res.data?.data?.slots) {
                    const fetchedSlots = res.data.data.slots;
                    setSlotList(fetchedSlots);

                    // Nếu khung giờ đang chọn không còn khả dụng (đã qua / sát giờ / hết bàn) thì tự bỏ chọn
                    if (formData.bookingTime) {
                        const matched = fetchedSlots.find(
                            (s) => s.time === formData.bookingTime
                        );
                        if (matched && !matched.isAvailable) {
                            setFormData((prev) => ({
                                ...prev,
                                bookingTime: '',
                                tableId: '',
                            }));
                            if (matched.status === 'full') {
                                toast.error(
                                    tRef.current('booking.slotFullErr', {
                                        time: matched.time,
                                        guests: isGuestsValid ? parsedGuests : 1,
                                    })
                                );
                            }
                        }
                    }
                }
            } catch (error) {
                console.error('Error fetching available slots:', error);
            } finally {
                if (!silent) setLoadingSlots(false);
            }
        },
        [formData.bookingDate, formData.bookingTime, isGuestsValid, parsedGuests]
    );

    useEffect(() => {
        fetchAvailableSlots(false);
    }, [fetchAvailableSlots]);

    // Fetch danh sách bàn trống cho khung giờ đã chọn
    const fetchAvailableTables = useCallback(
        async (silent = false) => {
            if (
                !formData.bookingDate ||
                !formData.bookingTime ||
                !isGuestsValid
            ) {
                setAvailableTables([]);
                return;
            }

            try {
                if (!silent) setLoadingTables(true);
                const response = await Axios({
                    ...SummaryApi.get_available_tables_for_booking,
                    data: {
                        bookingDate: formData.bookingDate,
                        bookingTime: formData.bookingTime,
                        numberOfGuests: parsedGuests,
                    },
                });

                if (response.data.success) {
                    const tables = response.data.data || [];
                    setAvailableTables(tables);
                    setFormData((prev) => {
                        if (
                            prev.tableId &&
                            !tables.some((tbl) => tbl._id === prev.tableId)
                        ) {
                            return { ...prev, tableId: '' };
                        }
                        return prev;
                    });
                }
            } catch (error) {
                if (!silent) AxiosToastError(error);
                setAvailableTables([]);
            } finally {
                if (!silent) setLoadingTables(false);
            }
        },
        [
            formData.bookingDate,
            formData.bookingTime,
            isGuestsValid,
            parsedGuests,
        ]
    );

    useEffect(() => {
        fetchAvailableTables(false);
    }, [fetchAvailableTables]);

    // Đồng bộ thời gian thực khi có khách khác vừa đặt hoặc hủy bàn
    useEffect(() => {
        if (bookingSuccess) return;
        const socket = getSocket();
        if (!socket.connected) socket.connect();

        const handleAvailabilityChanged = () => {
            fetchAvailableSlots(true);
            if (formData.bookingTime && isGuestsValid) {
                fetchAvailableTables(true);
            }
        };

        socket.on('booking:availability_changed', handleAvailabilityChanged);
        socket.on('booking:updated', handleAvailabilityChanged);

        return () => {
            socket.off(
                'booking:availability_changed',
                handleAvailabilityChanged
            );
            socket.off('booking:updated', handleAvailabilityChanged);
        };
    }, [
        bookingSuccess,
        fetchAvailableSlots,
        fetchAvailableTables,
        formData.bookingTime,
        isGuestsValid,
    ]);

    // Chuẩn hóa danh sách khung giờ để hiển thị ngay cả khi API đang tải lần đầu
    const normalizedSlots = useMemo(() => {
        if (slotList.length > 0) return slotList;
        const isPastDate = formData.bookingDate < today;
        const isToday = formData.bookingDate === today;

        return DEFAULT_TIME_SLOTS.map((time) => {
            const mins = parseTimeToMinutes(time);
            const period = mins < 15 * 60 ? 'lunch' : 'dinner';
            const isPast = isPastDate || (isToday && mins <= nowTick.minutes);
            const isTooSoon =
                !isPast &&
                isToday &&
                mins < nowTick.minutes + MIN_ADVANCE_MINUTES;
            return {
                time,
                period,
                isPast,
                isTooSoon,
                availableTables: null,
                totalMatchingTables: null,
                isAvailable: !isPast && !isTooSoon,
                status: isPast
                    ? 'past'
                    : isTooSoon
                    ? 'too_soon'
                    : 'available',
            };
        });
    }, [slotList, formData.bookingDate, today, nowTick.minutes]);

    const slotSummary = useMemo(() => {
        const openAll = normalizedSlots.filter((s) => s.isAvailable).length;
        const openLunch = normalizedSlots.filter(
            (s) => s.period === 'lunch' && s.isAvailable
        ).length;
        const openDinner = normalizedSlots.filter(
            (s) => s.period === 'dinner' && s.isAvailable
        ).length;
        return { openAll, openLunch, openDinner };
    }, [normalizedSlots]);

    const displayedSlots = useMemo(() => {
        return normalizedSlots.filter((s) => {
            if (periodFilter !== 'all' && s.period !== periodFilter) {
                return false;
            }
            if (onlyAvailableSlots && !s.isAvailable) {
                return false;
            }
            return true;
        });
    }, [normalizedSlots, periodFilter, onlyAvailableSlots]);

    const lunchSlots = useMemo(
        () => displayedSlots.filter((s) => s.period === 'lunch'),
        [displayedSlots]
    );
    const dinnerSlots = useMemo(
        () => displayedSlots.filter((s) => s.period === 'dinner'),
        [displayedSlots]
    );

    // Bộ lọc khu vực bàn ăn
    const tableLocations = useMemo(() => {
        const counts = new Map();
        availableTables.forEach((tbl) => {
            const rawLoc = (tbl.location || '').trim();
            const key = rawLoc || '__COMMON__';
            const label = rawLoc
                ? localize(tbl, 'location') || rawLoc
                : t('booking.commonArea');
            const prev = counts.get(key);
            counts.set(key, {
                key,
                label,
                count: (prev?.count || 0) + 1,
            });
        });
        return Array.from(counts.values());
    }, [availableTables, localize, t]);

    const filteredTables = useMemo(() => {
        if (locationFilter === 'ALL') return availableTables;
        return availableTables.filter((tbl) => {
            const key = (tbl.location || '').trim() || '__COMMON__';
            return key === locationFilter;
        });
    }, [availableTables, locationFilter]);

    const bestFitCapacity = useMemo(() => {
        if (!availableTables.length) return null;
        return availableTables[0]?.capacity ?? null;
    }, [availableTables]);

    const isMountedRef = useRef(true);
    const depositPaidHandledRef = useRef(false);

    const {
        config: paymentConfig,
        loading: paymentConfigLoading,
        error: paymentConfigError,
        reload: reloadPaymentConfig,
    } = usePaymentConfig({
        enabled: Boolean(bookingSuccess && !isDepositPaid && !depositExpired),
        initialConfig: createdBooking,
    });

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    useEffect(() => {
        depositPaidHandledRef.current = false;
    }, [createdBooking?._id]);

    // Kiểm tra trạng thái thanh toán cọc qua HTTP (dùng cho cả nút kiểm tra thủ công & polling dự phòng)
    const verifyDepositStatus = useCallback(
        async (silent = true, signal = undefined) => {
            if (!isMountedRef.current || !bookingSuccess || !createdBooking || isDepositPaid) return;
            const code =
                createdBooking.paymentCode || createdBooking.paymentIntentId;
            if (!code) return;

            try {
                if (!silent) setCheckingDeposit(true);
                const res = await Axios({
                    url: SummaryApi.get_payment_status.url.replace(
                        ':paymentId',
                        encodeURIComponent(code)
                    ),
                    method: SummaryApi.get_payment_status.method,
                    ...(signal ? { signal } : {}),
                });

                if (!isMountedRef.current) return;
                if (res.data?.success && res.data?.isPaid) {
                    if (depositPaidHandledRef.current) return;
                    depositPaidHandledRef.current = true;
                    try {
                        sessionStorage.removeItem(`restohub_booking_cancel_${code}`);
                    } catch {
                        // ignore storage errors
                    }
                    setIsDepositPaid(true);
                    setDepositExpired(false);
                    toast.success(tRef.current('booking.depositPaidToast'), {
                        duration: 7000,
                    });
                } else if (res.data?.success && res.data?.status === 'cancelled') {
                    try {
                        sessionStorage.removeItem(`restohub_booking_cancel_${code}`);
                    } catch {
                        // ignore storage errors
                    }
                    setDepositExpired(true);
                } else if (!silent) {
                    toast(tRef.current('booking.depositNotFoundToast'), {
                        icon: '⏳',
                    });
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
                if (!silent) {
                    toast.error(tRef.current('booking.depositCheckErr'));
                }
            } finally {
                if (!silent && isMountedRef.current) setCheckingDeposit(false);
            }
        },
        [bookingSuccess, createdBooking, isDepositPaid]
    );

    // Ưu tiên Socket.IO Realtime; chỉ bật polling dự phòng (5s) khi Socket disconnected hoặc chưa join room
    useEffect(() => {
        if (!bookingSuccess || !createdBooking || isDepositPaid || depositExpired) return;

        let active = true;
        let pollTimer = null;
        let joinGraceTimer = null;
        let pollAbortCtrl = null;
        let socketSubscribed = false;

        const stopPolling = () => {
            if (pollTimer) {
                clearInterval(pollTimer);
                pollTimer = null;
            }
        };

        const clearGraceTimer = () => {
            if (joinGraceTimer) {
                clearTimeout(joinGraceTimer);
                joinGraceTimer = null;
            }
        };

        const abortPendingPoll = () => {
            if (pollAbortCtrl) {
                pollAbortCtrl.abort();
                pollAbortCtrl = null;
            }
        };

        const pollDepositOnce = () => {
            if (!active) return;
            abortPendingPoll();
            const controller = new AbortController();
            pollAbortCtrl = controller;
            verifyDepositStatus(true, controller.signal).finally(() => {
                if (pollAbortCtrl === controller) pollAbortCtrl = null;
            });
        };

        const socket = getSocket();
        if (!socket.connected) socket.connect();

        const startFallbackPolling = () => {
            if (!active || pollTimer) return;
            pollTimer = setInterval(() => {
                if (!active) {
                    stopPolling();
                    return;
                }
                if (socket.connected && socketSubscribed) {
                    stopPolling();
                    return;
                }
                pollDepositOnce();
            }, 5000);
        };

        const code =
            createdBooking.paymentCode || createdBooking.paymentIntentId;
        const normalizedCode = code ? String(code).trim().toUpperCase() : '';
        const clearCancelToken = () => {
            if (!normalizedCode) return;
            try {
                sessionStorage.removeItem(`restohub_booking_cancel_${normalizedCode}`);
            } catch {
                // ignore storage errors
            }
        };

        const joinPaymentRoom = () => {
            if (!active || !normalizedCode) return;
            let storedCancelToken = createdBooking.cancelToken || '';
            if (!storedCancelToken) {
                try {
                    storedCancelToken =
                        sessionStorage.getItem(`restohub_booking_cancel_${normalizedCode}`) || '';
                } catch {
                    storedCancelToken = '';
                }
            }
            socket.emit('payment:join', {
                paymentCode: normalizedCode,
                ...(storedCancelToken ? { cancelToken: storedCancelToken } : {}),
            });
        };

        const handlePaymentJoined = (data) => {
            if (!active) return;
            if (String(data?.paymentCode || '').toUpperCase() !== normalizedCode) return;
            const wasPolling = Boolean(pollTimer);
            socketSubscribed = true;
            clearGraceTimer();
            stopPolling();
            if (wasPolling) {
                pollDepositOnce();
            }
        };

        const handleSocketFallback = () => {
            socketSubscribed = false;
            startFallbackPolling();
        };

        const handleBookingPaid = (data) => {
            if (!active || !isMountedRef.current || depositPaidHandledRef.current) return;
            const eventCode = String(
                data?.paymentIntentId || data?.paymentCode || data?.orderId || ''
            ).trim().toUpperCase();
            const isMatch =
                (createdBooking._id && data?._id === createdBooking._id) ||
                Boolean(normalizedCode && eventCode === normalizedCode);

            if (isMatch) {
                depositPaidHandledRef.current = true;
                active = false;
                stopPolling();
                clearGraceTimer();
                abortPendingPoll();
                clearCancelToken();
                setIsDepositPaid(true);
                setDepositExpired(false);
                toast.success(
                    tRef.current('bookingExt.depositPaidRealtimeToast'),
                    { duration: 8000 }
                );
            }
        };

        if (socket.connected) joinPaymentRoom();
        joinGraceTimer = setTimeout(() => {
            if (!socket.connected || !socketSubscribed) {
                startFallbackPolling();
            }
        }, 2500);

        socket.on('connect', joinPaymentRoom);
        socket.on('payment:joined', handlePaymentJoined);
        socket.on('payment:error', handleSocketFallback);
        socket.on('disconnect', handleSocketFallback);
        socket.on('connect_error', handleSocketFallback);
        socket.on('booking:deposit_paid', handleBookingPaid);
        socket.on('order:paid', handleBookingPaid);

        // Đếm ngược 15 phút từ thời điểm tạo yêu cầu giữ chỗ
        const expiryMs = createdBooking.expiresAt
            ? new Date(createdBooking.expiresAt).getTime()
            : new Date(createdBooking.createdAt || Date.now()).getTime() +
              15 * 60 * 1000;

        let countdownTimer = null;
        const updateCountdown = () => {
            if (!active || !isMountedRef.current) return;
            const remainSec = Math.max(
                0,
                Math.floor((expiryMs - Date.now()) / 1000)
            );
            setDepositTimeLeft(remainSec);
            if (remainSec <= 0) {
                active = false;
                stopPolling();
                clearGraceTimer();
                abortPendingPoll();
                if (countdownTimer) {
                    clearInterval(countdownTimer);
                    countdownTimer = null;
                }
                clearCancelToken();
                setDepositExpired(true);
            }
        };
        updateCountdown();
        if (active) {
            countdownTimer = setInterval(updateCountdown, 1000);
        }

        return () => {
            active = false;
            socketSubscribed = false;
            socket.off('connect', joinPaymentRoom);
            socket.off('payment:joined', handlePaymentJoined);
            socket.off('payment:error', handleSocketFallback);
            socket.off('disconnect', handleSocketFallback);
            socket.off('connect_error', handleSocketFallback);
            socket.off('booking:deposit_paid', handleBookingPaid);
            socket.off('order:paid', handleBookingPaid);
            stopPolling();
            clearGraceTimer();
            abortPendingPoll();
            if (countdownTimer) {
                clearInterval(countdownTimer);
                countdownTimer = null;
            }
        };
    }, [bookingSuccess, createdBooking, isDepositPaid, depositExpired, verifyDepositStatus]);

    const handleCopy = (text, msg) => {
        navigator.clipboard.writeText(text);
        toast.success(msg || t('common.copied'));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setTouched({
            customerName: true,
            phone: true,
            email: true,
        });

        if (!isNameValid) {
            toast.error(t('booking.nameErr'));
            document.getElementById('customerName')?.focus();
            return;
        }

        if (!isPhoneValid) {
            toast.error(t('bookingExt.submitPhoneErr'));
            document.getElementById('phone')?.focus();
            return;
        }

        if (!isEmailValid) {
            toast.error(t('booking.emailErr'));
            document.getElementById('email')?.focus();
            return;
        }

        if (rawGuestsStr === '') {
            toast.error(t('bookingExt.guestsRequiredErr'));
            document.getElementById('numberOfGuests')?.focus();
            return;
        }

        const guests = Number(rawGuestsStr);

        if (Number.isNaN(guests) || guests < 1) {
            toast.error(t('bookingExt.guestsMinErr'));
            document.getElementById('numberOfGuests')?.focus();
            return;
        }

        if (!Number.isInteger(guests)) {
            toast.error(t('bookingExt.guestsIntErr'));
            document.getElementById('numberOfGuests')?.focus();
            return;
        }

        if (guests > 10) {
            AxiosToastError({
                response: {
                    data: {
                        message: t('bookingExt.guestsMaxDetailErr'),
                    },
                },
            });
            document.getElementById('numberOfGuests')?.focus();
            return;
        }

        if (!formData.bookingDate || !formData.bookingTime) {
            toast.error(t('bookingExt.dateTimeRequiredErr'));
            return;
        }

        if (!formData.tableId) {
            toast.error(t('bookingExt.tableRequiredErr'));
            return;
        }

        try {
            setLoading(true);
            const response = await Axios({
                ...SummaryApi.create_booking,
                data: {
                    ...formData,
                    customerName: formData.customerName.trim(),
                    phone: normalizeVNPhone(formData.phone),
                    email: formData.email.trim().toLowerCase(),
                    numberOfGuests: guests,
                    createdBy: 'customer',
                },
            });

            if (response.data.success) {
                const booking = response.data.data;
                const bookingCode = (
                    booking?.paymentCode ||
                    booking?.paymentIntentId ||
                    ''
                )
                    .toString()
                    .trim()
                    .toUpperCase();
                if (booking?.cancelToken && bookingCode) {
                    try {
                        sessionStorage.setItem(
                            `restohub_booking_cancel_${bookingCode}`,
                            booking.cancelToken
                        );
                    } catch {
                        // ignore storage errors
                    }
                }
                setCreatedBooking(booking);
                setBookingId(booking._id);
                setIsDepositPaid(Boolean(booking.depositPaid));
                setDepositExpired(false);
                setDepositTimeLeft(15 * 60);
                setBookingSuccess(true);
                window.scrollTo({ top: 0, behavior: 'smooth' });
                toast.success(
                    language === 'en'
                        ? t('booking.successTitle')
                        : response.data.message || t('booking.successTitle')
                );

                setFormData((prev) => ({
                    customerName: user?.name || prev.customerName,
                    phone: user?.mobile || prev.phone,
                    email: user?.email || prev.email,
                    numberOfGuests: '2',
                    bookingDate: initialDefaultDate,
                    bookingTime: '',
                    tableId: '',
                    specialRequests: '',
                }));
                setAvailableTables([]);
            }
        } catch (error) {
            AxiosToastError(error);
            // Làm mới lại khung giờ và danh sách bàn nếu bàn vừa bị khách khác đặt mất
            fetchAvailableSlots(true);
            fetchAvailableTables(true);
        } finally {
            setLoading(false);
        }
    };

    const handleNewBooking = () => {
        setBookingSuccess(false);
        setBookingId('');
        setCreatedBooking(null);
        setIsDepositPaid(false);
        setDepositExpired(false);
        fetchAvailableSlots(false);
    };

    const selectedTableObj = useMemo(
        () => availableTables.find((tbl) => tbl._id === formData.tableId) || null,
        [availableTables, formData.tableId]
    );

    const formattedSelectedDate = useMemo(() => {
        if (!formData.bookingDate) return null;
        const [y, m, d] = formData.bookingDate.split('-');
        if (!y || !m || !d) return formData.bookingDate;
        if (language === 'en') {
            const dt = new Date(Number(y), Number(m) - 1, Number(d));
            return dt.toLocaleDateString('en-US', {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
            });
        }
        return `${d}/${m}/${y}`;
    }, [formData.bookingDate, language]);

    const step1Done = isNameValid && isPhoneValid && isEmailValid;
    const step2Done =
        isGuestsValid &&
        Boolean(formData.bookingDate) &&
        Boolean(formData.bookingTime) &&
        Boolean(formData.tableId);

    const missingFields = useMemo(() => {
        const list = [];
        if (!isNameValid) list.push(t('booking.fullName'));
        if (!isPhoneValid) list.push(t('booking.phone'));
        if (!isEmailValid) list.push(t('bookingExt.missingValidEmail'));
        if (!isGuestsValid) list.push(t('bookingExt.missingGuests'));
        if (!formData.bookingDate) list.push(t('booking.bookingDate'));
        if (!formData.bookingTime) list.push(t('bookingExt.missingTime'));
        if (!formData.tableId) list.push(t('bookingExt.missingTable'));
        return list;
    }, [
        isNameValid,
        isPhoneValid,
        isEmailValid,
        isGuestsValid,
        formData.bookingDate,
        formData.bookingTime,
        formData.tableId,
        t,
    ]);

    const renderSlotButton = (slot) => {
        const isSelected = formData.bookingTime === slot.time;
        const isDisabled = !slot.isAvailable;

        let subLabel = t('bookingExt.slotChecking');
        if (slot.status === 'past') subLabel = t('bookingExt.slotPast');
        else if (slot.status === 'too_soon') subLabel = t('bookingExt.slotTooSoon');
        else if (slot.status === 'full') subLabel = t('bookingExt.slotFull');
        else if (slot.availableTables !== null) {
            subLabel = t('bookingExt.slotLeft', {
                count: slot.availableTables,
            });
        } else {
            subLabel = t('bookingExt.slotAvailable');
        }

        let tooltip = t('bookingExt.slotTooltipBook', { time: slot.time });
        if (slot.status === 'past') {
            tooltip = t('bookingExt.slotTooltipPast');
        } else if (slot.status === 'too_soon') {
            tooltip = t('bookingExt.slotTooltipTooSoon', {
                minutes: MIN_ADVANCE_MINUTES,
            });
        } else if (slot.status === 'full') {
            tooltip = t('bookingExt.slotTooltipFull');
        }

        return (
            <button
                key={slot.time}
                type="button"
                disabled={isDisabled}
                onClick={() => handleSelectChange('bookingTime', slot.time)}
                title={tooltip}
                className={`h-14 px-2 rounded-xl border text-center flex flex-col items-center justify-center gap-0.5 transition-all select-none ${
                    isDisabled
                        ? slot.status === 'full'
                            ? 'border-rose-500/20 bg-rose-500/5 text-muted-foreground/55 cursor-not-allowed'
                            : 'border-border/40 bg-muted/25 text-muted-foreground/45 cursor-not-allowed'
                        : isSelected
                        ? 'border-orange-500 bg-gradient-to-r from-orange-600 to-amber-600 text-white shadow-sm ring-2 ring-orange-500/25 cursor-pointer'
                        : 'border-border/80 bg-background/60 text-foreground hover:border-orange-500/60 hover:bg-orange-500/5 cursor-pointer'
                }`}
            >
                <span
                    className={`text-xs sm:text-sm font-bold leading-tight ${
                        slot.status === 'past' ? 'line-through' : ''
                    }`}
                >
                    {slot.time}
                </span>
                <span
                    className={`text-[10px] font-semibold leading-tight flex items-center gap-1 ${
                        isSelected
                            ? 'text-white/95'
                            : slot.status === 'full'
                            ? 'text-rose-500/80'
                            : slot.status === 'limited'
                            ? 'text-amber-600 dark:text-amber-400'
                            : isDisabled
                            ? 'text-muted-foreground/50'
                            : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                >
                    {!isDisabled && !isSelected && (
                        <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                slot.status === 'limited'
                                    ? 'bg-amber-500'
                                    : 'bg-emerald-500'
                            }`}
                        />
                    )}
                    <span>{subLabel}</span>
                </span>
            </button>
        );
    };

    if (bookingSuccess) {
        const depositAmount = Number(createdBooking?.depositAmount || 500000);
        const transferAmount = Number(
            createdBooking?.transferAmount || depositAmount
        );
        const isTestAmount = transferAmount !== depositAmount;
        const displayBankName = paymentConfig
            ? formatBankDisplayName(paymentConfig.bankCode, paymentConfig.bankName)
            : '';
        const accountNumber = paymentConfig?.accountNumber || '';
        const accountName = paymentConfig?.accountName || '';
        const paymentCode =
            createdBooking?.paymentCode ||
            createdBooking?.paymentIntentId ||
            `RSH${bookingId.toString().slice(-6).toUpperCase()}`;
        const qrUrl = paymentConfig
            ? createdBooking?.qrUrl ||
              buildVietQRUrl(paymentConfig, transferAmount, paymentCode)
            : '';

        return (
            <section className="container mx-auto py-6 sm:py-10 px-4">
                <Card className="max-w-2xl mx-auto gap-0 p-0 border-2 border-orange-500/40 bg-card rounded-3xl shadow-2xl overflow-hidden">
                    <div className="h-1.5 w-full bg-gradient-to-r from-orange-500 via-amber-500 to-orange-600" />
                    <CardHeader className="text-center px-6 pt-7 pb-3">
                        <div className="w-16 h-16 rounded-2xl bg-orange-500/10 dark:bg-orange-400/10 border border-orange-500/20 flex items-center justify-center mx-auto mb-3 text-orange-600 dark:text-orange-400">
                            {isDepositPaid ? (
                                <CheckCircle2 className="w-9 h-9 text-emerald-500" />
                            ) : depositExpired ? (
                                <AlertTriangle className="w-8 h-8 text-rose-500" />
                            ) : (
                                <UtensilsCrossed className="w-8 h-8" />
                            )}
                        </div>
                        <CardTitle className="text-2xl sm:text-3xl text-orange-600 dark:text-orange-400 font-bold leading-snug">
                            {isDepositPaid
                                ? t('bookingExt.successPaidTitle')
                                : depositExpired
                                ? t('bookingExt.successExpiredTitle')
                                : t('bookingExt.successReceivedTitle')}
                        </CardTitle>
                        <CardDescription className="text-sm sm:text-base mt-2 max-w-lg mx-auto leading-relaxed">
                            {isDepositPaid
                                ? t('bookingExt.successPaidDesc')
                                : depositExpired
                                ? t('bookingExt.successExpiredDesc')
                                : t('bookingExt.successPendingDesc')}
                        </CardDescription>
                    </CardHeader>

                    <CardContent className="px-5 sm:px-6 pb-7 pt-3 space-y-5">
                        {/* Box mã đặt bàn */}
                        <div className="bg-orange-500/5 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-900/60 p-4 rounded-2xl text-center">
                            <span className="text-xs uppercase font-bold tracking-wider text-muted-foreground">
                                {t('bookingExt.yourBookingCode')}
                            </span>
                            <p className="text-xl sm:text-2xl font-mono font-black text-orange-600 dark:text-orange-400 mt-1">
                                #{bookingId.toString().slice(-6).toUpperCase()}
                            </p>
                            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
                                {t('bookingExt.timePrefix')}{' '}
                                <strong className="text-foreground">
                                    {createdBooking?.bookingTime}
                                </strong>{' '}
                                {t('bookingExt.dateConnector')}{' '}
                                <strong className="text-foreground">
                                    {createdBooking?.bookingDate
                                        ? new Date(
                                              createdBooking.bookingDate
                                          ).toLocaleDateString(
                                              language === 'en'
                                                  ? 'en-US'
                                                  : 'vi-VN',
                                              {
                                                  timeZone: 'Asia/Ho_Chi_Minh',
                                                  ...(language === 'en'
                                                      ? {
                                                            year: 'numeric',
                                                            month: 'short',
                                                            day: 'numeric',
                                                        }
                                                      : {}),
                                              }
                                          )
                                        : ''}
                                </strong>{' '}
                                •{' '}
                                <strong className="text-orange-600 dark:text-orange-400">
                                    {t('bookingExt.tableLabel', {
                                        number:
                                            createdBooking?.tableId
                                                ?.tableNumber ||
                                            createdBooking?.tableNumber ||
                                            '',
                                    })}
                                </strong>{' '}
                                ({createdBooking?.numberOfGuests}{' '}
                                {t('common.guests')})
                            </p>
                        </div>

                        {/* Box thanh toán SePay */}
                        {isDepositPaid ? (
                            <div className="bg-emerald-50 dark:bg-emerald-950/40 border-2 border-emerald-500/40 rounded-2xl p-6 text-center space-y-2">
                                <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-1" />
                                <h4 className="text-lg font-bold text-emerald-700 dark:text-emerald-400">
                                    {t('bookingExt.depositConfirmedHeading', {
                                        amount: depositAmount.toLocaleString(
                                            language === 'en'
                                                ? 'en-US'
                                                : 'vi-VN'
                                        ),
                                    })}
                                </h4>
                                <p className="text-xs sm:text-sm text-emerald-800 dark:text-emerald-300 leading-relaxed max-w-md mx-auto">
                                    {t('bookingExt.depositConfirmedDesc')}
                                </p>
                            </div>
                        ) : depositExpired ? (
                            <div className="bg-rose-500/10 border border-rose-500/35 rounded-2xl p-5 text-center space-y-2">
                                <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">
                                    {t('bookingExt.depositExpiredHeading')}
                                </p>
                                <p className="text-xs text-muted-foreground max-w-md mx-auto leading-relaxed">
                                    {t('bookingExt.depositExpiredDesc')}
                                </p>
                            </div>
                        ) : (
                            <div className="bg-white dark:bg-zinc-900 border-2 border-orange-500/30 rounded-2xl p-4 sm:p-5 shadow-lg space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 dark:border-zinc-800 pb-3">
                                    <div className="flex items-center gap-2">
                                        <QrCode className="w-5 h-5 text-orange-600 dark:text-orange-400 shrink-0" />
                                        <span className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                                            {t('bookingExt.vietqrDepositTitle')}
                                        </span>
                                    </div>
                                    <span className="text-xs bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 font-bold px-3 py-1 rounded-full inline-flex items-center gap-1.5">
                                        <Clock
                                            size={13}
                                            className="animate-pulse"
                                        />
                                        <span>
                                            {t('bookingExt.holdRemaining')}{' '}
                                            <strong className="font-mono">
                                                {formatCountdown(
                                                    depositTimeLeft
                                                )}
                                            </strong>
                                        </span>
                                    </span>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                                    {/* Ảnh QR */}
                                    <div className="flex flex-col items-center justify-center p-3 bg-white rounded-xl border border-zinc-200 shadow-xs">
                                        <PaymentQrImage
                                            src={qrUrl}
                                            alt={t('bookingExt.vietqrDepositAlt')}
                                            className="w-48 h-48 object-contain rounded-lg"
                                            containerClassName="min-w-[192px] min-h-[192px]"
                                            configLoading={paymentConfigLoading}
                                            configError={paymentConfigError}
                                            onRetryConfig={reloadPaymentConfig}
                                            emptyMessage={t('payment.qrEmptyConfig')}
                                        />
                                        <span className="text-[11px] text-zinc-500 mt-1.5 font-medium">
                                            {t('bookingExt.scanAnyBankApp')}
                                        </span>
                                    </div>

                                    {/* Chi tiết chuyển khoản */}
                                    <div className="space-y-2.5 text-xs">
                                        {paymentConfig ? (
                                            <>
                                                <div className="flex justify-between py-1 border-b border-zinc-100 dark:border-zinc-800">
                                                    <span className="text-muted-foreground">
                                                        {t('bookingExt.bankLabel')}
                                                    </span>
                                                    <strong className="text-zinc-900 dark:text-zinc-100">
                                                        {displayBankName}
                                                    </strong>
                                                </div>
                                                <div className="flex justify-between items-center py-1 border-b border-zinc-100 dark:border-zinc-800">
                                                    <span className="text-muted-foreground">
                                                        {t('bookingExt.accountNumberLabel')}
                                                    </span>
                                                    <div className="flex items-center gap-1">
                                                        <strong className="font-mono font-bold text-zinc-900 dark:text-zinc-100 text-sm">
                                                            {accountNumber}
                                                        </strong>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                handleCopy(
                                                                    accountNumber,
                                                                    t('bookingExt.copiedAccountNumber')
                                                                )
                                                            }
                                                            className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded text-muted-foreground hover:text-foreground cursor-pointer"
                                                            title={t('common.copy')}
                                                            aria-label={t('common.copy')}
                                                        >
                                                            <Copy size={13} />
                                                        </button>
                                                    </div>
                                                </div>
                                                <div className="flex justify-between py-1 border-b border-zinc-100 dark:border-zinc-800">
                                                    <span className="text-muted-foreground">
                                                        {t('bookingExt.accountNameLabel')}
                                                    </span>
                                                    <strong className="text-zinc-900 dark:text-zinc-100 uppercase">
                                                        {accountName}
                                                    </strong>
                                                </div>
                                            </>
                                        ) : (
                                            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300">
                                                {paymentConfigLoading
                                                    ? t('bookingExt.loadingBankConfig')
                                                    : paymentConfigError ||
                                                      t('bookingExt.missingBankConfig')}
                                            </div>
                                        )}
                                        <div className="flex justify-between items-center py-1 border-b border-zinc-100 dark:border-zinc-800">
                                            <span className="text-muted-foreground">
                                                {t('bookingExt.transferAmountLabel')}
                                            </span>
                                            <div className="flex items-center gap-1">
                                                <strong className="text-orange-600 dark:text-orange-400 font-bold text-sm">
                                                    {transferAmount.toLocaleString(
                                                        language === 'en'
                                                            ? 'en-US'
                                                            : 'vi-VN'
                                                    )}{' '}
                                                    {t('bookingExt.currencyUnit')}
                                                </strong>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        handleCopy(
                                                            String(
                                                                transferAmount
                                                            ),
                                                            t('bookingExt.copiedAmount')
                                                        )
                                                    }
                                                    className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded text-muted-foreground hover:text-foreground cursor-pointer"
                                                    title={t('common.copy')}
                                                    aria-label={t('common.copy')}
                                                >
                                                    <Copy size={13} />
                                                </button>
                                            </div>
                                        </div>
                                        {isTestAmount && (
                                            <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                                                {t('bookingExt.testModeNotice', {
                                                    transfer:
                                                        transferAmount.toLocaleString(
                                                            language === 'en'
                                                                ? 'en-US'
                                                                : 'vi-VN'
                                                        ),
                                                    deposit:
                                                        depositAmount.toLocaleString(
                                                            language === 'en'
                                                                ? 'en-US'
                                                                : 'vi-VN'
                                                        ),
                                                })}
                                            </p>
                                        )}
                                        <div className="flex justify-between items-center bg-orange-50 dark:bg-orange-950/40 p-2.5 rounded-xl border border-orange-200 dark:border-orange-900/60">
                                            <span className="text-orange-800 dark:text-orange-300 font-medium">
                                                {t('bookingExt.transferMemoLabel')}
                                            </span>
                                            <div className="flex items-center gap-1">
                                                <span className="font-mono font-bold text-orange-700 dark:text-orange-300 text-sm">
                                                    {paymentCode}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        handleCopy(
                                                            paymentCode,
                                                            t('bookingExt.copiedMemo')
                                                        )
                                                    }
                                                    className="p-1 hover:bg-orange-200 dark:hover:bg-orange-900 rounded text-orange-700 dark:text-orange-300 cursor-pointer"
                                                    title={t('common.copy')}
                                                    aria-label={t('common.copy')}
                                                >
                                                    <Copy size={13} />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-1">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={checkingDeposit}
                                        onClick={() =>
                                            verifyDepositStatus(false)
                                        }
                                        className="w-full h-10 rounded-xl border-orange-500/40 text-orange-600 dark:text-orange-400 hover:bg-orange-500/10 font-semibold text-xs sm:text-sm cursor-pointer"
                                    >
                                        {checkingDeposit ? (
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                        ) : (
                                            <RefreshCw className="w-4 h-4" />
                                        )}
                                        <span>
                                            {t('bookingExt.checkTransferBtn')}
                                        </span>
                                    </Button>
                                </div>

                                {createdBooking?.email && (
                                    <div className="bg-orange-50/70 dark:bg-orange-950/20 border border-orange-200/60 dark:border-orange-900/40 p-3 rounded-xl flex items-start gap-2.5 text-xs text-orange-900 dark:text-orange-200">
                                        <Mail className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0 mt-0.5" />
                                        <p className="leading-relaxed">
                                            <strong>
                                                {t('bookingExt.emailVietqrLead')}
                                            </strong>{' '}
                                            {t('bookingExt.emailVietqrMid')}{' '}
                                            <strong>
                                                {createdBooking.email}
                                            </strong>
                                            {t('bookingExt.emailVietqrTail')}
                                        </p>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Link theo dõi công khai cho người đi cùng (US25) */}
                        {createdBooking?.shareCode && !depositExpired && (
                            <BookingShareCard
                                booking={createdBooking}
                                onBookingUpdated={(updated) =>
                                    setCreatedBooking((prev) =>
                                        prev ? { ...prev, ...updated } : prev
                                    )
                                }
                            />
                        )}

                        <div className="flex flex-col sm:flex-row gap-3 justify-center pt-1">
                            {user?._id && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() =>
                                        navigate(
                                            '/dashboard/profile?tab=bookings'
                                        )
                                    }
                                    className="h-11 px-5 rounded-xl font-semibold cursor-pointer"
                                >
                                    <History className="w-4 h-4" />
                                    <span>{t('booking.viewHistory')}</span>
                                </Button>
                            )}
                            <Button
                                type="button"
                                onClick={handleNewBooking}
                                className="h-11 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 text-white font-bold px-6 rounded-xl shadow-sm cursor-pointer"
                            >
                                <span>{t('booking.bookAnother')}</span>
                                <ArrowRight className="w-4 h-4" />
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </section>
        );
    }

    return (
        <section className="container mx-auto py-5 sm:py-8 px-3 sm:px-4 max-w-6xl">
            {/* Hero Banner */}
            <div className="relative overflow-hidden rounded-3xl border border-orange-500/25 bg-gradient-to-br from-orange-500/12 via-amber-500/5 to-card p-5 sm:p-7 mb-6 shadow-sm">
                <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-orange-500/15 blur-3xl" />
                <div className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-amber-500/10 blur-3xl" />

                <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
                    <div className="space-y-2 max-w-xl">
                        <div className="inline-flex items-center gap-1.5 rounded-full border border-orange-500/30 bg-orange-500/10 px-3 py-1 text-xs font-semibold text-orange-600 dark:text-orange-400">
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>{t('bookingExt.heroBadge')}</span>
                        </div>
                        <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-highlight">
                            {t('booking.title')}
                        </h1>
                        <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                            {t('booking.subtitle')}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                        <div className="inline-flex items-center gap-2 rounded-2xl border border-border/70 bg-card/85 backdrop-blur-xs px-3.5 py-2 text-xs font-medium text-foreground shadow-2xs">
                            <Clock className="w-4 h-4 text-orange-500 shrink-0" />
                            <span>{t('bookingExt.hoursBadge')}</span>
                        </div>
                        <div className="inline-flex items-center gap-2 rounded-2xl border border-border/70 bg-card/85 backdrop-blur-xs px-3.5 py-2 text-xs font-medium text-foreground shadow-2xs">
                            <Users className="w-4 h-4 text-orange-500 shrink-0" />
                            <span>{t('bookingExt.guestsRangeBadge')}</span>
                        </div>
                        <div className="inline-flex items-center gap-2 rounded-2xl border border-border/70 bg-card/85 backdrop-blur-xs px-3.5 py-2 text-xs font-medium text-foreground shadow-2xs">
                            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                            <span>{t('bookingExt.instantHoldBadge')}</span>
                        </div>
                    </div>
                </div>

                {/* Thanh tiến trình 3 bước */}
                <div className="relative mt-5 pt-4 border-t border-border/50 grid grid-cols-3 gap-2 sm:gap-4">
                    {[
                        {
                            step: 1,
                            label: t('bookingExt.step1Label'),
                            shortLabel: t('bookingExt.step1Short'),
                            done: step1Done,
                            active: !step1Done,
                        },
                        {
                            step: 2,
                            label: t('bookingExt.step2Label'),
                            shortLabel: t('bookingExt.step2Short'),
                            done: step2Done,
                            active: step1Done && !step2Done,
                        },
                        {
                            step: 3,
                            label: t('bookingExt.step3Label'),
                            shortLabel: t('bookingExt.step3Short'),
                            done: false,
                            active: step1Done && step2Done,
                        },
                    ].map((item) => (
                        <div
                            key={item.step}
                            className={`flex items-center justify-center sm:justify-start gap-1 sm:gap-2.5 rounded-xl px-1.5 sm:px-2.5 py-2 border text-[11px] sm:text-xs transition-colors min-w-0 ${
                                item.done
                                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                    : item.active
                                    ? 'border-orange-500/40 bg-orange-500/10 text-orange-700 dark:text-orange-300'
                                    : 'border-border/60 bg-card/50 text-muted-foreground'
                            }`}
                        >
                            <span
                                className={`w-4 h-4 sm:w-5 sm:h-5 rounded-full text-[10px] sm:text-[11px] font-bold flex items-center justify-center shrink-0 ${
                                    item.done
                                        ? 'bg-emerald-500 text-white'
                                        : item.active
                                        ? 'bg-orange-500 text-white'
                                        : 'bg-muted text-muted-foreground'
                                }`}
                            >
                                {item.done ? (
                                    <Check className="w-3 h-3" />
                                ) : (
                                    item.step
                                )}
                            </span>
                            <span className="font-semibold truncate sm:hidden">
                                {item.shortLabel}
                            </span>
                            <span className="font-semibold truncate hidden sm:inline">
                                {item.label}
                            </span>
                        </div>
                    ))}
                </div>
            </div>

            {aiPrefillNotice && (
                <div className="mb-5 rounded-2xl border border-violet-500/35 bg-violet-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-violet-900 dark:text-violet-200">
                    <div className="flex items-center gap-2 min-w-0">
                        <Sparkles className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
                        <span className="font-medium">{t('booking.aiPrefillBanner')}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setAiPrefillNotice(false)}
                        aria-label={t('common.close')}
                        className="text-xs font-semibold opacity-75 hover:opacity-100 cursor-pointer shrink-0"
                    >
                        ✕
                    </button>
                </div>
            )}

            <form
                onSubmit={handleSubmit}
                noValidate
                className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
            >
                {/* Cột trái: Các bước điền thông tin */}
                <div className="lg:col-span-8 space-y-6">
                    {/* Bước 1: Thông tin khách hàng */}
                    <Card className="gap-0 p-0 border border-border/80 bg-card rounded-3xl shadow-xs overflow-hidden">
                        <CardHeader className="px-5 sm:px-6 pt-5 pb-4 border-b border-border/60 bg-muted/20">
                            <div className="flex items-center justify-between gap-3 flex-wrap">
                                <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-2xl bg-orange-500/15 border border-orange-500/25 flex items-center justify-center text-orange-600 dark:text-orange-400 shrink-0">
                                        <User className="w-5 h-5" />
                                    </div>
                                    <div>
                                        <CardTitle className="text-base sm:text-lg font-bold text-foreground">
                                            {t('booking.contactTitle')}
                                        </CardTitle>
                                        <CardDescription className="text-xs sm:text-sm mt-0.5">
                                            {t('bookingExt.contactDesc')}
                                        </CardDescription>
                                    </div>
                                </div>
                                {user?._id &&
                                    (isNameValid && isPhoneValid ? (
                                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-3 py-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                            {t('bookingExt.autofilledBadge')}
                                        </span>
                                    ) : (
                                        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 border border-amber-500/30 px-3 py-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                                            <AlertCircle className="w-3.5 h-3.5" />
                                            {t('bookingExt.addPhoneBadge')}
                                        </span>
                                    ))}
                            </div>
                        </CardHeader>

                        <CardContent className="px-5 sm:px-6 py-5 sm:py-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                                <div className="space-y-2">
                                    <Label
                                        htmlFor="customerName"
                                        className="text-sm font-semibold text-foreground inline-block"
                                    >
                                        {t('booking.fullName')}{' '}
                                        <span className="text-red-500">*</span>
                                    </Label>
                                    <div className="relative">
                                        <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                                        <Input
                                            type="text"
                                            id="customerName"
                                            name="customerName"
                                            value={formData.customerName}
                                            onChange={handleChange}
                                            onBlur={() =>
                                                handleBlur('customerName')
                                            }
                                            aria-invalid={showNameError}
                                            className="h-11 pl-10 rounded-xl bg-background/50"
                                            placeholder={t('booking.fullNamePlaceholder')}
                                            required
                                        />
                                    </div>
                                    {showNameError && (
                                        <p className="text-xs text-rose-500 font-medium">
                                            {t('booking.nameErr')}
                                        </p>
                                    )}
                                </div>

                                <div className="space-y-2">
                                    <Label
                                        htmlFor="phone"
                                        className="text-sm font-semibold text-foreground inline-block"
                                    >
                                        {t('booking.phone')}{' '}
                                        <span className="text-red-500">*</span>
                                    </Label>
                                    <div className="relative">
                                        <Phone className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                                        <Input
                                            type="tel"
                                            id="phone"
                                            name="phone"
                                            value={formData.phone}
                                            onChange={handleChange}
                                            onBlur={() => handleBlur('phone')}
                                            aria-invalid={showPhoneError}
                                            className="h-11 pl-10 rounded-xl bg-background/50"
                                            placeholder={t('booking.phonePlaceholder')}
                                            required
                                        />
                                    </div>
                                    {showPhoneError && (
                                        <p className="text-xs text-rose-500 font-medium">
                                            {t('booking.phoneErr')}
                                        </p>
                                    )}
                                </div>

                                <div className="space-y-2 md:col-span-2">
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <Label
                                            htmlFor="email"
                                            className="text-sm font-semibold text-foreground"
                                        >
                                            {t('booking.email')}{' '}
                                            <span className="text-red-500">*</span>
                                        </Label>
                                        <span className="text-[11px] text-muted-foreground">
                                            {t('bookingExt.emailHelper')}
                                        </span>
                                    </div>
                                    <div className="relative">
                                        <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                                        <Input
                                            type="email"
                                            id="email"
                                            name="email"
                                            value={formData.email}
                                            onChange={handleChange}
                                            onBlur={() => handleBlur('email')}
                                            aria-invalid={showEmailError}
                                            className="h-11 pl-10 rounded-xl bg-background/50"
                                            placeholder={t('booking.emailPlaceholder')}
                                            required
                                        />
                                    </div>
                                    {showEmailError && (
                                        <p className="text-xs text-rose-500 font-medium">
                                            {t('booking.emailErr')}
                                        </p>
                                    )}
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Bước 2: Thông tin đặt bàn */}
                    <Card className="gap-0 p-0 border border-border/80 bg-card rounded-3xl shadow-xs overflow-hidden">
                        <CardHeader className="px-5 sm:px-6 pt-5 pb-4 border-b border-border/60 bg-muted/20">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-2xl bg-orange-500/15 border border-orange-500/25 flex items-center justify-center text-orange-600 dark:text-orange-400 shrink-0">
                                    <CalendarDays className="w-5 h-5" />
                                </div>
                                <div>
                                    <CardTitle className="text-base sm:text-lg font-bold text-foreground">
                                        {t('booking.scheduleTitle')}
                                    </CardTitle>
                                    <CardDescription className="text-xs sm:text-sm mt-0.5">
                                        {t('bookingExt.scheduleDesc')}
                                    </CardDescription>
                                </div>
                            </div>
                        </CardHeader>

                        <CardContent className="px-5 sm:px-6 py-5 sm:py-6 space-y-6">
                            {/* Số người & Ngày đặt - Cân đối 2 cột đồng bộ chiều cao */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
                                {/* Số người */}
                                <div className="space-y-2.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <Label
                                            htmlFor="numberOfGuests"
                                            className="text-sm font-semibold text-foreground"
                                        >
                                            {t('booking.guestCount')}{' '}
                                            <span className="text-red-500">
                                                *
                                            </span>
                                        </Label>
                                        <span className="text-[11px] text-muted-foreground">
                                            {t('bookingExt.maxGuestsHint')}
                                        </span>
                                    </div>

                                    <div className="flex items-center gap-2">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="icon"
                                            disabled={
                                                rawGuestsStr === '' ||
                                                (parsedGuests !== null &&
                                                    parsedGuests <= 1)
                                            }
                                            onClick={() => handleStepGuests(-1)}
                                            aria-label={t('bookingExt.decreaseGuestsAria')}
                                            className="h-11 w-11 shrink-0 rounded-xl border-border/80 bg-background/50 hover:bg-muted cursor-pointer disabled:opacity-40"
                                        >
                                            <Minus className="w-4 h-4" />
                                        </Button>

                                        <div className="relative flex-1 min-w-0">
                                            <Users className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-orange-500" />
                                            <Input
                                                type="number"
                                                id="numberOfGuests"
                                                name="numberOfGuests"
                                                min="1"
                                                max="10"
                                                aria-invalid={isGuestsInvalid}
                                                value={formData.numberOfGuests}
                                                onChange={handleChange}
                                                className={`h-11 pl-10 pr-14 rounded-xl bg-background/50 font-bold text-sm no-spinner ${
                                                    isGuestsInvalid
                                                        ? 'border-red-500/80 focus-visible:border-red-500 focus-visible:ring-red-500/25'
                                                        : ''
                                                }`}
                                                placeholder="1 – 10"
                                                required
                                            />
                                            <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-medium">
                                                {t('common.guests')}
                                            </span>
                                        </div>

                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="icon"
                                            disabled={
                                                parsedGuests !== null &&
                                                parsedGuests >= 10
                                            }
                                            onClick={() => handleStepGuests(1)}
                                            aria-label={t('bookingExt.increaseGuestsAria')}
                                            className="h-11 w-11 shrink-0 rounded-xl border-border/80 bg-background/50 hover:bg-muted cursor-pointer disabled:opacity-40"
                                        >
                                            <Plus className="w-4 h-4" />
                                        </Button>
                                    </div>

                                    {/* Gợi ý chọn nhanh số khách - 1 hàng 5 ô đều nhau, không rớt dòng lệch bố cục */}
                                    <div className="grid grid-cols-5 gap-1.5">
                                        {GUEST_PRESETS.map((preset) => {
                                            const active =
                                                parsedGuests === preset &&
                                                !isGuestsInvalid;
                                            return (
                                                <button
                                                    key={preset}
                                                    type="button"
                                                    onClick={() =>
                                                        handleSelectChange(
                                                            'numberOfGuests',
                                                            String(preset)
                                                        )
                                                    }
                                                    className={`h-8 px-1 rounded-lg text-[11px] sm:text-xs font-semibold border transition-all cursor-pointer flex items-center justify-center whitespace-nowrap ${
                                                        active
                                                            ? 'bg-orange-500 text-white border-orange-500 shadow-xs'
                                                            : 'bg-background/60 text-muted-foreground border-border/70 hover:border-orange-500/50 hover:text-foreground'
                                                    }`}
                                                >
                                                    {t('bookingExt.guestPreset', {
                                                        count: preset,
                                                    })}
                                                </button>
                                            );
                                        })}
                                    </div>

                                    {isGuestsTooLow && (
                                        <div
                                            role="alert"
                                            className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400 font-medium"
                                        >
                                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
                                            <span>
                                                {t('bookingExt.guestsTooLowPre')}{' '}
                                                <strong>
                                                    {t('bookingExt.guestsTooLowBold')}
                                                </strong>
                                                .
                                            </span>
                                        </div>
                                    )}

                                    {isGuestsNotInteger && (
                                        <div
                                            role="alert"
                                            className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400 font-medium"
                                        >
                                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
                                            <span>
                                                {t('bookingExt.guestsNotIntHint')}
                                            </span>
                                        </div>
                                    )}

                                    {isGuestsTooHigh && (
                                        <div
                                            role="alert"
                                            className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300 font-medium"
                                        >
                                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                                            <span>
                                                {t('bookingExt.guestsTooHighPre')}{' '}
                                                <strong>
                                                    {t('bookingExt.guestsTooHighBold')}
                                                </strong>
                                                {t('bookingExt.guestsTooHighPost')}
                                            </span>
                                        </div>
                                    )}
                                </div>

                                {/* Ngày đặt */}
                                <div className="space-y-2.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <Label
                                            htmlFor="bookingDate"
                                            className="text-sm font-semibold text-foreground"
                                        >
                                            {t('booking.bookingDate')}{' '}
                                            <span className="text-red-500">
                                                *
                                            </span>
                                        </Label>
                                        <span className="text-[11px] text-muted-foreground">
                                            {t('bookingExt.maxAdvanceHint', {
                                                days: MAX_ADVANCE_DAYS,
                                            })}
                                        </span>
                                    </div>

                                    <BookingDatePicker
                                        id="bookingDate"
                                        value={formData.bookingDate}
                                        minDateStr={today}
                                        maxDateStr={maxBookingDate}
                                        onChange={(dateStr) =>
                                            handleSelectChange(
                                                'bookingDate',
                                                dateStr
                                            )
                                        }
                                    />

                                    {/* Gợi ý chọn nhanh ngày - 1 hàng 3 ô khớp đúng chiều cao h-8 */}
                                    <div className="grid grid-cols-3 gap-1.5">
                                        {[
                                            {
                                                label: t('booking.today'),
                                                value: today,
                                            },
                                            {
                                                label: t('booking.tomorrow'),
                                                value: tomorrow,
                                            },
                                            {
                                                label: t('booking.dayAfter'),
                                                value: dayAfterTomorrow,
                                            },
                                        ].map((d) => {
                                            const active =
                                                formData.bookingDate ===
                                                d.value;
                                            return (
                                                <button
                                                    key={d.value}
                                                    type="button"
                                                    onClick={() =>
                                                        handleSelectChange(
                                                            'bookingDate',
                                                            d.value
                                                        )
                                                    }
                                                    className={`h-8 px-1 rounded-lg text-[11px] sm:text-xs font-semibold border transition-all cursor-pointer flex items-center justify-center whitespace-nowrap ${
                                                        active
                                                            ? 'bg-orange-500 text-white border-orange-500 shadow-xs'
                                                            : 'bg-background/60 text-muted-foreground border-border/70 hover:border-orange-500/50 hover:text-foreground'
                                                    }`}
                                                >
                                                    {d.label}
                                                </button>
                                            );
                                        })}
                                    </div>

                                    {autoSwitchedTodayRef.current &&
                                        formData.bookingDate === tomorrow && (
                                            <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                                                {t('bookingExt.autoSwitchedTomorrow')}
                                            </p>
                                        )}
                                </div>
                            </div>

                            <Divider />

                            {/* Giờ đặt - Có bộ lọc ca phục vụ & lọc giờ trống theo thời gian thực */}
                            <div className="space-y-3.5">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                    <div>
                                        <Label className="text-sm font-semibold text-foreground flex items-center gap-2">
                                            <span>
                                                {t('booking.bookingTime')}{' '}
                                                <span className="text-red-500">
                                                    *
                                                </span>
                                            </span>
                                            {loadingSlots && (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-500" />
                                            )}
                                        </Label>
                                        <p className="text-xs text-muted-foreground mt-0.5">
                                            {t('bookingExt.slotDurationPre')}{' '}
                                            <strong className="text-orange-600 dark:text-orange-400">
                                                {slotSummary.openAll}
                                            </strong>{' '}
                                            {t('bookingExt.slotDurationPost')}
                                        </p>
                                    </div>

                                    {/* Thanh công cụ lọc khung giờ */}
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <div className="inline-flex items-center rounded-xl bg-muted/60 border border-border/70 p-0.5 text-xs">
                                            {[
                                                {
                                                    key: 'all',
                                                    label: t('booking.periodAll'),
                                                },
                                                {
                                                    key: 'lunch',
                                                    label: t(
                                                        'bookingExt.periodLunchCount',
                                                        {
                                                            count: slotSummary.openLunch,
                                                        }
                                                    ),
                                                },
                                                {
                                                    key: 'dinner',
                                                    label: t(
                                                        'bookingExt.periodDinnerCount',
                                                        {
                                                            count: slotSummary.openDinner,
                                                        }
                                                    ),
                                                },
                                            ].map((tab) => (
                                                <button
                                                    key={tab.key}
                                                    type="button"
                                                    onClick={() =>
                                                        setPeriodFilter(tab.key)
                                                    }
                                                    className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                                                        periodFilter === tab.key
                                                            ? 'bg-card text-foreground shadow-2xs'
                                                            : 'text-muted-foreground hover:text-foreground'
                                                    }`}
                                                >
                                                    {tab.label}
                                                </button>
                                            ))}
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() =>
                                                setOnlyAvailableSlots(
                                                    (prev) => !prev
                                                )
                                            }
                                            className={`h-8 px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                                                onlyAvailableSlots
                                                    ? 'border-orange-500 bg-orange-500/15 text-orange-600 dark:text-orange-400'
                                                    : 'border-border/80 bg-background/60 text-muted-foreground hover:text-foreground'
                                            }`}
                                        >
                                            <Filter className="w-3.5 h-3.5" />
                                            <span>{t('booking.onlyAvailable')}</span>
                                        </button>
                                    </div>
                                </div>

                                {displayedSlots.length === 0 ? (
                                    <div className="rounded-2xl border border-dashed border-border/80 bg-muted/20 p-5 text-center space-y-2">
                                        <Clock className="w-6 h-6 text-muted-foreground mx-auto" />
                                        <p className="text-sm font-semibold text-foreground">
                                            {t('bookingExt.noSlotsMatchFilter')}
                                        </p>
                                        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                                            {onlyAvailableSlots && (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() =>
                                                        setOnlyAvailableSlots(
                                                            false
                                                        )
                                                    }
                                                    className="h-8 rounded-lg text-xs cursor-pointer"
                                                >
                                                    {t('bookingExt.showAllSlotsBtn')}
                                                </Button>
                                            )}
                                            {formData.bookingDate === today && (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    onClick={() =>
                                                        handleSelectChange(
                                                            'bookingDate',
                                                            tomorrow
                                                        )
                                                    }
                                                    className="h-8 rounded-lg text-xs bg-orange-500 hover:bg-orange-600 text-white cursor-pointer"
                                                >
                                                    {t('bookingExt.switchToTomorrowBtn')}
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                ) : (
                                    <div className="space-y-4">
                                        {lunchSlots.length > 0 && (
                                            <div className="space-y-2">
                                                <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                                                    <Sun className="w-3.5 h-3.5 text-amber-500" />
                                                    <span>
                                                        {t('bookingExt.lunchShiftHeading')}
                                                    </span>
                                                </div>
                                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                                    {lunchSlots.map(
                                                        renderSlotButton
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        {dinnerSlots.length > 0 && (
                                            <div className="space-y-2">
                                                <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                                                    <Moon className="w-3.5 h-3.5 text-orange-500" />
                                                    <span>
                                                        {t('bookingExt.dinnerShiftHeading')}
                                                    </span>
                                                </div>
                                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                                                    {dinnerSlots.map(
                                                        renderSlotButton
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            <Divider />

                            {/* Chọn bàn - Thẻ bàn trực quan có lọc khu vực & gợi ý bàn phù hợp nhất */}
                            <div className="space-y-3.5">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <Label className="text-sm font-semibold text-foreground">
                                        {t('bookingExt.chooseTableLabel')}{' '}
                                        <span className="text-red-500">*</span>
                                    </Label>
                                    {formData.bookingDate &&
                                        formData.bookingTime &&
                                        isGuestsValid &&
                                        !loadingTables && (
                                            <span className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                                                {availableTables.length > 0
                                                    ? t(
                                                          'bookingExt.tablesAvailableForGuests',
                                                          {
                                                              count: availableTables.length,
                                                              guests: parsedGuests,
                                                          }
                                                      )
                                                    : t('bookingExt.noTablesSlot')}
                                            </span>
                                        )}
                                </div>

                                {!formData.bookingDate ||
                                !formData.bookingTime ||
                                !isGuestsValid ? (
                                    <div className="rounded-2xl border border-dashed border-border/90 bg-muted/20 p-6 text-center space-y-2">
                                        <div className="w-10 h-10 rounded-xl bg-muted/70 flex items-center justify-center mx-auto text-muted-foreground">
                                            <Armchair className="w-5 h-5" />
                                        </div>
                                        <p className="text-sm font-semibold text-foreground">
                                            {!formData.bookingTime
                                                ? t('bookingExt.pickTimeFirstTitle')
                                                : t('bookingExt.incompleteInfoTitle')}
                                        </p>
                                        <p className="text-xs text-muted-foreground max-w-md mx-auto">
                                            {isGuestsInvalid
                                                ? t('bookingExt.enterValidGuestsHint')
                                                : t('bookingExt.selectSlotToSeeTablesHint')}
                                        </p>
                                    </div>
                                ) : loadingTables ? (
                                    <div className="rounded-2xl border border-border/70 bg-muted/15 p-6 flex flex-col items-center justify-center gap-2.5 text-muted-foreground">
                                        <Loader2 className="w-6 h-6 animate-spin text-orange-500" />
                                        <span className="text-xs sm:text-sm font-medium">
                                            {t('bookingExt.checkingTables')}
                                        </span>
                                    </div>
                                ) : availableTables.length === 0 ? (
                                    <div className="rounded-2xl border border-red-500/35 bg-red-500/10 p-5 flex items-start gap-3 text-red-600 dark:text-red-400">
                                        <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                                        <div className="space-y-1 text-xs sm:text-sm">
                                            <p className="font-semibold">
                                                {t(
                                                    'bookingExt.noTablesForTimeHeading',
                                                    {
                                                        guests: parsedGuests,
                                                        time: formData.bookingTime,
                                                    }
                                                )}
                                            </p>
                                            <p className="opacity-90 text-xs">
                                                {t('bookingExt.noTablesForTimeSub')}
                                            </p>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {/* Bộ lọc khu vực bàn ăn nếu có từ 2 khu vực trở lên */}
                                        {tableLocations.length > 1 && (
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setLocationFilter('ALL')
                                                    }
                                                    className={`px-3 py-1 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                                                        locationFilter === 'ALL'
                                                            ? 'border-orange-500 bg-orange-500 text-white'
                                                            : 'border-border/70 bg-background/60 text-muted-foreground hover:text-foreground'
                                                    }`}
                                                >
                                                    {t('booking.allAreas')} (
                                                    {availableTables.length})
                                                </button>
                                                {tableLocations.map((loc) => (
                                                    <button
                                                        key={loc.key}
                                                        type="button"
                                                        onClick={() =>
                                                            setLocationFilter(
                                                                loc.key
                                                            )
                                                        }
                                                        className={`px-3 py-1 rounded-full text-xs font-semibold border transition-all cursor-pointer inline-flex items-center gap-1 ${
                                                            locationFilter ===
                                                            loc.key
                                                                ? 'border-orange-500 bg-orange-500 text-white'
                                                                : 'border-border/70 bg-background/60 text-muted-foreground hover:text-foreground'
                                                        }`}
                                                    >
                                                        <MapPin className="w-3 h-3" />
                                                        <span>
                                                            {loc.label} (
                                                            {loc.count})
                                                        </span>
                                                    </button>
                                                ))}
                                            </div>
                                        )}

                                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 max-h-80 overflow-y-auto p-1 custom-scrollbar">
                                            {filteredTables.map((table) => {
                                                const isSelected =
                                                    formData.tableId ===
                                                    table._id;
                                                const isBestFit =
                                                    bestFitCapacity !== null &&
                                                    table.capacity ===
                                                        bestFitCapacity;
                                                const tableDesc = localize(
                                                    table,
                                                    'description'
                                                );
                                                const tableLoc = localize(
                                                    table,
                                                    'location'
                                                );
                                                return (
                                                    <button
                                                        key={table._id}
                                                        type="button"
                                                        onClick={() =>
                                                            handleSelectChange(
                                                                'tableId',
                                                                table._id
                                                            )
                                                        }
                                                        className={`group text-left p-3.5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                                                            isSelected
                                                                ? 'border-orange-500 bg-orange-500/10 ring-2 ring-orange-500/25 shadow-xs'
                                                                : 'border-border/80 bg-background/50 hover:border-orange-500/50 hover:bg-muted/40'
                                                        }`}
                                                    >
                                                        <div className="flex items-start justify-between gap-2">
                                                            <div className="flex items-center gap-2 min-w-0">
                                                                <span
                                                                    className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-bold transition-colors shrink-0 ${
                                                                        isSelected
                                                                            ? 'bg-orange-500 text-white'
                                                                            : 'bg-muted text-foreground group-hover:bg-orange-500/15 group-hover:text-orange-500'
                                                                    }`}
                                                                >
                                                                    <Armchair className="w-4 h-4" />
                                                                </span>
                                                                <div className="min-w-0">
                                                                    <span className="font-bold text-sm text-foreground block truncate">
                                                                        {t(
                                                                            'bookingExt.tableLabel',
                                                                            {
                                                                                number: table.tableNumber,
                                                                            }
                                                                        )}
                                                                    </span>
                                                                    {isBestFit && (
                                                                        <span className="inline-block text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                                                            {t('bookingExt.bestFitBadge')}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                            {isSelected && (
                                                                <CheckCircle2 className="w-4 h-4 text-orange-500 shrink-0 mt-1" />
                                                            )}
                                                        </div>

                                                        {tableDesc && (
                                                            <p className="text-[11px] text-muted-foreground line-clamp-1">
                                                                {tableDesc}
                                                            </p>
                                                        )}

                                                        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground pt-2 border-t border-border/50">
                                                            <span className="inline-flex items-center gap-1 font-medium">
                                                                <Users className="w-3.5 h-3.5 text-orange-500/80" />
                                                                {t(
                                                                    'bookingExt.maxSeats',
                                                                    {
                                                                        count: table.capacity,
                                                                    }
                                                                )}
                                                            </span>
                                                            {tableLoc && (
                                                                <span className="inline-flex items-center gap-1 truncate max-w-[120px] font-medium text-foreground/85">
                                                                    <MapPin className="w-3 h-3 text-orange-500 shrink-0" />
                                                                    <span className="truncate">
                                                                        {tableLoc}
                                                                    </span>
                                                                </span>
                                                            )}
                                                        </div>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </CardContent>
                    </Card>

                    {/* Bước 3: Yêu cầu đặc biệt */}
                    <Card className="gap-0 p-0 border border-border/80 bg-card rounded-3xl shadow-xs overflow-hidden">
                        <CardHeader className="px-5 sm:px-6 pt-5 pb-4 border-b border-border/60 bg-muted/20">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-2xl bg-orange-500/15 border border-orange-500/25 flex items-center justify-center text-orange-600 dark:text-orange-400 shrink-0">
                                        <MessageSquarePlus className="w-5 h-5" />
                                    </div>
                                    <div>
                                        <CardTitle className="text-base sm:text-lg font-bold text-foreground">
                                            {t('booking.noteTitle')}
                                        </CardTitle>
                                        <CardDescription className="text-xs sm:text-sm mt-0.5">
                                            {t('bookingExt.noteDesc')}
                                        </CardDescription>
                                    </div>
                                </div>
                                <span className="text-xs text-muted-foreground font-medium px-2.5 py-1 rounded-full bg-background/60 border border-border/60">
                                    {t('bookingExt.optionalBadge')}
                                </span>
                            </div>
                        </CardHeader>

                        <CardContent className="px-5 sm:px-6 py-5 sm:py-6 space-y-3.5">
                            <div className="flex items-center gap-2 flex-wrap">
                                {(Array.isArray(t('booking.suggestions'))
                                    ? t('booking.suggestions')
                                    : SPECIAL_REQUEST_SUGGESTIONS
                                ).map((item) => {
                                    const active = (
                                        formData.specialRequests || ''
                                    ).includes(item);
                                    return (
                                        <button
                                            key={item}
                                            type="button"
                                            onClick={() =>
                                                handleToggleSuggestion(item)
                                            }
                                            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all cursor-pointer ${
                                                active
                                                    ? 'border-orange-500 bg-orange-500/15 text-orange-600 dark:text-orange-400 font-semibold'
                                                    : 'border-border/80 bg-background/50 text-muted-foreground hover:border-orange-500/50 hover:text-foreground'
                                            }`}
                                        >
                                            {active ? '✓ ' : '+ '}
                                            {item}
                                        </button>
                                    );
                                })}
                            </div>

                            <Textarea
                                id="specialRequests"
                                name="specialRequests"
                                value={formData.specialRequests}
                                onChange={handleChange}
                                rows={3}
                                className="resize-none rounded-2xl bg-background/50"
                                placeholder={t('booking.specialPlaceholder')}
                            />
                        </CardContent>
                    </Card>
                </div>

                {/* Cột phải: Tóm tắt phiếu đặt bàn & Đặt cọc */}
                <div className="lg:col-span-4 lg:sticky lg:top-24 space-y-5">
                    <Card className="gap-0 p-0 border border-border/80 bg-card rounded-3xl shadow-sm overflow-hidden">
                        <div className="h-1.5 w-full bg-gradient-to-r from-orange-500 via-amber-500 to-orange-600" />
                        <CardHeader className="px-5 sm:px-6 pt-5 pb-3">
                            <CardTitle className="text-lg font-bold text-foreground flex items-center gap-2">
                                <UtensilsCrossed className="w-5 h-5 text-orange-500 shrink-0" />
                                <span>{t('bookingExt.summaryTitle')}</span>
                            </CardTitle>
                            <CardDescription className="text-xs mt-0.5">
                                {t('bookingExt.summaryDesc')}
                            </CardDescription>
                        </CardHeader>

                        <CardContent className="px-5 sm:px-6 pb-6 pt-2 space-y-4">
                            <div className="rounded-2xl border border-border/70 bg-background/50 p-4 space-y-3 text-xs sm:text-sm">
                                <div className="flex items-start justify-between gap-3">
                                    <span className="text-muted-foreground shrink-0">
                                        {t('bookingExt.summaryCustomer')}
                                    </span>
                                    <span className="font-semibold text-foreground text-right break-words">
                                        {formData.customerName.trim() || (
                                            <span className="text-muted-foreground font-normal italic">
                                                {t('bookingExt.notEntered')}
                                            </span>
                                        )}
                                    </span>
                                </div>

                                <div className="flex items-center justify-between gap-3">
                                    <span className="text-muted-foreground shrink-0">
                                        {t('bookingExt.summaryPhone')}
                                    </span>
                                    <span
                                        className={`font-semibold text-right ${
                                            formData.phone.trim() &&
                                            !isPhoneValid
                                                ? 'text-rose-500'
                                                : 'text-foreground'
                                        }`}
                                    >
                                        {formData.phone.trim() ? (
                                            normalizeVNPhone(formData.phone)
                                        ) : (
                                            <span className="text-amber-600 dark:text-amber-400 font-medium italic">
                                                {t('bookingExt.phoneNeeded')}
                                            </span>
                                        )}
                                    </span>
                                </div>

                                <div className="border-t border-border/60 pt-3 flex items-center justify-between gap-3">
                                    <span className="text-muted-foreground shrink-0">
                                        {t('bookingExt.summaryGuests')}
                                    </span>
                                    {isGuestsValid ? (
                                        <span className="font-bold text-foreground">
                                            {t('bookingExt.guestPreset', {
                                                count: parsedGuests,
                                            })}
                                        </span>
                                    ) : isGuestsTooLow ? (
                                        <span className="font-semibold text-red-500 text-xs">
                                            {t('bookingExt.guestsInvalidLow')}
                                        </span>
                                    ) : isGuestsTooHigh ? (
                                        <span className="font-semibold text-amber-500 text-xs">
                                            {t('bookingExt.guestsInvalidHigh')}
                                        </span>
                                    ) : (
                                        <span className="text-muted-foreground italic">
                                            {t('bookingExt.notSelected')}
                                        </span>
                                    )}
                                </div>

                                <div className="flex items-center justify-between gap-3">
                                    <span className="text-muted-foreground shrink-0">
                                        {t('bookingExt.summaryDate')}
                                    </span>
                                    <span className="font-semibold text-foreground text-right">
                                        {formattedSelectedDate || (
                                            <span className="text-muted-foreground font-normal italic">
                                                {t('bookingExt.notSelected')}
                                            </span>
                                        )}
                                    </span>
                                </div>

                                <div className="flex items-center justify-between gap-3">
                                    <span className="text-muted-foreground shrink-0">
                                        {t('bookingExt.summaryTime')}
                                    </span>
                                    <span className="font-semibold text-foreground text-right">
                                        {formData.bookingTime ? (
                                            <span className="text-orange-600 dark:text-orange-400 font-bold">
                                                {formData.bookingTime}
                                            </span>
                                        ) : (
                                            <span className="text-muted-foreground font-normal italic">
                                                {t('bookingExt.timeNotSelected')}
                                            </span>
                                        )}
                                    </span>
                                </div>

                                <div className="flex items-start justify-between gap-3">
                                    <span className="text-muted-foreground shrink-0">
                                        {t('bookingExt.summaryTable')}
                                    </span>
                                    {selectedTableObj ? (
                                        <span className="font-bold text-orange-600 dark:text-orange-400 text-right">
                                            {t('bookingExt.tableLabel', {
                                                number: selectedTableObj.tableNumber,
                                            })}{' '}
                                            (
                                            {t('booking.seats', {
                                                count: selectedTableObj.capacity,
                                            })}
                                            {localize(
                                                selectedTableObj,
                                                'location'
                                            )
                                                ? ` • ${localize(
                                                      selectedTableObj,
                                                      'location'
                                                  )}`
                                                : ''}
                                            )
                                        </span>
                                    ) : (
                                        <span className="text-muted-foreground italic">
                                            {t('bookingExt.tableNotSelected')}
                                        </span>
                                    )}
                                </div>
                            </div>

                            {/* Gợi ý các thông tin còn thiếu trước khi bấm đặt */}
                            {missingFields.length > 0 && (
                                <div className="rounded-xl border border-border/70 bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground">
                                    <span className="font-semibold text-foreground">
                                        {t('bookingExt.missingPrefix')}{' '}
                                    </span>
                                    <span>{missingFields.join(' • ')}</span>
                                </div>
                            )}

                            {/* Chính sách đặt cọc 500.000đ */}
                            <div className="rounded-2xl border border-orange-500/30 bg-orange-500/10 dark:bg-orange-950/25 p-4 space-y-2.5 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-orange-700 dark:text-orange-300 flex items-center gap-1.5">
                                        <QrCode className="w-4 h-4 shrink-0" />
                                        {t('bookingExt.depositPolicyTitle')}
                                    </span>
                                    <span className="font-extrabold text-sm text-orange-600 dark:text-orange-400">
                                        {t('bookingExt.depositPolicyAmount')}
                                    </span>
                                </div>
                                <ul className="space-y-1.5 text-orange-950/90 dark:text-orange-200/90 leading-relaxed">
                                    <li className="flex items-start gap-1.5">
                                        <CheckCircle2 className="w-3.5 h-3.5 text-orange-500 shrink-0 mt-0.5" />
                                        <span>
                                            {t('bookingExt.depositPolicyItem1Pre')}{' '}
                                            <strong>VietQR SePay</strong>{' '}
                                            {t('bookingExt.depositPolicyItem1Post')}
                                        </span>
                                    </li>
                                    <li className="flex items-start gap-1.5">
                                        <CheckCircle2 className="w-3.5 h-3.5 text-orange-500 shrink-0 mt-0.5" />
                                        <span>
                                            <strong>
                                                {t('bookingExt.depositPolicyItem2Bold')}
                                            </strong>{' '}
                                            {t('bookingExt.depositPolicyItem2Post')}
                                        </span>
                                    </li>
                                    <li className="flex items-start gap-1.5">
                                        <Clock className="w-3.5 h-3.5 text-orange-500 shrink-0 mt-0.5" />
                                        <span>
                                            {t('bookingExt.depositPolicyItem3Pre')}{' '}
                                            <strong>
                                                {t('bookingExt.depositPolicyItem3Bold')}
                                            </strong>{' '}
                                            {t('bookingExt.depositPolicyItem3Post')}
                                        </span>
                                    </li>
                                </ul>
                            </div>

                            <Button
                                type="submit"
                                disabled={loading}
                                className="w-full h-12 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 text-white font-bold text-base rounded-2xl shadow-md hover:shadow-lg transition-all cursor-pointer"
                            >
                                {loading ? (
                                    <span className="inline-flex items-center gap-2">
                                        <Loader2 className="w-5 h-5 animate-spin" />
                                        <span>{t('booking.submitting')}</span>
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center gap-2">
                                        <span>{t('booking.submitBtn')}</span>
                                        <ArrowRight className="w-4 h-4" />
                                    </span>
                                )}
                            </Button>

                            <p className="text-[11px] text-center text-muted-foreground leading-relaxed">
                                {t('bookingExt.groupBookingFootnote')}
                            </p>
                        </CardContent>
                    </Card>
                </div>
            </form>
        </section>
    );
};

export default BookingPage;
