import banner from '@/assets/register_banner.jpg';
import { TypeAnimation } from 'react-type-animation';
import { RegisterForm } from '@/components/register/register-form';
import { Link } from 'react-router-dom';
import logo from '@/assets/logo2.png';
import LanguageToggle from '@/components/LanguageToggle';
import { useLanguage } from '@/context/LanguageContext';

export default function RegisterPage() {
    const { t, language } = useLanguage();

    return (
        <div className="grid min-h-svh relative">
            <div className="overflow-hidden grid lg:grid-cols-2">
                <div
                    className="hidden bg-muted lg:grid relative overflow-hidden"
                    style={{
                        backgroundImage: `url(${banner})`,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                        backgroundRepeat: 'no-repeat',
                    }}
                >
                    <div className="absolute inset-0 bg-black/35" />
                    <div className="relative z-10 flex flex-col gap-4 p-6 md:p-10">
                        <div className="flex justify-center gap-2 md:justify-start mb-2">
                            <Link
                                to="/"
                                className="flex items-center gap-2 font-bold text-lg text-white drop-shadow"
                            >
                                <img
                                    src={logo}
                                    alt="Logo"
                                    width={30}
                                    height={30}
                                />
                                RestoHub
                            </Link>
                        </div>
                        <div className="px-4 py-2 text-foreground font-bold text-2xl flex flex-1 items-center justify-center">
                            <h1 className="px-6 py-3 text-foreground bg-card/90 backdrop-blur-md border border-border/60 rounded-2xl shadow-xl min-w-[340px] text-center">
                                <TypeAnimation
                                    key={language}
                                    sequence={[
                                        t('auth.register.bannerLine1'),
                                        2000,
                                        t('auth.register.bannerLine2'),
                                        2000,
                                    ]}
                                    wrapper="span"
                                    speed={65}
                                    repeat={Infinity}
                                />
                            </h1>
                        </div>
                    </div>
                </div>
                <div className="flex flex-col gap-4 p-6 md:p-10">
                    <div className="flex items-center justify-between lg:justify-end gap-2 mb-2">
                        <Link
                            to="/"
                            className="lg:hidden flex items-center gap-2 font-bold text-lg"
                        >
                            <img src={logo} alt="Logo" width={30} height={30} />
                            RestoHub
                        </Link>
                        <LanguageToggle compact />
                    </div>
                    <div className="flex flex-1 items-center justify-center">
                        <div className="w-full max-w-md bg-card/90 backdrop-blur-md border border-border/80 rounded-2xl p-6 sm:p-8 shadow-lg">
                            <RegisterForm />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
