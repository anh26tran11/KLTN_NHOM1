import React from 'react';
import noDataImage from '../assets/nodata.png';
import { useLanguage } from '../context/LanguageContext';

const NoData = ({ message }) => {
    const { t } = useLanguage();
    const displayMessage = message !== undefined ? message : t('common.noData');
    return (
        <div className="flex flex-col items-center justify-center w-full mx-auto py-10 px-4 bg-card border border-dashed border-border/80 rounded-xl text-center gap-2">
            <img
                src={noDataImage}
                alt="No Data"
                className="w-36 sm:w-44 h-auto object-contain opacity-80 block"
            />
            {displayMessage && (
                <p className="text-muted-foreground text-xs sm:text-sm font-medium">{displayMessage}</p>
            )}
        </div>
    );
};

export default NoData;
