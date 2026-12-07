import { getStoredLanguage } from '../i18n/serverMessages';

export function formatTime(value, lang = getStoredLanguage()) {
    return value
        ? new Date(value).toLocaleString(lang === 'en' ? 'en-US' : 'vi-VN', {
              timeZone: 'Asia/Ho_Chi_Minh',
              day: '2-digit',
              month: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
          })
        : '—';
}
