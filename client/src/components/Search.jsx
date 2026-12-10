import React, { useEffect, useState } from 'react';
import { TypeAnimation } from 'react-type-animation';
import { IoSearch } from 'react-icons/io5';
import { GiReturnArrow } from 'react-icons/gi';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import useMobile from '../hooks/useMobile';
import { useLanguage } from '../context/LanguageContext';

const Search = ({ compact = false, className = '' }) => {
    const { t, language } = useLanguage();
    const navigate = useNavigate();
    const location = useLocation();
    const [isSearchPage, setIsSearchPage] = useState(false);
    const [isMobile] = useMobile();
    const params = useLocation();
    const searchText = new URLSearchParams(params.search).get('q') || '';
    const [inputValue, setInputValue] = useState(searchText);
    const [isTyping, setIsTyping] = useState(false);

    useEffect(() => {
        setInputValue(searchText);
    }, [searchText]);

    useEffect(() => {
        const isSearch = location.pathname === '/search';
        setIsSearchPage(isSearch);
    }, [location]);

    const redirectToSearchPage = () => {
        navigate('/search');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleOnChange = (e) => {
        const value = e.target.value;
        setInputValue(value);
        const url = value ? `/search?q=${encodeURIComponent(value)}` : '/search';
        setIsTyping(true);
        navigate(url, { replace: isSearchPage });
        setTimeout(() => {
            setIsTyping(false);
        }, 200);
    };

    return (
        <search
            className={`relative z-10 cursor-pointer ${
                compact ? 'w-full' : 'max-w-2xl container mx-auto'
            } ${className}`}
        >
            <div
                className={`${
                    compact ? 'px-3.5 h-9 sm:h-10 bg-background/80' : 'md:px-5 px-3.5 h-10 sm:h-11 liquid-glass'
                } rounded-full border border-border/80 overflow-hidden
                flex items-center text-sm text-foreground shadow-2xs group focus-within:border-primary/70 focus-within:ring-2 focus-within:ring-primary/20 transition-all duration-200`}
            >
                <div className="shrink-0 flex items-center justify-center">
                    {isMobile && isSearchPage ? (
                        <Link
                            to={'/'}
                            className="flex justify-center items-center h-8 w-8 text-foreground/70 hover:text-primary rounded-full"
                        >
                            <GiReturnArrow size={16} />
                        </Link>
                    ) : (
                        <div className="flex justify-center items-center h-full px-2 text-muted-foreground group-focus-within:text-primary transition-colors">
                            <IoSearch size={18} />
                        </div>
                    )}
                </div>
                <div className="flex-1 min-w-0 h-full outline-none flex items-center overflow-hidden">
                    {!isSearchPage ? (
                        // Not in Search Page
                        <div
                            onClick={redirectToSearchPage}
                            className="w-full h-full min-w-0 overflow-hidden flex items-center font-medium text-muted-foreground whitespace-nowrap"
                        >
                            <TypeAnimation
                                key={language}
                                sequence={[
                                    t('search.seq1'),
                                    1000,
                                    t('search.seq2'),
                                    1000,
                                    t('search.seq3'),
                                    1000,
                                    t('search.seq4'),
                                    1000,
                                    t('search.seq5'),
                                    1000,
                                ]}
                                wrapper="span"
                                className="block truncate max-w-full"
                                speed={60}
                                repeat={Infinity}
                            />
                        </div>
                    ) : (
                        // Search Page
                        <div className="relative w-full min-w-0 h-full outline-none flex items-center">
                            <input
                                type="text"
                                placeholder={t('search.placeholder')}
                                autoFocus={true}
                                className="w-full h-full bg-transparent outline-none text-foreground placeholder:text-muted-foreground text-sm font-medium"
                                value={inputValue}
                                onChange={handleOnChange}
                                spellCheck={false}
                            />
                            {isTyping && (
                                <div className="absolute right-2 top-1/2 transform -translate-y-1/2">
                                    <div className="animate-spin rounded-full h-4 w-4 border-2 border-primary border-t-transparent"></div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </search>
    );
};

export default Search;
