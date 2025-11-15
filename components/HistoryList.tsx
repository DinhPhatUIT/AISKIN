import React from 'react';
import type { HistoryEntry, RiskLevel } from '../types';

interface HistoryListProps {
  history: HistoryEntry[];
  onItemSelected: (id: string) => void;
  selectedIds: string[];
  isCompareMode: boolean;
}

const getRiskRingColor = (riskLevel: RiskLevel): string => {
    switch (riskLevel) {
        case 'High': return 'ring-red-400';
        case 'Medium': return 'ring-yellow-400';
        case 'Low': return 'ring-green-400';
        default: return 'ring-gray-300';
    }
}

const getOverallRisk = (entry: HistoryEntry): RiskLevel => {
    const riskLevels = entry.result.zones.map(z => z.riskLevel);
    if (riskLevels.includes('High')) return 'High';
    if (riskLevels.includes('Medium')) return 'Medium';
    if (riskLevels.includes('Low')) return 'Low';
    return 'Unknown';
}


const HistoryList: React.FC<HistoryListProps> = ({ history, onItemSelected, selectedIds, isCompareMode }) => {
  if (history.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center text-gray-500 bg-gray-50 rounded-xl h-full">
         <svg xmlns="http://www.w3.org/2000/svg" className="h-12 w-12 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <p className="mt-4 font-semibold">Chưa có lịch sử</p>
        <p className="text-sm">Các lần phân tích sẽ được lưu tại đây.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3 pr-2 overflow-y-auto max-h-[500px] lg:max-h-[600px]">
      {history.map(entry => {
        const isSelected = selectedIds.includes(entry.id);
        const overallRisk = getOverallRisk(entry);

        return (
            <button
            key={entry.id}
            onClick={() => onItemSelected(entry.id)}
            className={`w-full text-left p-3 rounded-xl flex items-center space-x-4 transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-brand-cyan-400 ${
                isSelected ? 'bg-brand-cyan-50 shadow-md ring-2 ring-brand-cyan-300' : 'hover:bg-gray-100/60 bg-white border border-gray-200/80'
            }`}
            >
            {isCompareMode && (
                <div className={`h-5 w-5 rounded-full flex-shrink-0 flex items-center justify-center border-2 ${isSelected ? 'bg-brand-cyan-500 border-brand-cyan-500' : 'border-gray-300'}`}>
                    {isSelected && <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3 text-white" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" /></svg>}
                </div>
            )}
            <img
                src={entry.imageUrl}
                alt="Analysis thumbnail"
                className={`w-16 h-16 object-cover rounded-lg flex-shrink-0 ring-2 ring-offset-2 ${getRiskRingColor(overallRisk)}`}
            />
            <div className="flex-grow overflow-hidden">
                <p className="font-bold text-gray-800 truncate">{entry.result.overallSummary || 'Kết quả phân tích'}</p>
                <p className="text-sm text-gray-500">{entry.date}</p>
            </div>
            {!isCompareMode && (
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-400 flex-shrink-0" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" />
                </svg>
            )}
            </button>
        )
      })}
    </div>
  );
};

export default HistoryList;