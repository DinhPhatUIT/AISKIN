
import React from 'react';

const LoadingSpinner: React.FC<{ message?: string }> = ({ message = "Đang phân tích..." }) => {
  return (
    <div className="flex flex-col items-center justify-center p-12 text-center">
      <div className="w-14 h-14 border-4 border-brand-cyan-200 border-t-brand-cyan-500 rounded-full animate-spin"></div>
      <p className="mt-5 text-brand-cyan-800 font-semibold animate-pulse">{message}</p>
    </div>
  );
};

export default LoadingSpinner;
