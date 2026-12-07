import Swal from 'sweetalert2';
import { getStoredLanguage, translateServerMessage } from '../i18n/serverMessages';

const successAlert = (title) => {
    const lang = getStoredLanguage();
    const alert = Swal.fire({
        title: translateServerMessage(title, lang),
        icon: "success",
        confirmButtonText: lang === 'en' ? 'OK' : 'Đóng',
    });

    return alert;
};

export default successAlert;