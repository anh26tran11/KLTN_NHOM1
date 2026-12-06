import { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { useSelector } from 'react-redux';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { getSocket } from '../utils/socket';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import { useLanguage } from '../context/LanguageContext';
import { translations } from '../i18n/translations';
import LanguageToggle from './LanguageToggle';
import {
    Bot,
    X,
    Send,
    Sparkles,
    ChevronLeft,
    ChevronRight,
    ArrowLeft,
    Headphones,
    UserCheck,
    Clock,
    AlertCircle,
    Star,
    UtensilsCrossed,
    ChefHat,
    Loader2,
    Check,
} from 'lucide-react';

const DIETARY_KEYS = [
    'vegetarian',
    'non_spicy',
    'no_seafood',
    'no_beef',
    'no_pork',
    'light_healthy',
];

const OCCASION_KEYS = [
    'family',
    'couple',
    'friends',
    'birthday',
    'business',
    'casual',
];

const BUDGET_PRESETS = [
    { labelKey: 'aiExt.budget300k', value: 300000 },
    { labelKey: 'aiExt.budget500k', value: 500000 },
    { labelKey: 'aiExt.budget800k', value: 800000 },
    { labelKey: 'aiExt.budget1_2m', value: 1200000 },
    { labelKey: 'aiExt.budget2m', value: 2000000 },
];

const SYSTEM_MESSAGE_KEYS = [
    'systemHandoffRequested',
    'systemSwitchedToAi',
    'systemManagerJoined',
    'systemManagerReturnedAi',
];

function resolveSystemMessage(text, t) {
    if (!text || typeof text !== 'string') return text;
    const trimmed = text.trim();
    const viAiExt = translations.vi?.aiExt;
    if (viAiExt) {
        const matched = SYSTEM_MESSAGE_KEYS.find((k) => viAiExt[k] === trimmed);
        if (matched) return t(`aiExt.${matched}`);
    }
    return text;
}

function normalizeManagerName(name, fallback = 'RestoHub') {
    if (!name || name === translations.vi?.ai?.managerTitle) {
        return fallback;
    }
    return name;
}

const GUEST_PRESETS = [2, 4, 6, 8];

const GUEST_STORAGE_KEY = 'restohub_chat_conv_guest';
const GUEST_TOKEN_KEY = 'restohub_chat_token_guest';
const USER_STORAGE_KEY_PREFIX = 'restohub_chat_conv_user_';

function getStorageKey(userId) {
    return userId ? `${USER_STORAGE_KEY_PREFIX}${userId}` : GUEST_STORAGE_KEY;
}

function formatChatText(text) {
    if (!text || typeof text !== 'string') return text;
    return text
        .replace(/^[ \t]{2,}\*[ \t]+/gm, '   🔸 ')
        .replace(/^[ \t]*\*[ \t]+/gm, '🔹 ')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/\*/g, '');
}

function formatVndCompact(value, fallbackLabel = '', lang = 'vi') {
    const num = Number(value || 0);
    if (!Number.isFinite(num) || num <= 0) return fallbackLabel;
    if (lang === 'en') {
        return `${Math.round(num).toLocaleString('en-US')} VND`;
    }
    return `${Math.round(num).toLocaleString('vi-VN')}đ`;
}

