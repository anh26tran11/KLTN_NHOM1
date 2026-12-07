import toast from "react-hot-toast";
import { getStoredLanguage, translateServerMessage } from "../i18n/serverMessages";

const AxiosToastError = (error) => {
    if (error?.suppressToast) {
        console.log('Toast suppressed for error:', error?.response?.data?.message || error?.message);
        return;
    }

    const lang = getStoredLanguage();
    const rawMessage =
        error?.response?.data?.message ||
        error?.message ||
        (typeof error === "string" ? error : null) ||
        (lang === "en" ? "An unexpected error occurred" : "Đã xảy ra lỗi không xác định");

    toast.error(translateServerMessage(rawMessage, lang));
};

export default AxiosToastError;
