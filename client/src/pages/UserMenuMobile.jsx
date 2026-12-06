import React from 'react';
import UserMenu from '../components/UserMenu';
import { FaLongArrowAltLeft } from 'react-icons/fa';
import { useLanguage } from '../context/LanguageContext';

const UserMenuMobile = () => {
    const { t } = useLanguage();

    return (
        <section className="bg-background text-foreground min-h-screen w-full py-4 sm:py-6 px-3 sm:px-4">
            <div className="container max-w-md mx-auto pb-4 flex flex-col gap-3">
                <button
                    type="button"
                    onClick={() => window.history.back()}
                    className="inline-flex items-center gap-2 self-start text-sm font-semibold text-foreground hover:text-primary transition-colors py-1 px-1 cursor-pointer"
                    aria-label={t('userMenu.back')}
                >
                    <FaLongArrowAltLeft size={18} />
                    <span>{t('userMenu.back')}</span>
                </button>
                <div className="w-full min-w-0">
                    <UserMenu />
                </div>
            </div>
        </section>
    );
};

export default UserMenuMobile;
