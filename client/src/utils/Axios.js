import axios from "axios";
import SummaryApi, { baseURL } from "../common/SummaryApi";

let isLoggingOut = false;
// Deduplicates concurrent 401 refresh calls so parallel API requests share one refresh roundtrip
let refreshPromise = null;

// Hàm set flag từ bên ngoài
export const setIsLoggingOut = (value) => {
    isLoggingOut = value;
    if (value) refreshPromise = null;
};

// Tạo instance riêng
const Axios = axios.create({
    baseURL: baseURL,
    withCredentials: true, // gửi cookie nếu có
});

// Request interceptor
Axios.interceptors.request.use(
    (config) => {
        const accessToken = localStorage.getItem("accesstoken");
        if (accessToken) {
            config.headers.Authorization = `Bearer ${accessToken}`;
        }
        const currentLang = localStorage.getItem("restohub_lang") === "en" ? "en" : "vi";
        config.headers["Accept-Language"] = currentLang;
        return config;
    },
    (error) => Promise.reject(error)
);

// Response interceptor
Axios.interceptors.response.use(
    (response) => response,
    async (error) => {
        const originalRequest = error.config;
        const isTokenRevoked =
            error.response?.data?.code === "TOKEN_REVOKED" ||
            error.response?.data?.accountLocked === true;

        if (isTokenRevoked) {
            if (isLoggingOut) {
                return Promise.reject({ ...error, suppressToast: true });
            }

            localStorage.removeItem("accesstoken");
            localStorage.removeItem("refreshToken");

            try {
                const [{ store }, { logout }, { clearCart }, { destroySocket }] =
                    await Promise.all([
                        import("../store/store.js"),
                        import("../store/userSlice.js"),
                        import("../store/cartProduct.js"),
                        import("./socket.js"),
                    ]);
                store.dispatch(logout());
                store.dispatch(clearCart());
                destroySocket();
            } catch {
                // Ignore store dispatch failure during bootstrap
            }

            const currentPath = window.location.pathname;
            if (currentPath !== "/login") {
                window.location.href = "/login";
            }
            return Promise.reject(error);
        }

        if (error.response?.status === 401 && !originalRequest?._retry) {
            // Nếu là do logout thì bỏ qua, không redirect và không show toast
            if (isLoggingOut) {
                return Promise.reject({ ...error, suppressToast: true });
            }

            originalRequest._retry = true;
            try {
                const refreshToken = localStorage.getItem("refreshToken");
                if (refreshToken) {
                    if (!refreshPromise) {
                        refreshPromise = refreshAccessToken(refreshToken).finally(() => {
                            refreshPromise = null;
                        });
                    }
                    const newAccessToken = await refreshPromise;
                    if (newAccessToken) {
                        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
                        return Axios(originalRequest);
                    }
                }
            } catch (refreshError) {
                console.error("Refresh token failed:", refreshError);
            }

            // Refresh fail → clear token và Redux user state
            localStorage.removeItem("accesstoken");
            localStorage.removeItem("refreshToken");

            try {
                const { store } = await import("../store/store.js");
                const { logout } = await import("../store/userSlice.js");
                store.dispatch(logout());
            } catch {
                // Ignore store dispatch failure during bootstrap
            }

            const publicAuthPaths = [
                "/",
                "/login",
                "/register",
                "/registration-success",
                "/forgot-password",
                "/verification-otp",
                "/reset-password",
                "/verify-email",
            ];
            const currentPath = window.location.pathname;
            const isPublicAuthPage = publicAuthPaths.some(
                (p) => currentPath === p || (p !== "/" && currentPath.startsWith(p))
            );

            if (!isPublicAuthPage) {
                window.location.href = "/login";
            }
        }

        return Promise.reject(error);
    }
);

// Hàm refresh token
const refreshAccessToken = async (refreshToken) => {
    try {
        const response = await axios({
            ...SummaryApi.refresh_token,
            baseURL: baseURL, // Add baseURL here
            withCredentials: true,
            headers: {
                Authorization: `Bearer ${refreshToken}`,
            },
        });

        const accessToken = response.data?.data?.accessToken;
        if (accessToken) {
            localStorage.setItem("accesstoken", accessToken);
        }
        if (response.data?.data?.refreshToken) {
            localStorage.setItem("refreshToken", response.data.data.refreshToken);
        }
        return accessToken;
    } catch (error) {
        console.error("Error refreshing token:", error);
        return null;
    }
};

export default Axios;
