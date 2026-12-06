export function getVietQRBankCode(rawBank) {
    if (!rawBank || typeof rawBank !== 'string') return '';
    const b = rawBank.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (b === 'TP' || b === 'TPBANK') return 'TPB';
    return b;
}

const sepayConfig = {
    get bankName() {
        return (process.env.SEPAY_BANK_NAME || '').trim();
    },
    get accountNumber() {
        return (process.env.SEPAY_ACCOUNT_NUMBER || '').trim();
    },
    get accountName() {
        return (process.env.SEPAY_ACCOUNT_NAME || '').trim();
    },
    get apiKey() {
        return (process.env.SEPAY_API_KEY || '').trim();
    },
    isConfigured() {
        return Boolean(this.bankName && this.accountNumber && this.accountName);
    }
};

/**
 * Generates the VietQR payment URL for bank transfer.
 * Fails closed (returns empty string) when SePay bank account env vars are missing
 * so customer funds are never silently routed to a hardcoded account.
 */
export function generateVietQR(amount, memo) {
    const bank = getVietQRBankCode(sepayConfig.bankName);
    const account = sepayConfig.accountNumber.replace(/[^A-Za-z0-9]/g, '');
    const accountName = sepayConfig.accountName;
    if (!bank || !account || !accountName) {
        return '';
    }
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
        return '';
    }
    const cleanMemo = typeof memo === 'string' ? memo.trim() : '';
    const encodedName = encodeURIComponent(accountName);
    return `https://img.vietqr.io/image/${bank}-${account}-compact2.jpg?amount=${Math.round(numericAmount)}&addInfo=${encodeURIComponent(cleanMemo)}&accountName=${encodedName}`;
}

/**
 * Returns ONLY public, non-secret bank transfer display fields for frontend QR rendering.
 * Never returns SEPAY_API_KEY or internal credentials.
 */
export function getPublicPaymentConfig() {
    const bankCode = getVietQRBankCode(sepayConfig.bankName);
    const bankName = sepayConfig.bankName;
    const accountNumber = sepayConfig.accountNumber;
    const accountName = sepayConfig.accountName;
    const configured = Boolean(bankCode && accountNumber && accountName);

    if (!configured) {
        return {
            configured: false,
            bankCode: '',
            bankName: '',
            accountNumber: '',
            accountName: '',
        };
    }

    return {
        configured: true,
        bankCode,
        bankName,
        accountNumber,
        accountName,
    };
}

export default sepayConfig;
