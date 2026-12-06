import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { IoClose, IoExpand, IoContract } from 'react-icons/io5';
import { FaSpinner } from 'react-icons/fa';
import { useLanguage } from '../context/LanguageContext';

const ViewImage = ({ url, close }) => {
    const { t } = useLanguage();
    const [isLoading, setIsLoading] = useState(true);
    const [hasError, setHasError] = useState(false);
    const [isZoomed, setIsZoomed] = useState(false);
    const [imageSize, setImageSize] = useState({
        width: 'auto',
        height: 'auto',
    });

    const handleKeyDown = useCallback(
        (e) => {
            if (e.key === 'Escape') {
                close();
            }
        },
        [close]
    );

    useEffect(() => {
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [handleKeyDown]);

    const handleImageLoad = (e) => {
        setIsLoading(false);
        setImageSize({
            width: e.target.naturalWidth,
            height: e.target.naturalHeight,
        });
    };

    const handleImageError = () => {
        setIsLoading(false);
        setHasError(true);
    };

    const toggleZoom = () => {
        setIsZoomed(!isZoomed);
    };

    return createPortal(
        <div
            data-modal="true"
            role="dialog"
            aria-modal="true"
            aria-label={t('imageViewer.ariaLabel')}
            onClick={(e) => {
                e.stopPropagation();
                if (e.target === e.currentTarget) {
                    close();
                }
            }}
            className="fixed inset-0 bg-black/75 backdrop-blur-xs z-[60] p-5 sm:p-6 flex items-center justify-center transition-opacity duration-300"
        >
            <div
                className={`relative transition-all duration-300 ${
                    isZoomed ? 'w-[92vw] h-[90vh]' : 'max-w-4xl max-h-[88vh]'
                }`}
                onClick={(e) => e.stopPropagation()}
            >
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        close();
                    }}
                    className="absolute -top-3.5 -right-3.5 sm:-top-4 sm:-right-4 z-50 w-9 h-9 sm:w-10 sm:h-10
                        rounded-full bg-card border-2 border-border text-foreground hover:text-rose-500 hover:border-rose-500/50
                        flex items-center justify-center shadow-2xl transition-all duration-150 hover:scale-110 active:scale-95 cursor-pointer"
                    aria-label={t('imageViewer.closeEsc')}
                    title={t('imageViewer.closeEsc')}
                >
                    <IoClose size={22} />
                </button>

                <div className="relative w-full h-full liquid-glass rounded-xl overflow-hidden shadow-2xl">
                    <div className="absolute top-3 right-3 flex gap-2 z-10 text-white">
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                toggleZoom();
                            }}
                            className="p-2 bg-black/80 rounded-full shadow-md hover:opacity-80 transition-colors cursor-pointer"
                            aria-label={isZoomed ? t('imageViewer.zoomOut') : t('imageViewer.zoomIn')}
                            title={isZoomed ? t('imageViewer.zoomOut') : t('imageViewer.zoomIn')}
                        >
                            {isZoomed ? (
                                <IoContract size={20} />
                            ) : (
                                <IoExpand size={20} />
                            )}
                        </button>
                    </div>

                <div className="w-full h-full flex items-center justify-center p-4">
                    {isLoading && (
                        <div className="flex flex-col items-center justify-center p-8">
                            <FaSpinner className="animate-spin text-4xl text-gray-600 mb-2" />
                            <p className="text-gray-700">{t('imageViewer.loading')}</p>
                        </div>
                    )}

                    {hasError ? (
                        <div className="text-center p-8">
                            <p className="text-red-600 font-medium">
                                {t('imageViewer.failedTitle')}
                            </p>
                            <p className="text-gray-600 mt-2">
                                {t('imageViewer.failedDesc')}
                            </p>
                            <button
                                onClick={() => {
                                    setHasError(false);
                                    setIsLoading(true);
                                }}
                                className="mt-4 px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 transition-colors"
                            >
                                {t('common.retry')}
                            </button>
                        </div>
                    ) : (
                        <img
                            src={url}
                            alt={t('imageViewer.previewAlt')}
                            onLoad={handleImageLoad}
                            onError={handleImageError}
                            className={`max-w-full max-h-full object-contain transition-opacity duration-300 ${
                                isLoading ? 'opacity-0' : 'opacity-100'
                            }`}
                            style={
                                isZoomed
                                    ? { cursor: 'zoom-out' }
                                    : { cursor: 'zoom-in' }
                            }
                            onClick={toggleZoom}
                        />
                    )}
                </div>

                {!isLoading && !hasError && (
                    <div className="absolute bottom-4 left-0 right-0 font-bold text-center text-sm text-orange-400">
                        {imageSize.width} × {imageSize.height}px
                    </div>
                )}
                </div>
            </div>
        </div>,
        document.body
    );
};

export default React.memo(ViewImage);
