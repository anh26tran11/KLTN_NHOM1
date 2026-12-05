import { useState, useEffect, useRef, useCallback } from 'react';
import { useSelector } from 'react-redux';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import { getSocket } from '../utils/socket';
import { useSupportChat } from '../contexts/SupportChatContext';
import toast from 'react-hot-toast';
import {
    MessageSquare,
    Send,
    X,
    User,
    Clock,
    CheckCircle,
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

function formatTime(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    return d.toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
    });
}

function formatDate(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    return d.toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    });
}

export default function SupportChatAdmin() {
    const user = useSelector((s) => s.user);
    const { fetchUnreadCount } = useSupportChat();
    const [conversations, setConversations] = useState([]);
    const [selectedId, setSelectedId] = useState(null);
    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState('');
    const [connected, setConnected] = useState(() => Boolean(getSocket()?.connected));
    const [loading, setLoading] = useState(false);
    const [sending, setSending] = useState(false);
    const [unreadMap, setUnreadMap] = useState({});
    const [filterTab, setFilterTab] = useState('all'); // 'all' | 'manager' | 'ai' | 'closed'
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
                adminName: user?.name || 'Quản lý',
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

        const handleConvClosed = (payload) => {
            const targetId = payload?.conversationId || selectedIdRef.current;
            setConversations((prev) =>
                prev.map((c) =>
                    c.conversationId === targetId
                        ? { ...c, status: 'closed', chatMode: 'ai' }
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
        socket.on('conversation:closed', handleConvClosed);

        return () => {
            socket.off('connect', handleConnect);
            socket.off('disconnect', handleDisconnect);
            socket.off('admin:error', handleAdminError);
            socket.off('admin:messageNotification', handleMessageNotif);
            socket.off('admin:conversationUpdated', handleConvUpdated);
            socket.off('message:new', handleNewMessage);
            socket.off('mode:changed', handleModeChanged);
            socket.off('conversation:closed', handleConvClosed);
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
            toast.error(e?.response?.data?.message || 'Không thể tải lịch sử hội thoại');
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
            throw new Error(res.data?.message || 'Không thể gửi tin nhắn');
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
                            adminName: user?.name || 'Quản lý',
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
                    /hết hạn|quyền quản lý/i.test(ackResult?.message || '')
                ) {
                    // Timeout or expired access token: fallback to REST (Axios handles JWT refresh) with identical clientMessageId
                    savedPayload = await sendViaRestFallback(targetId, text, clientMessageId);
                } else {
                    throw new Error(ackResult?.message || 'Không thể gửi tin nhắn');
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
                err?.response?.data?.message || err?.message || 'Không thể gửi tin nhắn cho khách hàng'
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
                toast.error(err?.response?.data?.message || 'Không thể chuyển chế độ hội thoại');
            });
    };

    // Đóng cuộc hội thoại
    const handleClose = async () => {
        if (!selectedId) return;
        const targetId = selectedId;
        const socket = socketRef.current;
        if (socket?.connected) {
            socket.emit(
                'admin:closeConversation',
                {
                    conversationId: targetId,
                    token: getAccessToken(),
                },
                (ack) => {
                    if (ack?.ok) {
                        setConversations((prev) =>
                            prev.map((c) =>
                                c.conversationId === targetId
                                    ? { ...c, status: 'closed', chatMode: 'ai' }
                                    : c
                            )
                        );
                    }
                }
            );
            return;
        }
        try {
            const res = await Axios({
                ...SummaryApi.close_support_conversation,
                url: SummaryApi.close_support_conversation.url.replace(
                    ':id',
                    encodeURIComponent(targetId)
                ),
            });
            if (res.data?.success) {
                setConversations((prev) =>
                    prev.map((c) =>
                        c.conversationId === targetId
                            ? { ...c, status: 'closed', chatMode: 'ai' }
                            : c
                    )
                );
            }
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Không thể đóng hội thoại');
        }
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
        if (filterTab === 'closed' && c.status !== 'closed') return false;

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
        (c) => c.chatMode === 'manager' && c.status !== 'closed'
    ).length;

    return (
        <div className="flex flex-1 min-h-0 h-full max-h-full rounded-xl overflow-hidden border border-border bg-card/30 shadow-xs w-full min-w-0">
            {/* LEFT: Conversation list */}
            <div className={`w-full md:w-80 lg:w-[340px] xl:w-[380px] h-full min-h-0 flex-shrink-0 border-r border-border flex flex-col bg-card ${selectedConv ? 'hidden md:flex' : 'flex'}`}>
                {/* Header */}
                <div className="flex items-center justify-between px-4 py-3 border-b border-border">
                    <div className="flex items-center gap-2">
                        <MessageSquare
                            size={16}
                            className="text-primary"
                        />
                        <span className="font-semibold text-sm">Hội thoại khách hàng</span>
                        {totalUnread > 0 && (
                            <span className="px-1.5 py-0.5 text-[10px] font-bold bg-destructive text-destructive-foreground rounded-full">
                                {totalUnread}
                            </span>
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        {connected ? (
                            <span className="flex items-center gap-1 text-[11px] text-emerald-500 font-medium">
                                <Wifi size={13} />
                            </span>
                        ) : (
                            <span className="flex items-center gap-1 text-[11px] text-destructive font-medium">
                                <WifiOff size={13} />
                            </span>
                        )}
                        <button
                            onClick={fetchConversations}
                            className="p-1 hover:bg-muted rounded-md text-muted-foreground hover:text-foreground transition cursor-pointer"
                            title="Làm mới"
                        >
                            <RefreshCw
                                size={13}
                                className={loading ? 'animate-spin' : ''}
                            />
                        </button>
                    </div>
                </div>

                {/* Filter Tabs */}
                <div className="grid grid-cols-4 border-b border-border bg-muted/40 p-1.5 gap-1 text-xs">
                    <button
                        onClick={() => setFilterTab('all')}
                        className={`py-1.5 px-1.5 rounded-lg font-semibold transition cursor-pointer text-center whitespace-nowrap ${
                            filterTab === 'all'
                                ? 'bg-card text-foreground shadow-xs border border-border/60'
                                : 'text-muted-foreground hover:text-foreground'
                        }`}
                    >
                        Tất cả
                    </button>
                    <button
                        onClick={() => setFilterTab('manager')}
                        className={`py-1.5 px-1.5 rounded-lg font-semibold transition cursor-pointer text-center whitespace-nowrap inline-flex items-center justify-center gap-1 ${
                            filterTab === 'manager'
                                ? 'bg-card text-foreground shadow-xs border border-border/60'
                                : 'text-muted-foreground hover:text-foreground'
                        }`}
                    >
                        <span>Trực tiếp</span>
                        {managerRequestsCount > 0 && (
                            <span className="px-1.5 py-0.2 text-[9px] font-bold bg-amber-500 text-white rounded-full">
                                {managerRequestsCount}
                            </span>
                        )}
                    </button>
                    <button
                        onClick={() => setFilterTab('ai')}
                        className={`py-1.5 px-1.5 rounded-lg font-semibold transition cursor-pointer text-center whitespace-nowrap ${
                            filterTab === 'ai'
                                ? 'bg-card text-foreground shadow-xs border border-border/60'
                                : 'text-muted-foreground hover:text-foreground'
                        }`}
                    >
                        Chat AI
                    </button>
                    <button
                        onClick={() => setFilterTab('closed')}
                        className={`py-1.5 px-1.5 rounded-lg font-semibold transition cursor-pointer text-center whitespace-nowrap ${
                            filterTab === 'closed'
                                ? 'bg-card text-foreground shadow-xs border border-border/60'
                                : 'text-muted-foreground hover:text-foreground'
                        }`}
                    >
                        Đã đóng
                    </button>
                </div>

                {/* Search Bar */}
                <div className="p-2 border-b border-border">
                    <div className="flex items-center gap-2 px-2.5 py-1.5 bg-muted/50 rounded-lg border border-input text-xs">
                        <Search size={13} className="text-muted-foreground flex-shrink-0" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Tìm theo tên hoặc nội dung..."
                            className="bg-transparent outline-none flex-1 text-xs text-foreground placeholder:text-muted-foreground"
                        />
                        {searchQuery && (
                            <button
                                onClick={() => setSearchQuery('')}
                                className="text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                                <X size={12} />
                            </button>
                        )}
                    </div>
                </div>

                {/* Conversation List */}
                <div className="flex-1 min-h-0 overflow-y-auto scrollbarCustom">
                    {filteredConversations.length === 0 && (
                        <div className="text-center text-xs text-muted-foreground mt-10 px-4">
                            Không có cuộc hội thoại nào
                        </div>
                    )}
                    {filteredConversations.map((conv) => {
                        const isManagerMode = conv.chatMode === 'manager';
                        return (
                            <button
                                key={conv.conversationId}
                                onClick={() => selectConversation(conv)}
                                className={`w-full text-left px-3.5 py-2.5 border-b border-border/60 hover:bg-muted/50 transition cursor-pointer ${
                                    selectedId === conv.conversationId
                                        ? 'bg-muted border-l-4 border-l-primary'
                                        : ''
                                }`}
                            >
                                <div className="flex items-center justify-between mb-1">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                        <div
                                            className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 text-white ${
                                                isManagerMode
                                                    ? 'bg-gradient-to-br from-emerald-500 to-teal-600'
                                                    : 'bg-gradient-to-br from-violet-500 to-indigo-600'
                                            }`}
                                        >
                                            {isManagerMode ? (
                                                <Headphones size={11} />
                                            ) : (
                                                <Bot size={11} />
                                            )}
                                        </div>
                                        <span className="text-xs font-semibold truncate text-foreground">
                                            {conv.customerName || 'Khách vãng lai'}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-1 flex-shrink-0">
                                        {/* Badge chế độ */}
                                        {isManagerMode ? (
                                            <span className="px-1.5 py-0.5 text-[9px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 rounded-md">
                                                Hỗ trợ trực tiếp
                                            </span>
                                        ) : (
                                            <span className="px-1.5 py-0.5 text-[9px] font-medium bg-violet-100 text-violet-800 dark:bg-violet-950/80 dark:text-violet-300 rounded-md">
                                                Hội thoại AI
                                            </span>
                                        )}

                                        {(unreadMap[conv.conversationId] || 0) > 0 && (
                                            <span className="px-1.5 py-0.2 text-[9px] font-bold bg-destructive text-destructive-foreground rounded-full">
                                                {unreadMap[conv.conversationId]}
                                            </span>
                                        )}
                                        {conv.status === 'closed' ? (
                                            <CheckCircle
                                                size={11}
                                                className="text-muted-foreground"
                                                title="Đã đóng"
                                            />
                                        ) : (
                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                        )}
                                    </div>
                                </div>
                                <p className="text-[11px] text-muted-foreground truncate pl-7">
                                    {conv.lastMessage || 'Bắt đầu hội thoại'}
                                </p>
                                <p className="text-[10px] text-muted-foreground/80 pl-7 mt-0.5 flex items-center gap-1">
                                    <Clock size={9} />
                                    {formatDate(conv.lastMessageAt || conv.createdAt)}
                                </p>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* RIGHT: Chat panel */}
            {selectedConv ? (
                <div className={`flex-1 h-full min-h-0 flex flex-col bg-background min-w-0 w-full ${!selectedConv ? 'hidden md:flex' : 'flex'}`}>
                    {/* Chat header */}
                    <div className="flex items-center justify-between px-3 sm:px-5 py-3 border-b border-border bg-card/30">
                        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                            {/* Back button on mobile */}
                            <button
                                type="button"
                                onClick={() => setSelectedId(null)}
                                className="md:hidden p-1.5 -ml-1 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer flex-shrink-0"
                                title="Quay lại danh sách"
                            >
                                <ArrowLeft size={18} />
                            </button>
                            <div
                                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center shadow-xs text-white shrink-0 ${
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
                                <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                                    <p className="font-semibold text-xs sm:text-sm text-foreground truncate max-w-[120px] sm:max-w-none">
                                        {selectedConv.customerName || 'Khách vãng lai'}
                                    </p>
                                    {selectedConv.chatMode === 'manager' ? (
                                        <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 rounded-full flex items-center gap-1">
                                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                                            Hỗ trợ trực tiếp
                                        </span>
                                    ) : (
                                        <span className="px-2 py-0.5 text-[10px] font-medium bg-violet-100 text-violet-800 dark:bg-violet-950/80 dark:text-violet-300 rounded-full flex items-center gap-1">
                                            <Sparkles size={10} />
                                            Hội thoại AI
                                        </span>
                                    )}
                                </div>
                                <p className="text-[11px] text-muted-foreground mt-0.5 truncate max-w-[140px] sm:max-w-none">
                                    ID: <span className="font-mono text-[10px]">{selectedConv.conversationId.slice(0, 8)}...</span> • Trạng thái:{' '}
                                    {selectedConv.status === 'open' ? (
                                        <span className="text-emerald-600 font-medium">Đang mở</span>
                                    ) : (
                                        <span className="text-muted-foreground">Đã đóng</span>
                                    )}
                                </p>
                            </div>
                        </div>

                        {/* Action buttons */}
                        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                            {selectedConv.chatMode === 'ai' ? (
                                <button
                                    onClick={() => handleSwitchMode('manager')}
                                    className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-500 hover:bg-amber-600 text-white transition cursor-pointer shadow-xs whitespace-nowrap"
                                    title="Tiếp quản cuộc trò chuyện từ AI"
                                >
                                    <Headphones size={13} />
                                    <span className="hidden sm:inline">Tiếp quản hội thoại</span>
                                    <span className="sm:hidden">Tiếp quản</span>
                                </button>
                            ) : (
                                <button
                                    onClick={() => handleSwitchMode('ai')}
                                    className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition cursor-pointer whitespace-nowrap"
                                    title="Chuyển cuộc trò chuyện về cho AI"
                                >
                                    <RotateCcw size={13} />
                                    <span className="hidden sm:inline">Chuyển về cho AI</span>
                                    <span className="sm:hidden">Cho AI</span>
                                </button>
                            )}

                            {selectedConv.status === 'open' && (
                                <button
                                    onClick={handleClose}
                                    className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition cursor-pointer whitespace-nowrap"
                                    title="Đóng cuộc hội thoại"
                                >
                                    <X size={12} />
                                    <span className="hidden sm:inline">Đóng hội thoại</span>
                                    <span className="sm:hidden">Đóng</span>
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Messages Body */}
                    <div className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-3 sm:py-4 space-y-1 scrollbarCustom">
                        {messages.length === 0 && (
                            <p className="text-center text-sm text-muted-foreground mt-10">
                                Chưa có tin nhắn nào trong cuộc hội thoại này
                            </p>
                        )}
                        {messages.map((msg, i) => {
                            const isAi = msg.senderRole === 'ai';
                            const isAdmin = msg.senderRole === 'admin';
                            const isSystem = msg.senderRole === 'system';

                            if (isSystem) {
                                return (
                                    <div key={msg._id || i} className="flex justify-center my-3">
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
                                        isAdmin ? 'flex-row-reverse' : 'flex-row'
                                    } items-end mb-3`}
                                >
                                    {!isAdmin && (
                                        <div
                                            className={`flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-white shadow-xs ${
                                                isAi
                                                    ? 'bg-gradient-to-br from-violet-500 to-indigo-600'
                                                    : 'bg-muted-foreground/60'
                                            }`}
                                        >
                                            {isAi ? <Bot size={13} /> : <User size={13} />}
                                        </div>
                                    )}

                                    <div
                                        className={`max-w-[85%] sm:max-w-[70%] px-3.5 py-2 rounded-2xl text-sm leading-relaxed shadow-xs ${
                                            isAdmin
                                                ? 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white rounded-br-sm'
                                                : isAi
                                                  ? 'bg-violet-50/80 dark:bg-violet-950/40 text-violet-950 dark:text-violet-100 rounded-bl-sm border border-violet-200 dark:border-violet-800'
                                                  : 'bg-muted text-foreground rounded-bl-sm'
                                        }`}
                                        style={{
                                            whiteSpace: 'pre-wrap',
                                            wordBreak: 'break-word',
                                        }}
                                    >
                                        <div className="flex items-center justify-between gap-3 mb-1 text-[10px] font-semibold opacity-80 border-b border-black/5 dark:border-white/5 pb-0.5">
                                            <span>
                                                {isAdmin
                                                    ? `Quản lý (${msg.senderName || user?.name || 'Admin'})`
                                                    : isAi
                                                      ? 'Trợ lý AI'
                                                      : `Khách hàng (${msg.senderName || selectedConv.customerName || 'Khách'})`}
                                            </span>
                                            <span>{formatTime(msg.createdAt)}</span>
                                        </div>
                                        <p>{formatChatText(msg.text)}</p>
                                    </div>
                                </div>
                            );
                        })}
                        <div ref={messagesEndRef} />
                    </div>

                    {/* Input Area */}
                    <div className="px-3 sm:px-5 pb-3 sm:pb-4 pt-2 border-t border-border bg-card/20">
                        {selectedConv.status === 'closed' ? (
                            <div className="text-center py-2 text-xs text-muted-foreground flex items-center justify-center gap-2">
                                <CheckCircle size={14} />
                                <span>Hội thoại đã đóng. Bạn có thể gửi tin nhắn để mở lại cuộc hội thoại.</span>
                            </div>
                        ) : null}

                        <div className="flex items-end gap-2 sm:gap-2.5 bg-muted/40 rounded-xl pl-3.5 pr-2 py-1.5 border border-border focus-within:ring-2 focus-within:ring-primary/20">
                            <textarea
                                ref={inputRef}
                                value={input}
                                onChange={(e) => setInput(e.target.value)}
                                onKeyDown={handleKeyDown}
                                placeholder="Nhập tin nhắn trả lời khách hàng..."
                                rows={1}
                                className="block flex-1 min-h-8 resize-none bg-transparent text-sm outline-none leading-5 py-1.5 max-h-24 overflow-y-auto placeholder:text-muted-foreground text-foreground"
                            />
                            <button
                                onClick={handleSend}
                                disabled={sending || !input.trim()}
                                className="flex-shrink-0 w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer shadow-xs"
                                title="Gửi tin nhắn"
                            >
                                <Send size={14} />
                            </button>
                        </div>
                    </div>
                </div>
            ) : (
                <div className="hidden md:flex flex-1 flex-col items-center justify-center text-muted-foreground gap-3 p-4">
                    <MessageSquare size={48} className="opacity-20" />
                    <p className="text-sm">Chọn một hội thoại ở cột bên trái để xem và quản lý</p>
                    <p className="text-xs text-muted-foreground/80 max-w-sm text-center">
                        Tại đây Quản lý có thể theo dõi toàn bộ nội dung khách hàng trao đổi với AI, hoặc tiếp quản trả lời trực tiếp khi khách cần hỗ trợ.
                    </p>
                </div>
            )}
        </div>
    );
}
