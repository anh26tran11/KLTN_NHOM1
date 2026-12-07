import { useState, useEffect, useRef, useCallback } from 'react';
import { useSelector } from 'react-redux';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import { getSocket } from '../utils/socket';
import { useSupportChat } from '../contexts/SupportChatContext';
import { useLanguage } from '../context/LanguageContext';
import { Button } from '@/components/ui/button';
import toast from 'react-hot-toast';
import {
    MessageSquare,
    Send,
    X,
    User,
    Clock,
    Wifi,
    WifiOff,
    RefreshCw,
    Bot,
    Headphones,
    Search,
    RotateCcw,
    Sparkles,
    ArrowLeft,
} from 'lucide-react';

function formatChatText(text) {
    if (!text || typeof text !== 'string') return text;
    return text
        .replace(/^[ \t]{2,}\*[ \t]+/gm, '   🔸 ')
        .replace(/^[ \t]*\*[ \t]+/gm, '🔹 ')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/\*/g, '');
}

function formatTime(ts, language = 'vi') {
    if (!ts) return '';
    const d = new Date(ts);
    return d.toLocaleTimeString(language === 'en' ? 'en-US' : 'vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
    });
}

function formatDate(ts, language = 'vi') {
    if (!ts) return '';
    const d = new Date(ts);
    return d.toLocaleDateString(language === 'en' ? 'en-US' : 'vi-VN', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    });
}

