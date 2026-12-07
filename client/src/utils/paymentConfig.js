import { useState, useEffect, useCallback, useRef } from 'react';
import Axios from './Axios';
import SummaryApi from '../common/SummaryApi';
import { getStoredLanguage, translateServerMessage } from '../i18n/serverMessages';

const CONFIG_CACHE_TTL_MS = 5 * 60 * 1000;

let cachedConfig = null;
let cachedAt = 0;
let inflightPromise = null;

export function normalizeBankCode(rawBank) {
    if (!rawBank || typeof rawBank !== 'string') return '';
    const cleaned = rawBank.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned === 'TP' || cleaned === 'TPBANK') return 'TPB';
    return cleaned;
}

export function formatBankDisplayName(bankCode, bankName) {
    const code = normalizeBankCode(bankCode || bankName);
    const raw = typeof bankName === 'string' ? bankName.trim() : '';
    if (code === 'TPB') return 'TPBank (TPB)';
    if (raw && code && raw.toUpperCase() !== code) return `${raw} (${code})`;
    return raw || code;
}

export function normalizePaymentConfig(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const bankName = typeof raw.bankName === 'string' ? raw.bankName.trim() : '';
    const bankCode = normalizeBankCode(raw.bankCode || bankName);
    const accountNumber = typeof raw.accountNumber === 'string' ? raw.accountNumber.trim() : '';
    const accountName = typeof raw.accountName === 'string' ? raw.accountName.trim() : '';
    if (!bankCode || !accountNumber || !accountName) {
        return null;
    }
    return {
        configured: true,
        bankCode,
        bankName: bankName || bankCode,
        accountNumber,
        accountName,
    };
}

export function buildVietQRUrl(config, amount, memo) {
    const normalized = normalizePaymentConfig(config);
    if (!normalized) return '';
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) return '';
    const cleanMemo = typeof memo === 'string' ? memo.trim() : '';
    if (!cleanMemo) return '';
    const cleanAccount = normalized.accountNumber.replace(/[^A-Za-z0-9]/g, '');
    if (!cleanAccount) return '';
    return `https://img.vietqr.io/image/${normalized.bankCode}-${cleanAccount}-compact2.jpg?amount=${Math.round(
        numericAmount
    )}&addInfo=${encodeURIComponent(cleanMemo)}&accountName=${encodeURIComponent(
        normalized.accountName
    )}`;
}

export function clearPaymentConfigCache() {
    cachedConfig = null;
    cachedAt = 0;
}

export async function fetchPublicPaymentConfig({ forceRefresh = false } = {}) {
    const now = Date.now();
    if (!forceRefresh && cachedConfig && now - cachedAt < CONFIG_CACHE_TTL_MS) {
        return cachedConfig;
    }
    if (!forceRefresh && inflightPromise) {
        return inflightPromise;
    }

    const requestPromise = Axios({
        ...SummaryApi.get_payment_config,
    })
        .then((res) => {
            const normalized = normalizePaymentConfig(res?.data?.data);
            if (!res?.data?.success || !normalized) {
                const lang = getStoredLanguage();
                throw new Error(
                    translateServerMessage(res?.data?.message, lang) ||
                        (lang === 'en'
                            ? 'Bank transfer payment system is not fully configured.'
                            : 'Hệ thống thanh toán chuyển khoản chưa được cấu hình đầy đủ.')
                );
            }
            cachedConfig = normalized;
            cachedAt = Date.now();
            return normalized;
        })
        .catch((err) => {
            if (forceRefresh) {
                clearPaymentConfigCache();
            }
            const lang = getStoredLanguage();
            const msg =
                translateServerMessage(err?.response?.data?.message || err?.message, lang) ||
                (lang === 'en'
                    ? 'Unable to load bank account details. Please try again.'
                    : 'Không thể tải thông tin tài khoản ngân hàng. Vui lòng thử lại.');
            throw new Error(msg);
        })
        .finally(() => {
            if (inflightPromise === requestPromise) {
                inflightPromise = null;
            }
        });

    inflightPromise = requestPromise;
    return requestPromise;
}

export function usePaymentConfig({ enabled = true, initialConfig = null } = {}) {
    const seeded = normalizePaymentConfig(initialConfig);
    const [config, setConfig] = useState(seeded);
    const [loading, setLoading] = useState(Boolean(enabled && !seeded));
    const [error, setError] = useState('');
    const mountedRef = useRef(true);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    const seedKey = seeded
        ? `${seeded.bankCode}:${seeded.accountNumber}:${seeded.accountName}`
        : '';

    const loadConfig = useCallback(async (forceRefresh = false) => {
        if (!mountedRef.current) return null;
        setLoading(true);
        setError('');
        try {
            const resolved = await fetchPublicPaymentConfig({ forceRefresh });
            if (mountedRef.current) {
                setConfig(resolved);
                setError('');
            }
            return resolved;
        } catch (err) {
            if (mountedRef.current) {
                setConfig(null);
                const lang = getStoredLanguage();
                setError(
                    translateServerMessage(err?.message, lang) ||
                        (lang === 'en'
                            ? 'Unable to load bank account details. Please try again.'
                            : 'Không thể tải thông tin tài khoản ngân hàng. Vui lòng thử lại.')
                );
            }
            return null;
        } finally {
            if (mountedRef.current) {
                setLoading(false);
            }
        }
    }, []);

    useEffect(() => {
        if (!enabled) {
            setLoading(false);
            return;
        }
        if (seeded) {
            setConfig(seeded);
            setError('');
            setLoading(false);
            return;
        }
        loadConfig(false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [enabled, seedKey, loadConfig]);

    const reload = useCallback(() => loadConfig(true), [loadConfig]);

    return { config, loading, error, reload };
}
