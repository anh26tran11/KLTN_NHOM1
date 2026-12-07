import React, {
    createContext,
    useContext,
    useState,
    useEffect,
    useCallback,
    useRef,
} from 'react';
import { useSelector } from 'react-redux';
import { getSocket } from '../utils/socket';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import { toast } from 'react-hot-toast';
import { getStoredLanguage } from '../i18n/serverMessages';

const SupportChatContext = createContext();

export const useSupportChat = () => useContext(SupportChatContext);

export const SupportChatProvider = ({ children }) => {
    const user = useSelector((state) => state.user);
    const [unreadCount, setUnreadCount] = useState(0);
    const [lastNotification, setLastNotification] = useState(null);
    const socketRef = useRef(null);

    const fetchUnreadCount = useCallback(async () => {
        if (user.role !== 'MANAGER') return;
        try {
            const res = await Axios({
                ...SummaryApi.get_support_conversations,
            });
            if (res.data?.success) {
                const total = res.data.data.reduce(
                    (sum, conv) => sum + (conv.unreadByAdmin || 0),
                    0
                );
                setUnreadCount(total);
            }
        } catch (error) {
            console.error('Error fetching unread support count:', error);
        }
    }, [user.role]);

    useEffect(() => {
        if (user.role !== 'MANAGER') return;

        fetchUnreadCount();

        const socket = getSocket();
        socketRef.current = socket;
        if (!socket.connected) socket.connect();

        const joinAdminRoom = () => {
            socket.emit('admin:join', {
                adminName: user.name,
                token: localStorage.getItem('accesstoken') || '',
            });
        };
        if (socket.connected) {
            joinAdminRoom();
        }

        const handleMessageNotif = ({
            customerName,
            lastMessage,
            conversationId,
        }) => {
            fetchUnreadCount();

            setLastNotification({
                customerName,
                lastMessage,
                conversationId,
            });

            // Show toast if not on the chat page
            if (window.location.pathname !== '/dashboard/support-chat') {
                const isEn = getStoredLanguage() === 'en';
                toast.success(
                    isEn
                        ? `New message from ${customerName}: "${lastMessage}"`
                        : `Tin nhắn mới từ ${customerName}: "${lastMessage}"`,
                    {
                        duration: 4000,
                        icon: '💬',
                    }
                );
            }
        };

        const handleNewConv = () => {
            fetchUnreadCount();
        };

        socket.on('connect', joinAdminRoom);
        socket.on('admin:messageNotification', handleMessageNotif);
        socket.on('admin:newConversation', handleNewConv);

        return () => {
            socket.off('connect', joinAdminRoom);
            socket.off('admin:messageNotification', handleMessageNotif);
            socket.off('admin:newConversation', handleNewConv);
        };
    }, [user.role, user.name, fetchUnreadCount]);

    const markAllReadForConv = (count) => {
        setUnreadCount((prev) => Math.max(0, prev - count));
    };

    return (
        <SupportChatContext.Provider
            value={{
                unreadCount,
                lastNotification,
                fetchUnreadCount,
                markAllReadForConv,
            }}
        >
            {children}
        </SupportChatContext.Provider>
    );
};