function ChatBubble({ msg, onSelectProduct, t, language, localize }) {
    const isUser = msg.role === 'user' || msg.senderRole === 'customer';
    const isAdmin = msg.senderRole === 'admin';
    const isSystem = msg.senderRole === 'system';
    const productSources =
        !isUser && !isAdmin && Array.isArray(msg.sources)
            ? msg.sources.filter((s) => s && s.type === 'product' && s.name && s.url)
            : [];
    const actionSources =
        !isUser && !isAdmin && Array.isArray(msg.sources)
            ? msg.sources.filter((s) => s && s.type === 'action' && s.label && s.url)
            : [];

    // 1. System Message
    if (isSystem) {
        return (
            <div className="flex justify-center my-3 px-2">
                <div className="bg-amber-50/95 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-200/90 dark:border-amber-800/80 text-xs px-3.5 py-2 rounded-2xl text-center shadow-xs flex items-center gap-2 max-w-[90%]">
                    <Clock size={14} className="text-amber-600 dark:text-amber-400 flex-shrink-0 animate-pulse" />
                    <span className="leading-relaxed font-medium">
                        {formatChatText(resolveSystemMessage(msg.text, t))}
                    </span>
                </div>
            </div>
        );
    }

    return (
        <div
            className={`flex gap-2.5 ${isUser ? 'flex-row-reverse' : 'flex-row'} items-end mb-3.5`}
        >
            {/* Avatar bên trái cho AI hoặc Quản lý */}
            {!isUser && (
                <div
                    className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center shadow-md ${
                        isAdmin
                            ? 'bg-gradient-to-br from-blue-600 via-indigo-600 to-blue-700 ring-2 ring-blue-300/50 dark:ring-blue-500/30'
                            : 'bg-gradient-to-br from-violet-600 to-indigo-700 ring-2 ring-violet-300/40 dark:ring-violet-500/30'
                    }`}
                >
                    {isAdmin ? (
                        <UserCheck size={15} className="text-white" />
                    ) : (
                        <Bot size={16} className="text-white" />
                    )}
                </div>
            )}

            {/* Cột nội dung tin nhắn + Product Cards (nếu có) */}
            <div className={`flex flex-col gap-2 max-w-[82%] min-w-0 ${isUser ? 'items-end' : 'items-start'}`}>
                {/* Bubble nội dung tin nhắn */}
                <div
                    className={`max-w-full px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed transition-all ${
                        isUser
                            ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-white rounded-br-xs shadow-md shadow-orange-500/20'
                            : isAdmin
                              ? 'bg-blue-50/90 dark:bg-[#1a263c] text-blue-950 dark:text-blue-100 rounded-bl-xs border border-blue-200/80 dark:border-blue-800/70 shadow-md shadow-black/5 dark:shadow-black/20'
                              : 'bg-white dark:bg-[#202738] text-slate-800 dark:text-slate-100 rounded-bl-xs border border-stone-200/80 dark:border-slate-700/70 shadow-md shadow-black/5 dark:shadow-black/20'
                    }`}
                    style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
                >
                    {!isUser && (
                        <div className="flex items-center gap-1.5 mb-1 pb-1 border-b border-black/5 dark:border-white/5">
                            <span
                                className={`text-[10px] font-bold tracking-wider uppercase ${
                                    isAdmin
                                        ? 'text-blue-700 dark:text-blue-300'
                                        : 'text-amber-600 dark:text-amber-400'
                                }`}
                            >
                                {isAdmin
                                    ? `${t('ai.managerTitle')} • ${normalizeManagerName(msg.senderName, 'RestoHub')}`
                                    : t('ai.title')}
                            </span>
                        </div>
                    )}
                    <div className={isUser ? 'text-white' : ''}>{formatChatText(msg.text)}</div>
                </div>

                {/* Product Cards trực quan từ dữ liệu live MongoDB */}
                {productSources.length > 0 && (
                    <div className="w-full flex flex-col gap-1.5">
                        {productSources.map((item) => {
                            const itemName = localize?.(item, 'name') || item.name;
                            const itemCategory =
                                typeof item.category === 'object' && item.category !== null
                                    ? localize?.(item.category, 'name') || item.category.name
                                    : item.category;
                            return (
                            <button
                                key={item.id || item.url}
                                type="button"
                                onClick={() => onSelectProduct?.(item.url)}
                                className="w-full text-left flex items-center gap-2.5 p-2 rounded-xl bg-white dark:bg-[#202738] border border-stone-200/90 dark:border-slate-700/80 hover:border-orange-400 dark:hover:border-orange-500 shadow-xs hover:shadow-sm transition-all cursor-pointer active:scale-[0.99] group min-w-0"
                            >
                                {item.image ? (
                                    <img
                                        src={item.image}
                                        alt={itemName}
                                        loading="lazy"
                                        className="w-12 h-12 rounded-lg object-cover shrink-0 bg-stone-100 dark:bg-slate-800 border border-stone-200/60 dark:border-slate-700/60"
                                    />
                                ) : (
                                    <div className="w-12 h-12 rounded-lg shrink-0 bg-orange-50 dark:bg-orange-950/40 text-orange-500 flex items-center justify-center border border-orange-200/60 dark:border-orange-800/50">
                                        <UtensilsCrossed size={18} />
                                    </div>
                                )}
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 line-clamp-1 group-hover:text-orange-600 dark:group-hover:text-amber-400 transition-colors">
                                            {itemName}
                                        </p>
                                        {Number(item.quantity) > 1 && (
                                            <span className="shrink-0 text-[10px] font-bold px-1.5 py-0.2 rounded-md bg-violet-500/15 text-violet-700 dark:text-violet-300">
                                                {t('ai.qtyBadge', { qty: item.quantity })}
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 mt-0.5">
                                        <span className="text-xs font-bold text-orange-600 dark:text-amber-400">
                                            {formatVndCompact(item.finalPrice ?? item.price, t('common.contactPrice'), language)}
                                        </span>
                                        {item.discount > 0 && item.price > (item.finalPrice ?? item.price) && (
                                            <>
                                                <span className="text-[10px] text-slate-400 line-through">
                                                    {formatVndCompact(item.price, t('common.contactPrice'), language)}
                                                </span>
                                                <span className="text-[10px] font-semibold px-1 py-0.2 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400">
                                                    -{item.discount}%
                                                </span>
                                            </>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-2 mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                                        {itemCategory && <span className="truncate">{itemCategory}</span>}
                                        {item.reviewCount > 0 && (
                                            <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400 font-medium shrink-0">
                                                <Star size={10} className="fill-amber-400 text-amber-400" />
                                                {item.averageRating} ({item.reviewCount})
                                            </span>
                                        )}
                                    </div>
                                </div>
                                <ChevronRight
                                    size={15}
                                    className="shrink-0 text-slate-400 group-hover:text-orange-500 group-hover:translate-x-0.5 transition-all"
                                />
                            </button>
                            );
                        })}
                    </div>
                )}

                {/* Nút hành động nhanh dẫn tới các trang sẵn có (/booking, /dashboard/my-orders, /login) */}
                {actionSources.length > 0 && (
                    <div className="w-full flex flex-col gap-1.5">
                        {actionSources.map((act) => (
                            <button
                                key={act.id || act.url}
                                type="button"
                                onClick={() => onSelectProduct?.(act.url)}
                                className="w-full text-left flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-gradient-to-r from-orange-500/10 to-amber-500/10 hover:from-orange-500/20 hover:to-amber-500/20 border border-orange-300/70 dark:border-orange-500/40 text-orange-800 dark:text-amber-200 transition-all cursor-pointer active:scale-[0.99] group"
                            >
                                <div className="min-w-0">
                                    <p className="text-xs font-bold leading-snug truncate">{act.label}</p>
                                    {act.sublabel && (
                                        <p className="text-[10.5px] text-orange-700/80 dark:text-amber-300/80 truncate">
                                            {act.sublabel}
                                        </p>
                                    )}
                                </div>
                                <ChevronRight
                                    size={15}
                                    className="shrink-0 text-orange-600 dark:text-amber-400 group-hover:translate-x-0.5 transition-transform"
                                />
                            </button>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

function TypingIndicator({ isManager = false, managerName = '', t }) {
    return (
        <div className="flex gap-2.5 items-end mb-3.5">
            <div
                className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center shadow-md ${
                    isManager
                        ? 'bg-gradient-to-br from-blue-600 via-indigo-600 to-blue-700'
                        : 'bg-gradient-to-br from-violet-600 to-indigo-700'
                }`}
            >
                {isManager ? (
                    <UserCheck size={15} className="text-white" />
                ) : (
                    <Bot size={16} className="text-white" />
                )}
            </div>
            <div className="bg-white dark:bg-[#202738] border border-stone-200/80 dark:border-slate-700/70 px-4 py-2.5 rounded-2xl rounded-bl-xs shadow-md shadow-black/5 dark:shadow-black/20">
                <div className="flex items-center gap-2.5">
                    <span className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                        {isManager
                            ? t('ai.typingManager', { name: normalizeManagerName(managerName, '') }).replace(/\s+/g, ' ').trim()
                            : t('ai.typingAi')}
                    </span>
                    <div className="flex gap-1 items-center">
                        <span
                            className={`w-1.5 h-1.5 rounded-full animate-bounce ${
                                isManager ? 'bg-blue-500' : 'bg-orange-500'
                            }`}
                            style={{ animationDelay: '0ms' }}
                        />
                        <span
                            className={`w-1.5 h-1.5 rounded-full animate-bounce ${
                                isManager ? 'bg-blue-500' : 'bg-orange-500'
                            }`}
                            style={{ animationDelay: '150ms' }}
                        />
                        <span
                            className={`w-1.5 h-1.5 rounded-full animate-bounce ${
                                isManager ? 'bg-blue-500' : 'bg-orange-500'
                            }`}
                            style={{ animationDelay: '300ms' }}
                        />
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function AiChatBox() {
    const user = useSelector((state) => state.user);
    const location = useLocation();
    const navigate = useNavigate();
    const { t, language, localize } = useLanguage();
    const languageRef = useRef(language);
    languageRef.current = language;
    const tRef = useRef(t);
    tRef.current = t;

    const quickSuggestions = Array.isArray(t('ai.quickSuggestions'))
        ? t('ai.quickSuggestions')
        : [];

    const [isOpen, setIsOpen] = useState(false);
    const isFullScreenRoute = location.pathname === '/ai-chat';
    const isChatVisible = isFullScreenRoute || isOpen;
    const [unreadCount, setUnreadCount] = useState(0);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const [chatMode, setChatMode] = useState('ai'); // 'ai' | 'manager'
    const [managerName, setManagerName] = useState('');
    const [adminTyping, setAdminTyping] = useState(false);
    const [moderationNotice, setModerationNotice] = useState(null);

    // Feature 1: Quick-select AI Budget Menu / Party Planner state
    const [showPlanner, setShowPlanner] = useState(false);
    const [plannerGuests, setPlannerGuests] = useState('4');
    const [plannerBudget, setPlannerBudget] = useState('600000');
    const [plannerHardCap, setPlannerHardCap] = useState(true);
    const [plannerDietary, setPlannerDietary] = useState([]);
    const [plannerOccasion, setPlannerOccasion] = useState('family');
    const [plannerNote, setPlannerNote] = useState('');
    const [plannerError, setPlannerError] = useState('');
    const [planning, setPlanning] = useState(false);

    const [messages, setMessages] = useState([
        {
            role: 'bot',
            senderRole: 'ai',
            isWelcome: true,
            text: t('ai.welcome'),
        },
    ]);

    useEffect(() => {
        setMessages((prev) =>
            prev.length === 1 && prev[0]?.isWelcome
                ? [{ ...prev[0], text: t('ai.welcome') }]
                : prev
        );
    }, [language, t]);

    const isOpenRef = useRef(isChatVisible);
    isOpenRef.current = isChatVisible;

    const conversationIdRef = useRef(null);
    const clientTokenRef = useRef(null);
    const retryingJoinRef = useRef(false);
    const listenersRef = useRef(null);
    const sessionActiveRef = useRef(false);
    const isJoinedRef = useRef(false);
    const joinInFlightRef = useRef(false);
    const activeJoinKeyRef = useRef(null);
    const pendingMessagesRef = useRef([]);
    const messagesEndRef = useRef(null);
    const messagesContainerRef = useRef(null);
    const prevIsOpenRef = useRef(false);
    const instantScrollNextRef = useRef(false);
    const inputRef = useRef(null);
    const quickPromptsRef = useRef(null);
    const socketRef = useRef(null);
    const prevUserIdRef = useRef(null);

    const [canScrollLeft, setCanScrollLeft] = useState(false);
    const [canScrollRight, setCanScrollRight] = useState(true);

    const checkScroll = useCallback(() => {
        if (quickPromptsRef.current) {
            const { scrollLeft, scrollWidth, clientWidth } = quickPromptsRef.current;
            setCanScrollLeft(scrollLeft > 5);
            setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 5);
        }
    }, []);

    const scrollQuickPrompts = (direction) => {
        if (quickPromptsRef.current) {
            const scrollAmount = 180;
            quickPromptsRef.current.scrollBy({
                left: direction === 'left' ? -scrollAmount : scrollAmount,
                behavior: 'smooth',
            });
            setTimeout(checkScroll, 300);
        }
    };

    const handleQuickPromptsWheel = (e) => {
        if (quickPromptsRef.current) {
            if (e.deltaY !== 0) {
                e.preventDefault();
                quickPromptsRef.current.scrollLeft += e.deltaY;
                checkScroll();
            }
        }
    };

    // Mở khung chat hoặc vừa tải lịch sử: nhảy thẳng xuống tin mới nhất trước khi paint (không cuộn hoa mắt);
    // chỉ cuộn mượt khi đang mở sẵn và có tin nhắn / trạng thái đang nhập mới.
    useLayoutEffect(() => {
        const wasOpen = prevIsOpenRef.current;
        prevIsOpenRef.current = isChatVisible;
        if (!isChatVisible) return;

        const container = messagesContainerRef.current;
        const shouldJumpInstantly = !wasOpen || instantScrollNextRef.current;
        instantScrollNextRef.current = false;

        if (container) {
            if (shouldJumpInstantly) {
                container.scrollTop = container.scrollHeight;
            } else {
                container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
            }
            return;
        }
        messagesEndRef.current?.scrollIntoView({
            behavior: shouldJumpInstantly ? 'auto' : 'smooth',
        });
    }, [messages, loading, adminTyping, isChatVisible]);

    useEffect(() => {
        if (isChatVisible) {
            // Avoid forcing mobile virtual keyboard open immediately on full-screen entry
            if (!isFullScreenRoute) {
                inputRef.current?.focus();
            }
            setUnreadCount(0);
            setTimeout(checkScroll, 100);
        }
    }, [isChatVisible, isFullScreenRoute, chatMode, checkScroll]);

    const detachSocketListeners = useCallback((socket) => {
        if (socket && listenersRef.current) {
            const handlers = listenersRef.current;
            Object.entries(handlers).forEach(([event, fn]) => {
                socket.off(event, fn);
            });
        }
        listenersRef.current = null;
        isJoinedRef.current = false;
        joinInFlightRef.current = false;
        activeJoinKeyRef.current = null;
    }, []);

    // Socket Event Registration (named handler refs so shared socket listeners stay intact)
    const registerSocketEvents = useCallback(
        (socket, resolvedName, resolvedUserId) => {
            detachSocketListeners(socket);

            const storageKey = getStorageKey(resolvedUserId);
            const savedConvId = localStorage.getItem(storageKey);
            conversationIdRef.current = savedConvId || null;

            if (!resolvedUserId) {
                clientTokenRef.current = localStorage.getItem(GUEST_TOKEN_KEY) || null;
            } else {
                clientTokenRef.current = null;
            }
            retryingJoinRef.current = false;

            const buildJoinPayload = () => {
                const payload = {
                    conversationId: conversationIdRef.current,
                    customerName: resolvedName,
                };
                if (resolvedUserId) {
                    const token = localStorage.getItem('accesstoken') || '';
                    if (token) payload.token = token;
                } else if (clientTokenRef.current) {
                    payload.clientToken = clientTokenRef.current;
                }
                return payload;
            };

            const doJoin = () => {
                if (!isOpenRef.current && !sessionActiveRef.current) return;
                if (joinInFlightRef.current || isJoinedRef.current) return;
                joinInFlightRef.current = true;
                socket.emit('customer:join', buildJoinPayload());
            };

            const onConnect = () => {
                isJoinedRef.current = false;
                joinInFlightRef.current = false;
                if (isOpenRef.current || sessionActiveRef.current) {
                    doJoin();
                }
            };

            const onDisconnect = () => {
                isJoinedRef.current = false;
                joinInFlightRef.current = false;
                setLoading(false);
                setAdminTyping(false);
            };

            const onConversationJoined = ({
                conversationId,
                clientToken,
                messages: history,
                chatMode: mode,
            }) => {
                joinInFlightRef.current = false;
                isJoinedRef.current = true;
                retryingJoinRef.current = false;
                conversationIdRef.current = conversationId;
                localStorage.setItem(storageKey, conversationId);
                if (!resolvedUserId && typeof clientToken === 'string' && clientToken) {
                    clientTokenRef.current = clientToken;
                    localStorage.setItem(GUEST_TOKEN_KEY, clientToken);
                }
                if (history && history.length > 0) {
                    instantScrollNextRef.current = true;
                    setMessages(history);
                    const lastAdmin = [...history]
                        .reverse()
                        .find((m) => m.senderRole === 'admin');
                    if (lastAdmin && lastAdmin.senderName) {
                        setManagerName(lastAdmin.senderName);
                    }
                }
                if (mode) setChatMode(mode);

                // Flush any messages submitted while the lazy join was still in flight
                if (pendingMessagesRef.current.length > 0 && socket.connected) {
                    const queued = pendingMessagesRef.current.splice(0);
                    const token = resolvedUserId ? localStorage.getItem('accesstoken') || '' : '';
                    queued.forEach((item) => {
                        socket.emit('customer:message', {
                            conversationId,
                            text: item.text,
                            senderName: item.senderName,
                            lang: item.lang || languageRef.current,
                            ...(token ? { token } : {}),
                        });
                    });
                }
            };

            const onChatError = (err) => {
                if (err?.code === 'CONTENT_VIOLATION') {
                    setLoading(false);
                    setModerationNotice({
                        message:
                            err.message ||
                            tRef.current('aiExt.contentViolationFallback'),
                        maskedText: typeof err.maskedText === 'string' ? err.maskedText : '',
                    });
                    if (typeof err.maskedText === 'string' && err.maskedText) {
                        setInput(err.maskedText);
                    }
                    return;
                }
                joinInFlightRef.current = false;
                isJoinedRef.current = false;
                if (err?.code === 'INVALID_TOKEN') {
                    pendingMessagesRef.current = [];
                    return;
                }
                // One-shot recovery when a legacy/stale guest conversationId has no valid clientToken
                if (!resolvedUserId && conversationIdRef.current && !retryingJoinRef.current) {
                    retryingJoinRef.current = true;
                    conversationIdRef.current = null;
                    clientTokenRef.current = null;
                    localStorage.removeItem(GUEST_STORAGE_KEY);
                    localStorage.removeItem(GUEST_TOKEN_KEY);
                    joinInFlightRef.current = true;
                    socket.emit('customer:join', {
                        conversationId: null,
                        customerName: resolvedName,
                    });
                }
            };

            const onMessageNew = (msg) => {
                if (msg.conversationId && conversationIdRef.current && msg.conversationId !== conversationIdRef.current) {
                    return;
                }
                setMessages((prev) => {
                    if (msg._id && prev.some((m) => m._id && String(m._id) === String(msg._id))) {
                        return prev;
                    }
                    return [...prev, msg];
                });

                // Nếu box chat đang đóng, tăng số lượng tin nhắn chưa đọc
                if (!isOpenRef.current) {
                    if (msg.senderRole === 'ai' || msg.senderRole === 'admin') {
                        setUnreadCount((prev) => prev + 1);
                    }
                }

                if (msg.senderRole === 'admin') {
                    setAdminTyping(false);
                    if (msg.senderName) setManagerName(msg.senderName);
                }
            };

            const onModeChanged = ({ chatMode: newMode }) => {
                setChatMode(newMode);
            };

            const onAiTyping = (isTyping) => {
                setLoading(isTyping);
            };

            const onAdminTyping = (isTyping) => {
                setAdminTyping(isTyping);
            };

            const handlers = {
                connect: onConnect,
                disconnect: onDisconnect,
                'conversation:joined': onConversationJoined,
                'chat:error': onChatError,
                'message:new': onMessageNew,
                'mode:changed': onModeChanged,
                'ai:typing': onAiTyping,
                'admin:typing': onAdminTyping,
            };
            Object.entries(handlers).forEach(([event, fn]) => {
                socket.on(event, fn);
            });
            listenersRef.current = handlers;

            return doJoin;
        },
        [detachSocketListeners]
    );

    // Kết nối socket & join room (lazy — chỉ chạy khi cần thiết và không join lặp)
    const connectAndJoin = useCallback(
        (name, userId) => {
            const joinKey = `${userId || 'guest'}:${name}`;
            const socket = getSocket();
            const sameSocketAndIdentity =
                socketRef.current === socket &&
                Boolean(listenersRef.current) &&
                activeJoinKeyRef.current === joinKey;

            if (sameSocketAndIdentity) {
                if (!socket.connected) {
                    socket.connect();
                } else if (!isJoinedRef.current && !joinInFlightRef.current) {
                    joinInFlightRef.current = true;
                    const payload = {
                        conversationId: conversationIdRef.current,
                        customerName: name,
                    };
                    if (userId) {
                        const token = localStorage.getItem('accesstoken') || '';
                        if (token) payload.token = token;
                    } else if (clientTokenRef.current) {
                        payload.clientToken = clientTokenRef.current;
                    }
                    socket.emit('customer:join', payload);
                }
                return;
            }

            if (socketRef.current && socketRef.current !== socket) {
                detachSocketListeners(socketRef.current);
            }

            socketRef.current = socket;
            const doJoin = registerSocketEvents(socket, name, userId);
            activeJoinKeyRef.current = joinKey;

            if (!socket.connected) {
                socket.connect();
            } else {
                doJoin();
            }
        },
        [registerSocketEvents, detachSocketListeners]
    );

    // Cleanup only this widget's socket listeners on unmount
    useEffect(() => {
        return () => {
            sessionActiveRef.current = false;
            pendingMessagesRef.current = [];
            detachSocketListeners(socketRef.current);
        };
    }, [detachSocketListeners]);

    // Chỉ khởi tạo/join room khi hộp thoại chat được mở (hoặc đang trong phiên chat đã mở) và reset sạch khi user đổi
    useEffect(() => {
        const currentUserId = user?._id || null;
        const prevUserId = prevUserIdRef.current;
        if (prevUserId !== currentUserId) {
            prevUserIdRef.current = currentUserId;
            detachSocketListeners(socketRef.current);
            pendingMessagesRef.current = [];
            setLoading(false);
            setAdminTyping(false);
            if (prevUserId && !currentUserId) {
                // Logged out: clear guest session keys so next visitor starts clean
                localStorage.removeItem(GUEST_STORAGE_KEY);
                localStorage.removeItem(GUEST_TOKEN_KEY);
                clientTokenRef.current = null;
            }
            conversationIdRef.current = localStorage.getItem(getStorageKey(currentUserId));
            clientTokenRef.current = currentUserId
                ? null
                : localStorage.getItem(GUEST_TOKEN_KEY) || null;
            setMessages([
                {
                    role: 'bot',
                    senderRole: 'ai',
                    isWelcome: true,
                    text: tRef.current('ai.welcome'),
                },
            ]);
            setChatMode('ai');
            setManagerName('');
            setModerationNotice(null);
            sessionActiveRef.current = Boolean(isChatVisible);
        }

        if (isChatVisible) {
            sessionActiveRef.current = true;
        }

        if (!isChatVisible && !sessionActiveRef.current) {
            return;
        }

        connectAndJoin(user?.name || tRef.current('aiExt.guestVisitor'), currentUserId);
    }, [isChatVisible, user?._id, user?.name, connectAndJoin, detachSocketListeners]);

    // Chuyển sang chat với Quản lý
    const handleSwitchToManager = () => {
        if (!socketRef.current || !conversationIdRef.current) return;
        const token = user?._id ? localStorage.getItem('accesstoken') || '' : '';
        socketRef.current.emit('customer:switchToManager', {
            conversationId: conversationIdRef.current,
            ...(token ? { token } : {}),
        });
        setChatMode('manager');
    };

    // Quay lại chat với AI
    const handleSwitchToAi = () => {
        if (!socketRef.current || !conversationIdRef.current) return;
        const token = user?._id ? localStorage.getItem('accesstoken') || '' : '';
        socketRef.current.emit('customer:switchToAi', {
            conversationId: conversationIdRef.current,
            ...(token ? { token } : {}),
        });
        setChatMode('ai');
    };

    // Gửi tin nhắn
    const handleSend = (messageText) => {
        const text = (messageText || input).trim();
        if (!text) return;
        setModerationNotice(null);

        const senderName = user?.name || t('aiExt.guestSender');
        const socket = socketRef.current || getSocket();
        socketRef.current = socket;

        if (!conversationIdRef.current || !isJoinedRef.current || !socket.connected) {
            pendingMessagesRef.current.push({ text, senderName, lang: languageRef.current });
            sessionActiveRef.current = true;
            connectAndJoin(user?.name || t('aiExt.guestVisitor'), user?._id || null);
            setInput('');
            return;
        }

        const token = user?._id ? localStorage.getItem('accesstoken') || '' : '';
        socket.emit('customer:message', {
            conversationId: conversationIdRef.current,
            text,
            senderName,
            lang: languageRef.current,
            ...(token ? { token } : {}),
        });

        setInput('');
    };

    const togglePlannerDietary = (tag) => {
        setPlannerDietary((prev) =>
            prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
        );
    };

    const handlePlanMenuSubmit = async (e) => {
        e.preventDefault();
        if (planning) return;
        setPlannerError('');
        setModerationNotice(null);

        const guests = Number(plannerGuests);
        const budget = Number(String(plannerBudget).replace(/[^\d]/g, ''));

        if (!Number.isInteger(guests) || guests < 1 || guests > 20) {
            setPlannerError(t('ai.plannerInvalidGuests'));
            return;
        }
        if (!Number.isFinite(budget) || budget < 50000 || budget > 50000000) {
            setPlannerError(t('ai.plannerInvalidBudget'));
            return;
        }

        try {
            setPlanning(true);
            const res = await Axios({
                ...SummaryApi.chat_plan_menu,
                data: {
                    guests,
                    budget,
                    hardCap: plannerHardCap,
                    dietary: plannerDietary,
                    occasion: plannerOccasion,
                    customNote: plannerNote.trim(),
                    conversationId: conversationIdRef.current || undefined,
                    clientToken: clientTokenRef.current || undefined,
                    customerName: user?.name || t('aiExt.guestSender'),
                    lang: languageRef.current,
                },
            });

            if (res.data?.success && res.data?.data) {
                const { userSummary, reply, sources } = res.data.data;
                const nowIso = new Date().toISOString();
                setMessages((prev) => [
                    ...prev,
                    {
                        _id: `plan-u-${Date.now()}`,
                        role: 'user',
                        senderRole: 'customer',
                        senderName: user?.name || t('aiExt.guestSender'),
                        text: userSummary,
                        createdAt: nowIso,
                    },
                    {
                        _id: `plan-a-${Date.now() + 1}`,
                        role: 'bot',
                        senderRole: 'ai',
                        senderName: t('ai.title'),
                        text: reply,
                        sources: Array.isArray(sources) ? sources : [],
                        createdAt: nowIso,
                    },
                ]);
                setShowPlanner(false);
                setPlannerNote('');
            }
        } catch (error) {
            const resp = error?.response?.data;
            if (resp?.code === 'CONTENT_VIOLATION') {
                setModerationNotice({
                    message: resp.message,
                    maskedText: resp.maskedText || '',
                });
            } else {
                setPlannerError(resp?.message || t('common.errorGeneric'));
            }
        } finally {
            setPlanning(false);
        }
    };

    const handleKeyDown = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    };

    const handleOpen = () => {
        setUnreadCount(0);
        if (window.matchMedia('(max-width: 767px)').matches) {
            navigate('/ai-chat');
            return;
        }
        setIsOpen(true);
    };

    const handleClose = () => {
        setIsOpen(false);
    };

    const handleBack = () => {
        setIsOpen(false);
        if (window.history.state?.idx > 0) {
            navigate(-1);
        } else {
            navigate('/', { replace: true });
        }
    };

    const isInputReady = input.trim().length > 0;

    useEffect(() => {
        const el = inputRef.current;
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
    }, [input, isChatVisible]);

    return (
        <div
            className={
                isFullScreenRoute
                    ? 'fixed inset-0 z-40 flex flex-col bg-[#fcfbf9] dark:bg-[#1a1f2c] h-[100dvh] w-full'
                    : 'fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40'
            }
        >
            {/* 1. Nút tròn launcher nổi: Hiển thị ngay lập tức khi box chat đóng */}
            <AnimatePresence>
                {!isChatVisible && (
                    <motion.button
                        key="chat-launcher-btn"
                        initial={{ scale: 0.7, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.5, opacity: 0 }}
                        transition={{ duration: 0.14, ease: 'easeOut' }}
                        onClick={handleOpen}
                        className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-full 
                                   bg-gradient-to-tr from-violet-600 via-indigo-600 to-amber-500 
                                   hover:from-violet-500 hover:to-orange-500 text-white 
                                   shadow-2xl shadow-orange-500/30 ring-2 ring-white/20
                                   flex items-center justify-center cursor-pointer
                                   hover:scale-105 active:scale-95 transition-transform duration-150"
                        data-testid="ai-chat-launcher"
                        title={t('ai.openChatTooltip')}
                    >
                        <Bot className="w-5 h-5 sm:w-6 sm:h-6" />
                        {/* Huy hiệu số tin nhắn chưa đọc nổi bật */}
                        {unreadCount > 0 && (
                            <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1.5 bg-red-500 text-white text-[11px] font-bold rounded-full border-2 border-white dark:border-[#1a1f2c] flex items-center justify-center shadow-lg animate-bounce">
                                {unreadCount > 9 ? '9+' : unreadCount}
                            </span>
                        )}
                    </motion.button>
                )}
            </AnimatePresence>

            {/* 2. Hộp thoại chat: Toàn màn hình trên trang /ai-chat hoặc popup nổi trên desktop */}
            <AnimatePresence>
                {isChatVisible && (
                    <motion.div
                        key={isFullScreenRoute ? 'chat-fullscreen-page' : 'chat-window-box'}
                        initial={
                            isFullScreenRoute
                                ? { opacity: 0, y: 12 }
                                : { opacity: 0, scale: 0.25, y: 30, x: 15 }
                        }
                        animate={{ opacity: 1, scale: 1, y: 0, x: 0 }}
                        exit={
                            isFullScreenRoute
                                ? { opacity: 0 }
                                : { opacity: 0, scale: 0.2, y: 35, x: 20 }
                        }
                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                        style={isFullScreenRoute ? undefined : { transformOrigin: 'bottom right' }}
                        className={
                            isFullScreenRoute
                                ? 'w-full h-full flex flex-col bg-[#fcfbf9] dark:bg-[#1a1f2c] overflow-hidden'
                                : `w-[390px] max-w-[calc(100vw-2rem)] h-[min(570px,calc(100dvh-5rem))] rounded-2xl sm:rounded-3xl 
                                   shadow-2xl shadow-indigo-950/20 dark:shadow-black/70 
                                   border border-stone-200/90 dark:border-slate-800/80 overflow-hidden
                                   flex flex-col bg-[#fcfbf9] dark:bg-[#1a1f2c]`
                        }
                    >
                        {/* Header: Đổi màu theo chế độ (AI: Tím/Indigo, Quản lý: Deep Navy & Blue) */}
                        <div
                            className={`flex items-center justify-between gap-2 px-3 sm:px-4 py-3 sm:py-3.5 flex-shrink-0 transition-colors duration-300 ${
                                chatMode === 'manager'
                                    ? 'bg-gradient-to-r from-slate-900 via-blue-900 to-indigo-950 text-white'
                                    : 'bg-gradient-to-r from-violet-700 via-indigo-700 to-purple-800 text-white'
                            }`}
                        >
                            <div className="flex items-center gap-2 min-w-0">
                                {isFullScreenRoute && (
                                    <button
                                        type="button"
                                        onClick={handleBack}
                                        aria-label={t('aiExt.backPrevPageAria')}
                                        title={t('ai.backAria')}
                                        className="w-9 h-9 -ml-1 rounded-full hover:bg-white/20 active:bg-white/25 flex items-center justify-center text-white transition cursor-pointer shrink-0 active:scale-95"
                                    >
                                        <ArrowLeft size={20} />
                                    </button>
                                )}
                                <div className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-full bg-white/15 backdrop-blur flex items-center justify-center shadow-inner ring-1 ring-white/20">
                                    {chatMode === 'manager' ? (
                                        <UserCheck size={17} className="text-amber-300" />
                                    ) : (
                                        <Bot size={17} className="text-white" />
                                    )}
                                </div>
                                <div className="min-w-0">
                                    <p className="text-white font-semibold text-xs sm:text-sm leading-tight truncate">
                                        {chatMode === 'manager'
                                            ? `${t('ai.managerTitle')} ${normalizeManagerName(managerName, 'RestoHub')}`
                                            : t('ai.headerTitleAi')}
                                    </p>
                                    <div className="flex items-center gap-1.5 mt-0.5">
                                        <span
                                            className={`w-1.5 h-1.5 shrink-0 rounded-full ${
                                                chatMode === 'manager'
                                                    ? 'bg-amber-400 animate-pulse'
                                                    : 'bg-emerald-400'
                                            }`}
                                        />
                                        <p className="text-white/80 text-[11px] font-normal truncate">
                                            {chatMode === 'manager'
                                                ? t('ai.statusManager')
                                                : t('ai.statusOnline')}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* Header Action Buttons */}
                            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                                {isFullScreenRoute && (
                                    <LanguageToggle
                                        compact
                                        className="bg-white/15 border-white/25 text-white hover:bg-white/25"
                                    />
                                )}
                                {/* Nút Kết nối Quản lý (với hiệu ứng Glow nhẹ) */}
                                {chatMode === 'ai' ? (
                                    <button
                                        onClick={handleSwitchToManager}
                                        className="flex items-center justify-center gap-1.5 min-w-[132px] px-2.5 sm:px-3 py-1.5 rounded-full whitespace-nowrap
                                                   bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 
                                                   text-white text-[11px] sm:text-xs font-semibold shadow-md shadow-orange-500/40 ring-1 ring-orange-300/60
                                                   hover:shadow-orange-500/60 transition-all duration-200 cursor-pointer active:scale-95"
                                        title={t('ai.switchToManager')}
                                    >
                                        <Headphones size={13} className="shrink-0" />
                                        <span>{t('ai.switchToManager')}</span>
                                    </button>
                                ) : (
                                    <button
                                        onClick={handleSwitchToAi}
                                        className="flex items-center justify-center gap-1.5 min-w-[132px] px-2.5 sm:px-3 py-1.5 rounded-full whitespace-nowrap
                                                   bg-white/20 hover:bg-white/30 text-white text-[11px] sm:text-xs font-medium 
                                                   backdrop-blur transition cursor-pointer active:scale-95 shadow-xs"
                                        title={t('ai.backToAi')}
                                    >
                                        <Bot size={13} className="shrink-0" />
                                        <span>{t('ai.backToAi')}</span>
                                    </button>
                                )}

                                {/* Nút Đóng (X) khi mở dạng popup nổi trên desktop */}
                                {!isFullScreenRoute && (
                                    <button
                                        onClick={handleClose}
                                        className="w-7 h-7 rounded-full hover:bg-white/20 flex items-center justify-center text-white/80 hover:text-white transition cursor-pointer active:scale-90"
                                        title={t('ai.closeAria')}
                                        aria-label={t('ai.closeAria')}
                                    >
                                        <X size={17} />
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* Main Chat Body */}
                        <div className="flex-1 flex flex-col min-h-0">
                            {/* Messages Container (Nền Charcoal/Slate mềm mại, không chói) */}
                            <div
                                ref={messagesContainerRef}
                                className="flex-1 overflow-y-auto px-3.5 pt-3.5 pb-2 bg-[#f8f7f4] dark:bg-[#141824]"
                            >
                                {messages.map((msg, i) => (
                                    <ChatBubble
                                        key={msg._id || i}
                                        msg={msg}
                                        t={t}
                                        language={language}
                                        localize={localize}
                                        onSelectProduct={(url) => {
                                            if (!isFullScreenRoute) setIsOpen(false);
                                            navigate(url);
                                        }}
                                    />
                                ))}
                                {(loading || planning) && (
                                    <TypingIndicator isManager={false} t={t} />
                                )}
                                {adminTyping && (
                                    <TypingIndicator
                                        isManager={true}
                                        managerName={managerName}
                                        t={t}
                                    />
                                )}
                                <div ref={messagesEndRef} />
                            </div>

                            {/* Feature 1: Inline AI Party / Budget Menu Planner Panel */}
                            {chatMode === 'ai' && showPlanner && (
                                <form
                                    data-testid="ai-planner-form"
                                    onSubmit={handlePlanMenuSubmit}
                                    className="px-3.5 py-3 bg-white dark:bg-[#1c2333] border-t border-violet-300/60 dark:border-violet-800/70 space-y-2.5 max-h-[60%] overflow-y-auto flex-shrink-0 shadow-inner"
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="text-xs font-extrabold text-violet-700 dark:text-violet-300 flex items-center gap-1.5">
                                                <ChefHat size={14} className="shrink-0" />
                                                <span>{t('ai.plannerTitle')}</span>
                                            </p>
                                            <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                                                {t('ai.plannerSubtitle')}
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setShowPlanner(false)}
                                            className="p-1 rounded-lg hover:bg-stone-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer shrink-0"
                                            aria-label={t('common.close')}
                                        >
                                            <X size={14} />
                                        </button>
                                    </div>

                                    {/* Guests + Budget Row */}
                                    <div className="grid grid-cols-2 gap-2">
                                        <div className="space-y-1">
                                            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                                                {t('ai.guestsLabel')} (1–20)
                                            </label>
                                            <input
                                                type="number"
                                                min={1}
                                                max={20}
                                                data-testid="planner-guests-input"
                                                value={plannerGuests}
                                                onChange={(e) => setPlannerGuests(e.target.value)}
                                                className="w-full h-8 px-2.5 rounded-lg border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-[#151b28] text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-violet-500"
                                            />
                                            <div className="flex gap-1">
                                                {GUEST_PRESETS.map((g) => (
                                                    <button
                                                        key={g}
                                                        type="button"
                                                        onClick={() => setPlannerGuests(String(g))}
                                                        className={`flex-1 py-0.5 rounded text-[10px] font-bold border cursor-pointer transition-colors ${
                                                            String(plannerGuests) === String(g)
                                                                ? 'bg-violet-600 text-white border-violet-600'
                                                                : 'bg-stone-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-stone-200 dark:border-slate-700'
                                                        }`}
                                                    >
                                                        {g}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        <div className="space-y-1">
                                            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                                                {t('ai.budgetLabel')}
                                            </label>
                                            <input
                                                type="number"
                                                min={50000}
                                                max={50000000}
                                                step={50000}
                                                data-testid="planner-budget-input"
                                                value={plannerBudget}
                                                onChange={(e) => setPlannerBudget(e.target.value)}
                                                className="w-full h-8 px-2.5 rounded-lg border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-[#151b28] text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-violet-500"
                                            />
                                            <div className="flex gap-1 flex-wrap">
                                                {BUDGET_PRESETS.map((b) => (
                                                    <button
                                                        key={b.value}
                                                        type="button"
                                                        onClick={() => setPlannerBudget(String(b.value))}
                                                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer transition-colors ${
                                                            Number(plannerBudget) === b.value
                                                                ? 'bg-orange-500 text-white border-orange-500'
                                                                : 'bg-stone-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-stone-200 dark:border-slate-700'
                                                        }`}
                                                    >
                                                        {t(b.labelKey)}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Dietary Chips */}
                                    <div className="space-y-1">
                                        <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                                            {t('ai.dietaryLabel')}
                                        </span>
                                        <div className="flex flex-wrap gap-1">
                                            {DIETARY_KEYS.map((tag) => {
                                                const active = plannerDietary.includes(tag);
                                                return (
                                                    <button
                                                        key={tag}
                                                        type="button"
                                                        onClick={() => togglePlannerDietary(tag)}
                                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold border transition-colors cursor-pointer ${
                                                            active
                                                                ? 'bg-emerald-600 text-white border-emerald-600'
                                                                : 'bg-stone-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-stone-200 dark:border-slate-700 hover:border-emerald-400'
                                                        }`}
                                                    >
                                                        {active && <Check size={10} />}
                                                        <span>{t(`ai.dietary.${tag}`)}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {/* Occasion Chips */}
                                    <div className="space-y-1">
                                        <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                                            {t('ai.occasionLabel')}
                                        </span>
                                        <div className="flex flex-wrap gap-1">
                                            {OCCASION_KEYS.map((occ) => (
                                                <button
                                                    key={occ}
                                                    type="button"
                                                    onClick={() => setPlannerOccasion(occ)}
                                                    className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold border transition-colors cursor-pointer ${
                                                        plannerOccasion === occ
                                                            ? 'bg-violet-600 text-white border-violet-600'
                                                            : 'bg-stone-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-stone-200 dark:border-slate-700 hover:border-violet-400'
                                                    }`}
                                                >
                                                    {t(`ai.occasion.${occ}`)}
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Strict Budget Cap Checkbox */}
                                    <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                                        <input
                                            type="checkbox"
                                            checked={plannerHardCap}
                                            onChange={(e) => setPlannerHardCap(e.target.checked)}
                                            className="accent-violet-600 w-3.5 h-3.5 rounded cursor-pointer"
                                        />
                                        <span className="font-medium leading-tight">
                                            {t('ai.hardCapLabel')}
                                        </span>
                                    </label>

                                    {/* Optional Note */}
                                    <input
                                        type="text"
                                        value={plannerNote}
                                        onChange={(e) => setPlannerNote(e.target.value)}
                                        placeholder={t('ai.notePlaceholder')}
                                        maxLength={250}
                                        className="w-full h-8 px-2.5 rounded-lg border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-[#151b28] text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-violet-500"
                                    />

                                    {plannerError && (
                                        <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                            {plannerError}
                                        </p>
                                    )}

                                    <button
                                        type="submit"
                                        disabled={planning}
                                        data-testid="planner-submit-btn"
                                        className="w-full h-9 rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-orange-500 hover:brightness-105 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md transition-all cursor-pointer disabled:opacity-60"
                                    >
                                        {planning ? (
                                            <>
                                                <Loader2 size={14} className="animate-spin" />
                                                <span>{t('ai.generatingBtn')}</span>
                                            </>
                                        ) : (
                                            <>
                                                <Sparkles size={14} />
                                                <span>{t('ai.generateBtn')}</span>
                                            </>
                                        )}
                                    </button>
                                </form>
                            )}

                            {/* Quick Prompts + AI Planner Toggle Pill */}
                            {chatMode === 'ai' && (
                                <div className="px-2.5 py-1.5 bg-[#fcfbf9] dark:bg-[#181d2a] border-t border-stone-200/60 dark:border-slate-800/60 flex items-center gap-1 relative select-none flex-shrink-0">
                                    <button
                                        type="button"
                                        data-testid="ai-planner-toggle"
                                        onClick={() => setShowPlanner((prev) => !prev)}
                                        className={`flex-shrink-0 inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1.5 rounded-full border transition-all cursor-pointer active:scale-95 ${
                                            showPlanner
                                                ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
                                                : 'bg-gradient-to-r from-violet-500/15 to-orange-500/15 text-violet-700 dark:text-violet-300 border-violet-400/50 hover:from-violet-500/25 hover:to-orange-500/25'
                                        }`}
                                    >
                                        <Sparkles size={12} />
                                        <span>{t('ai.plannerToggle')}</span>
                                    </button>

                                    {/* Nút cuộn sang trái */}
                                    <button
                                        type="button"
                                        onClick={() => scrollQuickPrompts('left')}
                                        disabled={!canScrollLeft}
                                        aria-label={t('aiExt.scrollLeftAria')}
                                        className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 transition-all 
                                            ${
                                                canScrollLeft
                                                    ? 'bg-white dark:bg-[#202738] text-slate-700 dark:text-slate-200 hover:text-orange-500 hover:border-orange-400 border border-stone-200/90 dark:border-slate-700/80 shadow-xs cursor-pointer active:scale-90 hover:scale-105'
                                                    : 'opacity-20 cursor-not-allowed text-slate-400 dark:text-slate-600'
                                            }`}
                                    >
                                        <ChevronLeft size={14} />
                                    </button>

                                    {/* Container danh sách gợi ý cuộn ngang */}
                                    <div
                                        ref={quickPromptsRef}
                                        onScroll={checkScroll}
                                        onWheel={handleQuickPromptsWheel}
                                        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-smooth flex-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden py-0.5"
                                    >
                                        {quickSuggestions.map((s, idx) => (
                                            <button
                                                key={idx}
                                                type="button"
                                                onClick={() => handleSend(s)}
                                                className="flex-shrink-0 text-xs px-3 py-1.5 rounded-full 
                                                           bg-white dark:bg-[#202738] 
                                                           text-slate-700 dark:text-slate-200 
                                                           border border-stone-200/90 dark:border-slate-700/80 
                                                           hover:border-orange-400 dark:hover:border-orange-500 
                                                           hover:text-orange-600 dark:hover:text-orange-400 
                                                           hover:bg-orange-50/60 dark:hover:bg-orange-950/30 
                                                           shadow-xs transition-all duration-150 cursor-pointer whitespace-nowrap active:scale-95"
                                            >
                                                {s}
                                            </button>
                                        ))}
                                    </div>

                                    {/* Nút cuộn sang phải */}
                                    <button
                                        type="button"
                                        onClick={() => scrollQuickPrompts('right')}
                                        disabled={!canScrollRight}
                                        aria-label={t('aiExt.scrollRightAria')}
                                        className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 transition-all 
                                            ${
                                                canScrollRight
                                                    ? 'bg-white dark:bg-[#202738] text-slate-700 dark:text-slate-200 hover:text-orange-500 hover:border-orange-400 border border-stone-200/90 dark:border-slate-700/80 shadow-xs cursor-pointer active:scale-90 hover:scale-105'
                                                    : 'opacity-20 cursor-not-allowed text-slate-400 dark:text-slate-600'
                                            }`}
                                    >
                                        <ChevronRight size={14} />
                                    </button>
                                </div>
                            )}

                            {/* Cảnh báo khi tin nhắn vi phạm tiêu chuẩn cộng đồng + hiển thị bản đã ẩn từ bằng dấu * */}
                            {moderationNotice && (
                                <div
                                    role="alert"
                                    className="mx-3.5 mt-2 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/80 text-rose-700 dark:text-rose-200 text-xs flex items-start gap-2 flex-shrink-0"
                                >
                                    <AlertCircle size={15} className="mt-0.5 flex-shrink-0 text-rose-600 dark:text-rose-400" />
                                    <div className="flex-1 min-w-0 space-y-1">
                                        <p className="font-semibold leading-snug">{moderationNotice.message}</p>
                                        {moderationNotice.maskedText && (
                                            <p className="text-[11px] text-rose-600/90 dark:text-rose-300/90 break-words">
                                                {t('aiExt.maskedContentLabel')}{' '}
                                                <span className="font-mono font-semibold">{moderationNotice.maskedText}</span>
                                            </p>
                                        )}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setModerationNotice(null)}
                                        aria-label={t('aiExt.dismissNoticeAria')}
                                        className="text-rose-500 hover:text-rose-700 dark:text-rose-300 p-0.5 cursor-pointer"
                                    >
                                        <X size={14} />
                                    </button>
                                </div>
                            )}

                            {/* Input Area: Điểm nhấn màu ẩm thực Cam/Vàng nghệ khi bắt đầu gõ */}
                            <div
                                className={`px-3.5 pt-2.5 flex-shrink-0 border-t border-stone-200/80 dark:border-slate-800/80 bg-[#ffffff] dark:bg-[#181d2a] ${
                                    isFullScreenRoute
                                        ? 'pb-[max(0.75rem,env(safe-area-inset-bottom))]'
                                        : 'pb-3'
                                }`}
                            >
                                <div className="flex items-end gap-2 bg-stone-50 dark:bg-[#1f2537] rounded-2xl border border-stone-200 dark:border-slate-700/80 pl-3.5 pr-2 py-1.5 shadow-inner focus-within:border-orange-500/60 focus-within:ring-2 focus-within:ring-orange-500/20 transition-all">
                                    <textarea
                                        ref={inputRef}
                                        value={input}
                                        onChange={(e) => setInput(e.target.value)}
                                        onKeyDown={handleKeyDown}
                                        placeholder={
                                            chatMode === 'manager'
                                                ? t('ai.inputPlaceholderManager')
                                                : t('ai.inputPlaceholder')
                                        }
                                        rows={1}
                                        className="block flex-1 min-h-8 resize-none bg-transparent text-sm text-slate-800 dark:text-slate-100 
                                                   placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none leading-5 py-1.5 max-h-24 overflow-y-auto"
                                    />
                                    <button
                                        onClick={() => handleSend()}
                                        disabled={!isInputReady}
                                        className={`flex-shrink-0 w-8 h-8 rounded-xl flex items-center justify-center transition-all duration-200 ${
                                            isInputReady
                                                ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-md shadow-orange-500/30 scale-105 active:scale-95 cursor-pointer hover:brightness-105'
                                                : 'bg-slate-200 dark:bg-slate-700/60 text-slate-400 dark:text-slate-500 cursor-not-allowed opacity-50'
                                        }`}
                                        title={isInputReady ? t('aiExt.sendTitle') : t('aiExt.enterToSendTitle')}
                                    >
                                        <Send size={15} />
                                    </button>
                                </div>

                                <div className="flex items-center justify-between text-[10px] sm:text-[10.5px] leading-snug text-slate-400 dark:text-slate-500 mt-1.5 px-1">
                                    <span className="line-clamp-1">
                                        {chatMode === 'manager'
                                            ? t('aiExt.footerManager')
                                            : t('aiExt.footerAi')}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
