import React from 'react';
import noDataImage from '../assets/nodata.png';

const NoData = ({ message = 'Chưa có dữ liệu' }) => {
    return (
        <div className="flex flex-col items-center justify-center w-full mx-auto py-10 px-4 bg-card border border-dashed border-border/80 rounded-xl text-center gap-2">
            <img
                src={noDataImage}
                alt="No Data"
                className="w-36 sm:w-44 h-auto object-contain opacity-80 block"
            />
            {message && (
                <p className="text-muted-foreground text-xs sm:text-sm font-medium">{message}</p>
            )}
        </div>
    );
};

export default NoData;
