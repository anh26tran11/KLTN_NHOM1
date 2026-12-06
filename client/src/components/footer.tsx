'use client';

import { useEffect, useState } from 'react';
import {
    Instagram,
    Twitter,
    Youtube,
    MessageCircle,
    Phone,
    Mail,
    MapPin,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';

interface FooterContent {
    tagline: string;
    copyright: string;
}

const defaultContent: FooterContent = {
    tagline: '',
    copyright: '© 2025 — RestoHub Restaurant',
};

export function Footer() {
    const { t, language } = useLanguage();
    const [content, setContent] = useState<FooterContent>(defaultContent);

    useEffect(() => {
        const savedContent = localStorage.getItem('restaurant-content');
        if (savedContent) {
            try {
                const parsed = JSON.parse(savedContent);
                if (parsed.footer) {
                    setContent(parsed.footer);
                }
            } catch (error) {
                console.error('Error parsing saved content:', error);
            }
        }
    }, []);

    return (
        <section className="liquid-glass-menu mt-12">
            {/* Footer */}
            <footer className="border-t border-border/70 pb-20 md:pb-10 text-foreground">
                <div className="container mx-auto px-4 py-10 sm:py-12">
                    <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr]">
                        {/* Brand */}
                        <div className="space-y-3 sm:col-span-2 lg:col-span-1">
                            <div className="flex items-center gap-2">
                                <span className="text-xl font-bold text-orange-600 dark:text-orange-400">
                                    🍽️ RestoHub Restaurant
                                </span>
                            </div>
                            <p className="max-w-md text-sm text-muted-foreground leading-relaxed">
                                {language === 'en' ? t('footer.tagline') : (content.tagline || t('footer.tagline'))}
                            </p>
                        </div>

                        {/* Quick Links */}
                        <div>
                            <h5 className="mb-3 text-xs font-bold uppercase tracking-widest text-orange-600 dark:text-orange-400">
                                {t('footer.explore')}
                            </h5>
                            <ul className="space-y-2.5 text-sm text-foreground/85">
                                <li>
                                    <Link
                                        to="/"
                                        className="hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
                                    >
                                        {t('footer.home')}
                                    </Link>
                                </li>
                                <li>
                                    <Link
                                        to="/products"
                                        className="hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
                                    >
                                        {t('footer.menu')}
                                    </Link>
                                </li>
                                <li>
                                    <Link
                                        to="/booking"
                                        className="hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
                                    >
                                        {t('footer.onlineBooking')}
                                    </Link>
                                </li>
                                <li>
                                    <Link
                                        to="/search"
                                        className="hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
                                    >
                                        {t('footer.searchDishes')}
                                    </Link>
                                </li>
                            </ul>
                        </div>

                        {/* Contact & Social */}
                        <div className="space-y-4">
                            <div>
                                <h5 className="mb-3 text-xs font-bold uppercase tracking-widest text-orange-600 dark:text-orange-400">
                                    {t('footer.contact')}
                                </h5>
                                <div className="space-y-2.5 text-sm text-foreground/85">
                                    <div className="flex items-center gap-2.5">
                                        <Phone className="h-4 w-4 text-orange-600 dark:text-orange-400 shrink-0" />
                                        <span>+84 123 456 789</span>
                                    </div>
                                    <div className="flex items-center gap-2.5">
                                        <Mail className="h-4 w-4 text-orange-600 dark:text-orange-400 shrink-0" />
                                        <span>contact@restohub.vn</span>
                                    </div>
                                    <div className="flex items-center gap-2.5">
                                        <MapPin className="h-4 w-4 text-orange-600 dark:text-orange-400 shrink-0" />
                                        <span>123 Duy Tân, TP. Đà Nẵng</span>
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center gap-3 pt-1">
                                <a
                                    href="https://instagram.com/restohub"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="h-9 w-9 rounded-full border border-border/80 bg-card hover:bg-orange-500/10 hover:border-orange-500/40 hover:text-orange-600 dark:hover:text-orange-400 flex items-center justify-center transition-colors"
                                    aria-label="Follow RestoHub on Instagram"
                                >
                                    <Instagram className="h-4 w-4" />
                                </a>
                                <a
                                    href="https://twitter.com/restohub"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="h-9 w-9 rounded-full border border-border/80 bg-card hover:bg-orange-500/10 hover:border-orange-500/40 hover:text-orange-600 dark:hover:text-orange-400 flex items-center justify-center transition-colors"
                                    aria-label="Follow RestoHub on Twitter"
                                >
                                    <Twitter className="h-4 w-4" />
                                </a>
                                <a
                                    href="https://youtube.com/@restohub"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="h-9 w-9 rounded-full border border-border/80 bg-card hover:bg-orange-500/10 hover:border-orange-500/40 hover:text-orange-600 dark:hover:text-orange-400 flex items-center justify-center transition-colors"
                                    aria-label="Subscribe to RestoHub on YouTube"
                                >
                                    <Youtube className="h-4 w-4" />
                                </a>
                            </div>
                        </div>
                    </div>

                    {/* Bottom bar */}
                    <div className="mt-8 flex flex-col items-center justify-between gap-3 border-t border-border/70 pt-6 text-xs text-muted-foreground sm:flex-row">
                        <p>{content.copyright}</p>
                        <p>{t('footer.bottomRight')}</p>
                    </div>
                </div>
            </footer>
        </section>
    );
}