export default function SupportChatAdmin() {
    const { t, language } = useLanguage();
    const user = useSelector((s) => s.user);
    const { fetchUnreadCount } = useSupportChat();
    const languageRef = useRef(language);
    languageRef.current = language;
    const [conversations, setConversations] = useState([]);
    const [selectedId, setSelectedId] = useState(null);
    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState('');
    const [connected, setConnected] = useState(() => Boolean(getSocket()?.connected));
    const [loading, setLoading] = useState(false);
    const [sending, setSending] = useState(false);
    const [unreadMap, setUnreadMap] = useState({});
    const [filterTab, setFilterTab] = useState('all'); // 'all' | 'manager' | 'ai'
    const [searchQuery, setSearchQuery] = useState('');

    const messagesEndRef = useRef(null);
    const socketRef = useRef(null);
    const selectedIdRef = useRef(null);
    const sendingRef = useRef(false);
    const inputRef = useRef(null);

    selectedIdRef.current = selectedId;

    useEffect(() => {
        const el = inputRef.current;
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
    }, [input, selectedId]);

    const scrollToBottom = useCallback(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, []);

    useEffect(() => {
        scrollToBottom();
    }, [messages, scrollToBottom]);

    // Lấy danh sách cuộc hội thoại
    const fetchConversations = useCallback(async () => {
        try {
            setLoading(true);
            const res = await Axios({
                ...SummaryApi.get_support_conversations,
            });
            if (res.data?.success) {
                setConversations(res.data.data);
                const map = {};
                res.data.data.forEach((c) => {
                    map[c.conversationId] = c.unreadByAdmin || 0;
                });
                setUnreadMap(map);
            }
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchConversations();
    }, [fetchConversations]);

    const getAccessToken = () => localStorage.getItem('accesstoken') || '';

    const upsertMessage = useCallback((msg) => {
        if (!msg) return;
        const msgId = msg._id ? String(msg._id) : null;
        setMessages((prev) => {
            if (msgId && prev.some((m) => m._id && String(m._id) === msgId)) return prev;
            return [...prev, msg];
        });
    }, []);

    // Socket setup
    useEffect(() => {
        const socket = getSocket();
        socketRef.current = socket;
        if (!socket.connected) socket.connect();

        const emitAdminJoin = () => {
            const token = getAccessToken();
            socket.emit('admin:join', {
                adminName:
                    user?.name ||
                    (languageRef.current === 'en' ? 'Manager' : 'Quản lý'),
                token,
            });
            if (selectedIdRef.current) {
                socket.emit('admin:joinConversation', {
                    conversationId: selectedIdRef.current,
                    token,
                });
            }
        };

        if (socket.connected) {
            setConnected(true);
            emitAdminJoin();
        }

        const handleConnect = () => {
            setConnected(true);
            emitAdminJoin();
        };
        const handleDisconnect = () => setConnected(false);
        const handleAdminError = (err) => {
            // Avoid double toast when handleSend ack/fallback is already surfacing the error
            if (sendingRef.current) return;
            if (err?.message) {
                toast.error(err.message);
            }
        };

        // Nhận notification tin nhắn mới
        const handleMessageNotif = ({
            conversationId,
            lastMessage,
            unreadByAdmin,
        }) => {
            setConversations((prev) =>
                prev
                    .map((c) =>
                        c.conversationId === conversationId
                            ? {
                                  ...c,
                                  lastMessage,
                                  unreadByAdmin,
                                  lastMessageAt: new Date(),
                              }
                            : c
                    )
                    .sort(
                        (a, b) =>
                            new Date(b.lastMessageAt || b.createdAt) -
                            new Date(a.lastMessageAt || a.createdAt)
                    )
            );

            if (selectedIdRef.current !== conversationId) {
                setUnreadMap((prev) => ({
                    ...prev,
                    [conversationId]: (prev[conversationId] || 0) + 1,
                }));
            }
        };

        // Cập nhật thông tin conversation (từ AI hoặc khách)
        const handleConvUpdated = (conv) => {
            setConversations((prev) => {
                const index = prev.findIndex(
                    (c) => c.conversationId === conv.conversationId
                );
                if (index !== -1) {
                    const updated = [...prev];
                    updated[index] = { ...updated[index], ...conv };
                    return updated.sort(
                        (a, b) =>
                            new Date(b.lastMessageAt || b.createdAt) -
                            new Date(a.lastMessageAt || a.createdAt)
                    );
                }
                return [conv, ...prev];
            });
        };

        // Nhận tin nhắn mới trong conversation đang mở
        const handleNewMessage = (msg) => {
            if (msg.conversationId && msg.conversationId !== selectedIdRef.current) {
                return;
            }
            upsertMessage(msg);
        };

        const handleModeChanged = ({ conversationId, chatMode }) => {
            const targetId = conversationId || selectedIdRef.current;
            setConversations((prev) =>
                prev.map((c) =>
                    c.conversationId === targetId
                        ? { ...c, chatMode }
                        : c
                )
            );
        };

        socket.on('connect', handleConnect);
        socket.on('disconnect', handleDisconnect);
        socket.on('admin:error', handleAdminError);
        socket.on('admin:messageNotification', handleMessageNotif);
        socket.on('admin:conversationUpdated', handleConvUpdated);
        socket.on('message:new', handleNewMessage);
        socket.on('mode:changed', handleModeChanged);

        return () => {
            socket.off('connect', handleConnect);
            socket.off('disconnect', handleDisconnect);
            socket.off('admin:error', handleAdminError);
            socket.off('admin:messageNotification', handleMessageNotif);
            socket.off('admin:conversationUpdated', handleConvUpdated);
            socket.off('message:new', handleNewMessage);
            socket.off('mode:changed', handleModeChanged);
        };
    }, [user?._id, user?.name, user?.role, upsertMessage]);

    // Chọn hội thoại để xem chi tiết
    const selectConversation = async (conv) => {
        const targetConvId = conv.conversationId;
        setSelectedId(targetConvId);
        setUnreadMap((prev) => ({ ...prev, [targetConvId]: 0 }));

        const socket = socketRef.current || getSocket();
        socketRef.current = socket;
        if (!socket.connected) socket.connect();
        socket.emit('admin:joinConversation', {
            conversationId: targetConvId,
            token: getAccessToken(),
        });

        try {
            const res = await Axios({
                ...SummaryApi.get_support_conversation_by_id,
                url: SummaryApi.get_support_conversation_by_id.url.replace(
                    ':id',
                    encodeURIComponent(targetConvId)
                ),
            });
            if (res.data?.success && selectedIdRef.current === targetConvId) {
                setMessages(res.data.data.messages || []);
                await Axios({
                    ...SummaryApi.mark_support_conversation_read,
                    url: SummaryApi.mark_support_conversation_read.url.replace(
                        ':id',
                        encodeURIComponent(targetConvId)
                    ),
                });
                setConversations((prev) =>
                    prev.map((c) =>
                        c.conversationId === targetConvId ? { ...c, unreadByAdmin: 0 } : c
                    )
                );
                fetchUnreadCount();
            }
        } catch (e) {
            console.error(e);
            toast.error(
                e?.response?.data?.message || t('adminSupportChat.errLoadHistory')
            );
        }
    };

    const sendViaRestFallback = async (conversationId, text, clientMessageId) => {
        const res = await Axios({
            ...SummaryApi.send_support_message,
            url: SummaryApi.send_support_message.url.replace(
                ':id',
                encodeURIComponent(conversationId)
            ),
            data: { text, clientMessageId },
        });
        if (!res.data?.success) {
            throw new Error(
                res.data?.message || t('adminSupportChat.errSendMessage')
            );
        }
        return res.data.data;
    };

    // Quản lý gửi tin nhắn (Socket.IO ack + REST fallback cùng clientMessageId chống trùng)
    const handleSend = async () => {
        const text = input.trim();
        const targetId = selectedId;
        if (!text || !targetId || sendingRef.current) return;

        const clientMessageId =
            typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
                ? crypto.randomUUID()
                : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

        sendingRef.current = true;
        setSending(true);
        try {
            const socket = socketRef.current || getSocket();
            socketRef.current = socket;

            let savedPayload = null;
            if (socket?.connected) {
                const ackResult = await new Promise((resolve) => {
                    let settled = false;
                    const timer = setTimeout(() => {
                        if (!settled) {
                            settled = true;
                            resolve({ timeout: true });
                        }
                    }, 4000);

                    socket.emit(
                        'admin:message',
                        {
                            conversationId: targetId,
                            text,
                            clientMessageId,
                            adminName:
                                user?.name ||
                                (language === 'en' ? 'Manager' : 'Quản lý'),
                            token: getAccessToken(),
                        },
                        (res) => {
                            if (!settled) {
                                settled = true;
                                clearTimeout(timer);
                                resolve(res || { ok: false });
                            }
                        }
                    );
                });

                if (ackResult?.ok) {
                    savedPayload = ackResult;
                } else if (
                    ackResult?.timeout ||
                    /hết hạn|quyền quản lý|expired|permission/i.test(
                        ackResult?.message || ''
                    )
                ) {
                    // Timeout or expired access token: fallback to REST (Axios handles JWT refresh) with identical clientMessageId
                    savedPayload = await sendViaRestFallback(targetId, text, clientMessageId);
                } else {
                    throw new Error(
                        ackResult?.message ||
                            t('adminSupportChat.errSendMessage')
                    );
                }
            } else {
                socket?.connect();
                savedPayload = await sendViaRestFallback(targetId, text, clientMessageId);
            }

            if (savedPayload?.message && selectedIdRef.current === targetId) {
                upsertMessage(savedPayload.message);
            }
            if (savedPayload?.conversation) {
                const conv = savedPayload.conversation;
                setConversations((prev) =>
                    prev
                        .map((c) =>
                            c.conversationId === conv.conversationId ? { ...c, ...conv } : c
                        )
                        .sort(
                            (a, b) =>
                                new Date(b.lastMessageAt || b.createdAt) -
                                new Date(a.lastMessageAt || a.createdAt)
                        )
                );
            }
            setInput('');
        } catch (err) {
            console.error('Admin send message error:', err);
            toast.error(
                err?.response?.data?.message ||
                    err?.message ||
                    t('adminSupportChat.errSendToCustomer')
            );
        } finally {
            sendingRef.current = false;
            setSending(false);
        }
    };

    const handleKeyDown = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    };

    // Quản lý chuyển đổi chế độ hội thoại (AI <-> Quản lý)
    const handleSwitchMode = (newMode) => {
        if (!selectedId) return;
        const targetId = selectedId;
        const socket = socketRef.current;
        if (socket?.connected) {
            socket.emit(
                'admin:switchMode',
                {
                    conversationId: targetId,
                    mode: newMode,
                    token: getAccessToken(),
                },
                (ack) => {
                    if (ack?.ok) {
                        setConversations((prev) =>
                            prev.map((c) =>
                                c.conversationId === targetId ? { ...c, chatMode: newMode } : c
                            )
                        );
                    }
                }
            );
            return;
        }
        Axios({
            ...SummaryApi.switch_support_conversation_mode,
            url: SummaryApi.switch_support_conversation_mode.url.replace(
                ':id',
                encodeURIComponent(targetId)
            ),
            data: { mode: newMode },
        })
            .then((res) => {
                if (res.data?.success) {
                    setConversations((prev) =>
                        prev.map((c) =>
                            c.conversationId === targetId ? { ...c, chatMode: newMode } : c
                        )
                    );
                }
            })
            .catch((err) => {
                toast.error(
                    err?.response?.data?.message ||
                        t('adminSupportChat.errSwitchMode')
                );
            });
    };

    const selectedConv = conversations.find(
        (c) => c.conversationId === selectedId
    );

    const totalUnread = Object.values(unreadMap).reduce(
        (s, v) => s + (v || 0),
        0
    );

    // Lọc danh sách conversations
    const filteredConversations = conversations.filter((c) => {
        // Tab lọc
        if (filterTab === 'manager' && c.chatMode !== 'manager') return false;
        if (filterTab === 'ai' && c.chatMode === 'manager') return false;

        // Tìm kiếm
        if (searchQuery.trim()) {
            const query = searchQuery.toLowerCase();
            const matchName = c.customerName?.toLowerCase().includes(query);
            const matchMsg = c.lastMessage?.toLowerCase().includes(query);
            return matchName || matchMsg;
        }

        return true;
    });

    const managerRequestsCount = conversations.filter(
        (c) => c.chatMode === 'manager'
    ).length;
    const aiRequestsCount = conversations.length - managerRequestsCount;

    const getCustomerInitial = (name) => {
        const trimmed = (name || '').trim();
        if (!trimmed) return null;
        const parts = trimmed.split(/\s+/);
        return parts[parts.length - 1].charAt(0).toUpperCase();
    };

    return (
        <div className="flex flex-col flex-1 min-h-0 h-full max-h-full gap-2.5 md:gap-0 w-full min-w-0">
            {/* Mobile Header Card */}
            <div className="md:hidden p-3.5 rounded-2xl border border-border/80 bg-card shadow-xs flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-11 h-11 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                        <Headphones className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-lg font-bold tracking-tight text-foreground leading-tight truncate">
                            {t('adminSupportChat.mobileTitle')}
                        </h1>
                        <div className="flex items-center gap-1.5 text-xs font-medium mt-0.5">
                            {connected ? (
                                <>
                                    <span
                                        className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span className="text-emerald-600 dark:text-emerald-400 truncate">
                                        {t('adminSupportChat.socketConnected')}
                                    </span>
                                </>
                            ) : (
                                <>
                                    <span
                                        className="w-2 h-2 rounded-full bg-destructive shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span className="text-destructive truncate">
                                        {t('adminSupportChat.socketDisconnected')}
                                    </span>
                                </>
                            )}
                        </div>
                    </div>
                </div>

                <Button
                    type="button"
                    variant="outline"
                    onClick={fetchConversations}
                    disabled={loading}
                    aria-label={t('adminSupportChat.refreshAria')}
                    className="w-10 h-10 has-[>svg]:px-0 rounded-xl border-border/80 shrink-0 cursor-pointer"
                >
                    <RefreshCw
                        className={`w-4 h-4 ${loading ? 'animate-spin text-primary' : ''}`}
                    />
                </Button>
            </div>

            {/* Master-Detail Container */}
            <div className="flex flex-1 min-h-0 h-full max-h-full md:rounded-xl md:overflow-hidden md:border md:border-border md:bg-card/30 md:shadow-xs w-full min-w-0">
                {/* LEFT: Conversation list */}
                <div
                    className={`w-full md:w-80 lg:w-[340px] xl:w-[380px] h-full min-h-0 flex-shrink-0 md:border-r md:border-border flex flex-col gap-2.5 md:gap-0 bg-transparent md:bg-card ${
                        selectedConv ? 'hidden md:flex' : 'flex'
                    }`}
                >
                    {/* Desktop Header */}
                    <div className="hidden md:flex items-center justify-between px-4 py-3 border-b border-border">
                        <div className="flex items-center gap-2">
                            <MessageSquare size={16} className="text-primary" />
                            <span className="font-semibold text-sm">
                                {t('adminSupportChat.desktopTitle')}
                            </span>
                            {totalUnread > 0 && (
                                <span className="px-1.5 py-0.5 text-[10px] font-bold bg-destructive text-destructive-foreground rounded-full">
                                    {totalUnread}
                                </span>
                            )}
                        </div>
                        <div className="flex items-center gap-2">
                            {connected ? (
                                <span
                                    className="flex items-center gap-1 text-[11px] text-emerald-500 font-medium"
                                    title={t('adminSupportChat.socketConnected')}
                                >
                                    <Wifi size={13} />
                                </span>
                            ) : (
                                <span
                                    className="flex items-center gap-1 text-[11px] text-destructive font-medium"
                                    title={t(
                                        'adminSupportChat.socketDisconnected'
                                    )}
                                >
                                    <WifiOff size={13} />
                                </span>
                            )}
                            <button
                                type="button"
                                onClick={fetchConversations}
                                aria-label={t('adminSupportChat.refreshAria')}
                                className="p-1 hover:bg-muted rounded-md text-muted-foreground hover:text-foreground transition cursor-pointer"
                                title={t('adminSupportChat.refreshTitle')}
                            >
                                <RefreshCw
                                    size={13}
                                    className={loading ? 'animate-spin' : ''}
                                />
                            </button>
                        </div>
                    </div>

                    {/* 3-Column Segmented Filter Tabs */}
                    <div className="grid grid-cols-3 gap-1 p-1 md:p-1.5 rounded-2xl md:rounded-none bg-primary/10 md:bg-muted/40 border border-border/60 md:border-0 md:border-b md:border-border text-xs shrink-0">
                        <button
                            type="button"
                            onClick={() => setFilterTab('all')}
                            className={`py-2 md:py-1.5 px-1.5 rounded-xl md:rounded-lg transition cursor-pointer text-center whitespace-nowrap ${
                                filterTab === 'all'
                                    ? 'bg-card text-primary md:text-foreground font-bold md:font-semibold shadow-xs border border-border/60'
                                    : 'text-muted-foreground hover:text-foreground font-medium md:font-semibold border border-transparent'
                            }`}
                        >
                            {t('adminSupportChat.tabAll', {
                                count: conversations.length,
                            })}
                        </button>
                        <button
                            type="button"
                            onClick={() => setFilterTab('manager')}
                            className={`py-2 md:py-1.5 px-1.5 rounded-xl md:rounded-lg transition cursor-pointer text-center whitespace-nowrap inline-flex items-center justify-center gap-1 ${
                                filterTab === 'manager'
                                    ? 'bg-card text-primary md:text-foreground font-bold md:font-semibold shadow-xs border border-border/60'
                                    : 'text-muted-foreground hover:text-foreground font-medium md:font-semibold border border-transparent'
                            }`}
                        >
                            <span>
                                {t('adminSupportChat.tabDirect', {
                                    count: managerRequestsCount,
                                })}
                            </span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setFilterTab('ai')}
                            className={`py-2 md:py-1.5 px-1.5 rounded-xl md:rounded-lg transition cursor-pointer text-center whitespace-nowrap ${
                                filterTab === 'ai'
                                    ? 'bg-card text-primary md:text-foreground font-bold md:font-semibold shadow-xs border border-border/60'
                                    : 'text-muted-foreground hover:text-foreground font-medium md:font-semibold border border-transparent'
                            }`}
                        >
                            {t('adminSupportChat.tabAi', {
                                count: aiRequestsCount,
                            })}
                        </button>
                    </div>

                    {/* Search Bar */}
                    <div className="md:p-2 md:border-b md:border-border shrink-0">
                        <div className="flex items-center gap-2 px-3.5 py-2.5 md:px-2.5 md:py-1.5 bg-card md:bg-muted/50 rounded-2xl md:rounded-lg border border-border/80 md:border-input shadow-xs md:shadow-none text-xs focus-within:border-primary/60">
                            <Search
                                size={14}
                                className="text-muted-foreground flex-shrink-0"
                            />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder={t(
                                    'adminSupportChat.searchPlaceholder'
                                )}
                                className="bg-transparent outline-none flex-1 text-xs text-foreground placeholder:text-muted-foreground min-w-0"
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery('')}
                                    aria-label={t(
                                        'adminSupportChat.clearSearchAria'
                                    )}
                                    className="text-muted-foreground hover:text-foreground cursor-pointer p-0.5"
                                >
                                    <X size={13} />
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Conversation List */}
                    <div className="flex-1 min-h-0 overflow-y-auto scrollbarCustom space-y-2.5 md:space-y-0 pb-1 md:pb-0">
                        {filteredConversations.length === 0 && (
                            <div className="text-center text-xs text-muted-foreground py-10 px-4 bg-card border border-border/80 rounded-2xl shadow-xs md:bg-transparent md:border-0 md:rounded-none md:shadow-none">
                                {t('adminSupportChat.emptyList')}
                            </div>
                        )}
                        {filteredConversations.map((conv) => {
                            const isManagerMode = conv.chatMode === 'manager';
                            const isSelected = selectedId === conv.conversationId;
                            const unreadCount = unreadMap[conv.conversationId] || 0;
                            const initial = getCustomerInitial(conv.customerName);

                            return (
                                <button
                                    key={conv.conversationId}
                                    type="button"
                                    onClick={() => selectConversation(conv)}
                                    className={`w-full text-left p-3.5 md:px-3.5 md:py-2.5 rounded-2xl md:rounded-none border md:border-0 md:border-b md:border-border/60 bg-card md:bg-transparent shadow-xs md:shadow-none md:hover:bg-muted/50 transition cursor-pointer flex items-center gap-3 md:gap-2.5 ${
                                        isSelected
                                            ? 'border-primary ring-1 ring-primary/30 md:ring-0 md:bg-muted md:border-l-4 md:border-l-primary'
                                            : 'border-border/80 hover:border-primary/40'
                                    }`}
                                >
                                    {/* Avatar */}
                                    {conv.customerAvatar ? (
                                        <img
                                            src={conv.customerAvatar}
                                            alt={
                                                conv.customerName ||
                                                t('adminSupportChat.customerAlt')
                                            }
                                            className="w-11 h-11 md:w-7 md:h-7 rounded-full object-cover flex-shrink-0 border border-border/60"
                                        />
                                    ) : (
                                        <>
                                            <div className="flex md:hidden w-11 h-11 rounded-full flex-shrink-0 items-center justify-center bg-primary/15 text-primary border border-primary/20 font-bold text-sm">
                                                {initial || <User size={18} />}
                                            </div>
                                            <div
                                                className={`hidden md:flex w-7 h-7 rounded-full items-center justify-center flex-shrink-0 text-white ${
                                                    isManagerMode
                                                        ? 'bg-gradient-to-br from-emerald-500 to-teal-600'
                                                        : 'bg-gradient-to-br from-violet-500 to-indigo-600'
                                                }`}
                                            >
                                                {isManagerMode ? (
                                                    <Headphones size={12} />
                                                ) : (
                                                    <Bot size={12} />
                                                )}
                                            </div>
                                        </>
                                    )}

                                    {/* Middle: Name + mode pill + preview */}
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                            <span className="text-sm md:text-xs font-bold md:font-semibold truncate text-foreground">
                                                {conv.customerName ||
                                                    t(
                                                        'adminSupportChat.guestFallback'
                                                    )}
                                            </span>
                                            {isManagerMode ? (
                                                <span className="px-2 md:px-1.5 py-0.5 text-[10px] md:text-[9px] font-bold bg-primary/15 md:bg-amber-500/15 text-primary md:text-amber-800 dark:md:text-amber-300 rounded-full md:rounded-md shrink-0">
                                                    {t(
                                                        'adminSupportChat.modeDirect'
                                                    )}
                                                </span>
                                            ) : (
                                                <span className="px-2 md:px-1.5 py-0.5 text-[10px] md:text-[9px] font-semibold md:font-medium bg-muted md:bg-violet-500/15 text-muted-foreground md:text-violet-800 dark:md:text-violet-300 rounded-full md:rounded-md shrink-0">
                                                    {t('adminSupportChat.modeAi')}
                                                </span>
                                            )}
                                        </div>

                                        <p className="text-xs md:text-[11px] text-muted-foreground truncate mt-0.5">
                                            {conv.lastMessage ||
                                                t(
                                                    'adminSupportChat.startConversation'
                                                )}
                                        </p>

                                        <p className="hidden md:flex text-[10px] text-muted-foreground/80 mt-0.5 items-center gap-1">
                                            <Clock size={9} />
                                            {formatDate(
                                                conv.lastMessageAt ||
                                                    conv.createdAt,
                                                language
                                            )}
                                        </p>
                                    </div>

                                    {/* Right: Time + unread circular badge */}
                                    <div className="flex flex-col items-end justify-center gap-1 shrink-0">
                                        <span className="md:hidden text-[11px] font-semibold text-muted-foreground">
                                            {formatTime(
                                                conv.lastMessageAt ||
                                                    conv.createdAt,
                                                language
                                            )}
                                        </span>
                                        {unreadCount > 0 && (
                                            <span className="min-w-5 h-5 px-1.5 text-[10px] font-bold bg-primary text-primary-foreground rounded-full inline-flex items-center justify-center leading-none">
                                                {unreadCount}
                                            </span>
                                        )}
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* RIGHT: Chat panel */}
                {selectedConv ? (
                    <div className="flex-1 h-full min-h-0 flex flex-col min-w-0 w-full rounded-2xl md:rounded-none border border-border/80 md:border-0 bg-card md:bg-background shadow-xs md:shadow-none overflow-hidden">
                        {/* Chat header */}
                        <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-3 border-b border-border/80 bg-card md:bg-card/30 shrink-0">
                            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                                {/* Back button on mobile */}
                                <button
                                    type="button"
                                    onClick={() => setSelectedId(null)}
                                    aria-label={t(
                                        'adminSupportChat.backToListAria'
                                    )}
                                    className="md:hidden w-9 h-9 -ml-1 rounded-xl hover:bg-muted text-foreground flex items-center justify-center cursor-pointer flex-shrink-0"
                                    title={t('adminSupportChat.backToListTitle')}
                                >
                                    <ArrowLeft size={18} />
                                </button>

                                {/* Desktop avatar */}
                                <div
                                    className={`hidden md:flex w-9 h-9 rounded-full items-center justify-center shadow-xs text-white shrink-0 ${
                                        selectedConv.chatMode === 'manager'
                                            ? 'bg-gradient-to-br from-emerald-500 to-teal-600'
                                            : 'bg-gradient-to-br from-violet-500 to-indigo-600'
                                    }`}
                                >
                                    {selectedConv.chatMode === 'manager' ? (
                                        <Headphones size={15} />
                                    ) : (
                                        <Bot size={15} />
                                    )}
                                </div>

                                <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <p className="font-bold md:font-semibold text-sm text-foreground truncate max-w-[160px] sm:max-w-none">
                                            {selectedConv.customerName ||
                                                t(
                                                    'adminSupportChat.guestFallback'
                                                )}
                                        </p>
                                        {selectedConv.chatMode === 'manager' ? (
                                            <span className="hidden md:inline-flex px-2 py-0.5 text-[10px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 rounded-full items-center gap-1">
                                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                                                {t('adminSupportChat.modeDirect')}
                                            </span>
                                        ) : (
                                            <span className="hidden md:inline-flex px-2 py-0.5 text-[10px] font-medium bg-violet-500/15 text-violet-800 dark:text-violet-300 rounded-full items-center gap-1">
                                                <Sparkles size={10} />
                                                {t('adminSupportChat.modeAi')}
                                            </span>
                                        )}
                                    </div>

                                    {/* Mobile mode subtitle */}
                                    <p className="md:hidden text-[11px] text-muted-foreground truncate mt-0.5">
                                        {selectedConv.chatMode === 'manager'
                                            ? t(
                                                  'adminSupportChat.modeDirectSubtitle'
                                              )
                                            : t(
                                                  'adminSupportChat.modeAiSubtitle'
                                              )}
                                    </p>

                                    {/* Desktop conversation ID */}
                                    <p className="hidden md:block text-[11px] text-muted-foreground mt-0.5 truncate">
                                        ID:{' '}
                                        <span className="font-mono text-[10px]">
                                            {selectedConv.conversationId.slice(
                                                0,
                                                8
                                            )}
                                            ...
                                        </span>
                                    </p>
                                </div>
                            </div>

                            {/* Action buttons */}
                            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                                {selectedConv.chatMode === 'ai' ? (
                                    <button
                                        type="button"
                                        onClick={() => handleSwitchMode('manager')}
                                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl md:rounded-lg border border-primary/40 bg-primary/10 hover:bg-primary/20 text-primary md:border-0 md:bg-primary md:hover:bg-primary/90 md:text-primary-foreground transition cursor-pointer shadow-2xs whitespace-nowrap"
                                        title={t(
                                            'adminSupportChat.takeOverTitle'
                                        )}
                                    >
                                        <Headphones size={14} />
                                        <span>
                                            {t('adminSupportChat.takeOverBtn')}
                                        </span>
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => handleSwitchMode('ai')}
                                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl md:rounded-lg border border-border/80 bg-card hover:bg-muted text-foreground md:text-muted-foreground md:hover:text-foreground transition cursor-pointer shadow-2xs whitespace-nowrap"
                                        title={t(
                                            'adminSupportChat.returnToAiTitle'
                                        )}
                                    >
                                        <Bot size={14} className="md:hidden" />
                                        <RotateCcw
                                            size={13}
                                            className="hidden md:block"
                                        />
                                        <span>
                                            {t('adminSupportChat.returnToAiBtn')}
                                        </span>
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* Messages Body */}
                        <div className="flex-1 min-h-0 overflow-y-auto px-3.5 sm:px-5 py-3.5 sm:py-4 space-y-3 scrollbarCustom bg-background/60 md:bg-transparent">
                            {messages.length === 0 && (
                                <p className="text-center text-sm text-muted-foreground mt-10">
                                    {t('adminSupportChat.noMessages')}
                                </p>
                            )}
                            {messages.map((msg, i) => {
                                const isAi = msg.senderRole === 'ai';
                                const isAdmin = msg.senderRole === 'admin';
                                const isSystem = msg.senderRole === 'system';

                                if (isSystem) {
                                    return (
                                        <div
                                            key={msg._id || i}
                                            className="flex justify-center my-2"
                                        >
                                            <span className="text-[11px] px-3 py-1 rounded-full bg-muted text-muted-foreground border border-border/40 text-center">
                                                {msg.text}
                                            </span>
                                        </div>
                                    );
                                }

                                return (
                                    <div
                                        key={msg._id || i}
                                        className={`flex gap-2 ${
                                            isAdmin
                                                ? 'justify-end'
                                                : 'justify-start'
                                        } items-end`}
                                    >
                                        {!isAdmin && (
                                            <div
                                                className={`hidden md:flex flex-shrink-0 w-7 h-7 rounded-full items-center justify-center text-white shadow-xs ${
                                                    isAi
                                                        ? 'bg-gradient-to-br from-violet-500 to-indigo-600'
                                                        : 'bg-muted-foreground/60'
                                                }`}
                                            >
                                                {isAi ? (
                                                    <Bot size={13} />
                                                ) : (
                                                    <User size={13} />
                                                )}
                                            </div>
                                        )}

                                        <div
                                            className={`flex flex-col max-w-[85%] sm:max-w-[75%] md:max-w-[70%] ${
                                                isAdmin
                                                    ? 'items-end'
                                                    : 'items-start'
                                            }`}
                                        >
                                            <div
                                                className={`px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed shadow-2xs ${
                                                    isAdmin
                                                        ? 'bg-primary text-primary-foreground rounded-tr-sm'
                                                        : isAi
                                                          ? 'bg-violet-500/10 dark:bg-violet-500/15 text-foreground rounded-tl-sm border border-violet-500/25'
                                                          : 'bg-card md:bg-muted text-foreground rounded-tl-sm border border-border/80 md:border-transparent'
                                                }`}
                                                style={{
                                                    whiteSpace: 'pre-wrap',
                                                    wordBreak: 'break-word',
                                                }}
                                            >
                                                {/* Desktop header inside bubble */}
                                                <div
                                                    className={`hidden md:flex items-center justify-between gap-3 mb-1 text-[10px] font-semibold opacity-80 border-b pb-0.5 ${
                                                        isAdmin
                                                            ? 'border-primary-foreground/20'
                                                            : 'border-border/60'
                                                    }`}
                                                >
                                                    <span>
                                                        {isAdmin
                                                            ? t(
                                                                  'adminSupportChat.senderManager',
                                                                  {
                                                                      name:
                                                                          msg.senderName ||
                                                                          user?.name ||
                                                                          'Admin',
                                                                  }
                                                              )
                                                            : isAi
                                                              ? t(
                                                                    'adminSupportChat.senderAi'
                                                                )
                                                              : t(
                                                                    'adminSupportChat.senderCustomer',
                                                                    {
                                                                        name:
                                                                            msg.senderName ||
                                                                            selectedConv.customerName ||
                                                                            t(
                                                                                'adminSupportChat.guestShort'
                                                                            ),
                                                                    }
                                                                )}
                                                    </span>
                                                    <span>
                                                        {formatTime(
                                                            msg.createdAt,
                                                            language
                                                        )}
                                                    </span>
                                                </div>

                                                {/* Mobile AI tag */}
                                                {isAi && (
                                                    <div className="md:hidden flex items-center gap-1 text-[10px] font-semibold text-violet-700 dark:text-violet-300 mb-0.5">
                                                        <Bot size={11} />
                                                        <span>
                                                            {t(
                                                                'adminSupportChat.senderAi'
                                                            )}
                                                        </span>
                                                    </div>
                                                )}

                                                <p>
                                                    {formatChatText(msg.text)}
                                                </p>
                                            </div>

                                            {/* Mobile timestamp below bubble */}
                                            <span className="md:hidden text-[11px] font-medium text-muted-foreground mt-1 px-1">
                                                {formatTime(
                                                    msg.createdAt,
                                                    language
                                                )}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}
                            <div ref={messagesEndRef} />
                        </div>

                        {/* Input Area */}
                        <div className="px-3 sm:px-5 py-2.5 sm:py-3.5 border-t border-border/80 bg-card md:bg-card/20 shrink-0">
                            <div className="flex items-end gap-2 sm:gap-2.5">
                                <div className="flex-1 flex items-center bg-background md:bg-muted/40 rounded-xl px-3.5 py-1.5 border border-border/80 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20 min-w-0">
                                    <textarea
                                        ref={inputRef}
                                        value={input}
                                        onChange={(e) =>
                                            setInput(e.target.value)
                                        }
                                        onKeyDown={handleKeyDown}
                                        placeholder={t(
                                            'adminSupportChat.composerPlaceholder'
                                        )}
                                        rows={1}
                                        className="block w-full min-h-7 resize-none bg-transparent text-sm outline-none leading-5 py-1 max-h-24 overflow-y-auto placeholder:text-muted-foreground text-foreground"
                                    />
                                </div>
                                <button
                                    type="button"
                                    onClick={handleSend}
                                    disabled={sending || !input.trim()}
                                    aria-label={t('adminSupportChat.sendAria')}
                                    className="w-10 h-10 shrink-0 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer shadow-xs"
                                    title={t('adminSupportChat.sendTitle')}
                                >
                                    <Send size={16} />
                                </button>
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="hidden md:flex flex-1 flex-col items-center justify-center text-muted-foreground gap-3 p-4">
                        <MessageSquare size={48} className="opacity-20" />
                        <p className="text-sm">
                            {t('adminSupportChat.emptyPaneTitle')}
                        </p>
                        <p className="text-xs text-muted-foreground/80 max-w-sm text-center">
                            {t('adminSupportChat.emptyPaneDesc')}
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}
