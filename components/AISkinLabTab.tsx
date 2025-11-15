
import React, { useState } from 'react';
import type { HistoryEntry, AdvancedAnalysisResult, AcneLabel } from '../types';
import { performAdvancedAnalysis } from '../services/geminiService';
import LoadingSpinner from './LoadingSpinner';

// Helper function to fetch an image URL and convert it to base64
const imageUrlToBase64 = async (url: string): Promise<{ base64: string, mimeType: string }> => {
    // Check if the URL is already a data URL
    if (url.startsWith('data:')) {
        const parts = url.split(',');
        const mimeMatch = parts[0].match(/:(.*?);/);
        if (!mimeMatch || !mimeMatch[1]) {
            throw new Error('Invalid data URL');
        }
        return { base64: parts[1], mimeType: mimeMatch[1] };
    }
    
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Failed to fetch image from ${url}`);
    const blob = await response.blob();
    const mimeType = blob.type;
    const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => typeof reader.result === 'string' ? resolve(reader.result.split(',')[1]) : reject('Failed to read blob as base64');
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
    return { base64, mimeType };
};

const LABEL_COLORS: Record<AcneLabel, { name: string; color: string; bg: string; text: string; }> = {
    blackhead: { name: 'Mụn đầu đen', color: '#2C3E50', bg: 'bg-gray-700', text: 'text-white' },
    whitehead: { name: 'Mụn đầu trắng', color: '#F39C12', bg: 'bg-yellow-500', text: 'text-white' },
    papule: { name: 'Mụn sẩn', color: '#E67E22', bg: 'bg-orange-500', text: 'text-white' },
    pustule: { name: 'Mụn mủ', color: '#C0392B', bg: 'bg-red-700', text: 'text-white' },
    nodule_or_cyst: { name: 'Mụn nang/nốt', color: '#8E44AD', bg: 'bg-purple-600', text: 'text-white' },
    inflammatory_area: { name: 'Vùng viêm', color: '#3498DB', bg: 'bg-blue-500', text: 'text-white' },
    uncertain: { name: 'Chưa xác định', color: '#95A5A6', bg: 'bg-gray-400', text: 'text-white' },
};

const ResultView: React.FC<{ result: AdvancedAnalysisResult; image: string; onReset: () => void }> = ({ result, image, onReset }) => {
    return (
        <div className="space-y-8 animate-fade-in">
             <div className="text-center">
                <h2 className="text-3xl font-extrabold text-gray-900">Kết quả Phân tích Chuyên sâu</h2>
                <p className="text-gray-600 mt-2 max-w-3xl mx-auto">AI đã sử dụng heatmap để xác định và phân loại các vùng da quan trọng.</p>
            </div>

            <div className="p-4 bg-gray-50 rounded-2xl border">
                <h3 className="text-lg font-bold text-gray-800 mb-2">Tóm tắt của AI</h3>
                <p className="text-gray-700">{result.summary_vi}</p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div className="space-y-4">
                     <h3 className="text-lg font-bold text-gray-800">Ảnh phân tích</h3>
                    <div className="relative w-full aspect-square rounded-2xl shadow-lg border bg-gray-100">
                        <img src={image} alt="Original analysis" className="w-full h-full object-cover rounded-2xl" />
                        <div className="absolute top-0 left-0 w-full h-full" dangerouslySetInnerHTML={{ __html: result.svg_overlay }} />
                    </div>
                </div>

                <div className="space-y-4">
                    <h3 className="text-lg font-bold text-gray-800">Danh sách phát hiện ({result.detections.length})</h3>
                    <div className="space-y-3 max-h-[400px] overflow-y-auto pr-2">
                        {result.detections.length > 0 ? result.detections.map(d => (
                            <div key={d.id} className="p-4 bg-white rounded-xl border border-gray-200/80">
                                <div className="flex justify-between items-start gap-2">
                                    <h4 className="font-bold text-gray-800 flex items-center">
                                       <span className={`w-3 h-3 rounded-full mr-2`} style={{backgroundColor: LABEL_COLORS[d.label].color}}></span>
                                       {LABEL_COLORS[d.label].name}
                                    </h4>
                                    <span className={`text-xs font-bold px-2 py-0.5 rounded-md ${LABEL_COLORS[d.label].bg} ${LABEL_COLORS[d.label].text}`}>
                                        {Math.round(d.confidence * 100)}%
                                    </span>
                                </div>
                                <p className="text-sm text-gray-600 mt-2 pl-5">{d.advice}</p>
                            </div>
                        )) : (
                            <p className="text-gray-500 p-4 text-center">Không có phát hiện nào.</p>
                        )}
                    </div>
                </div>
            </div>

            <button onClick={onReset} className="w-full bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-3 px-4 rounded-xl transition-colors">
                Phân tích ảnh khác
            </button>
        </div>
    );
};


interface AISkinLabTabProps {
  history: HistoryEntry[];
}

const AISkinLabTab: React.FC<AISkinLabTabProps> = ({ history }) => {
    const [selectedId, setSelectedId] = useState<string>(history.length > 0 ? history[0].id : '');
    const [result, setResult] = useState<AdvancedAnalysisResult | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const selectedEntry = history.find(h => h.id === selectedId);

    const handleAnalyzeClick = async () => {
        if (!selectedEntry) {
            setError("Vui lòng chọn một phân tích từ lịch sử.");
            return;
        }

        setIsLoading(true);
        setError(null);
        setResult(null);

        try {
            const [imageData, heatmapData] = await Promise.all([
                imageUrlToBase64(selectedEntry.imageUrl),
                imageUrlToBase64(selectedEntry.result.heatmapImageUrl)
            ]);
            
            const analysisResult = await performAdvancedAnalysis(
                imageData.base64,
                imageData.mimeType,
                heatmapData.base64,
                heatmapData.mimeType
            );

            setResult(analysisResult);
        } catch (err: any) {
            setError(err.message || 'Đã xảy ra lỗi không mong muốn.');
        } finally {
            setIsLoading(false);
        }
    };

    if (history.length === 0) {
        return (
            <div className="text-center p-8 bg-gray-50 rounded-2xl">
                <h3 className="text-xl font-bold text-gray-800">Bắt đầu hành trình của bạn!</h3>
                <p className="text-gray-600 mt-2">Tính năng AI Skin Lab cần ít nhất một lần phân tích da để hoạt động.</p>
                <p className="text-gray-600 mt-1">Vui lòng qua tab "DermaScan AI" để thực hiện phân tích đầu tiên.</p>
            </div>
        );
    }

    if (isLoading) {
        return <LoadingSpinner message="AI đang thực hiện phân tích chuyên sâu..." />;
    }

    if (result && selectedEntry) {
        return <ResultView result={result} image={selectedEntry.imageUrl} onReset={() => setResult(null)} />;
    }

    return (
        <div className="space-y-8 animate-fade-in max-w-3xl mx-auto">
            <div className="text-center">
                <h2 className="text-3xl font-extrabold text-gray-900">AI Skin Lab</h2>
                <p className="text-gray-600 mt-2">
                    Chọn một kết quả phân tích từ lịch sử của bạn để thực hiện phân tích chuyên sâu, xác định và phân loại chi tiết các vấn đề trên da.
                </p>
            </div>
            
            <div className="p-6 bg-gray-50 rounded-2xl border space-y-4">
                <label htmlFor="history-select" className="block text-lg font-bold text-gray-800">Chọn bản ghi phân tích</label>
                <select 
                    id="history-select"
                    value={selectedId} 
                    onChange={e => setSelectedId(e.target.value)} 
                    className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-cyan-400"
                >
                    {history.map(entry => (
                        <option key={entry.id} value={entry.id}>
                            {entry.date} - {entry.result.overallSummary}
                        </option>
                    ))}
                </select>

                {selectedEntry && (
                    <div className="flex gap-4 pt-2">
                        <img src={selectedEntry.imageUrl} alt="selected thumbnail" className="w-24 h-24 object-cover rounded-lg border" />
                        <div className="text-sm">
                            <p className="font-semibold text-gray-800">Tóm tắt:</p>
                            <p className="text-gray-600">{selectedEntry.result.overallSummary}</p>
                        </div>
                    </div>
                )}
            </div>

            {error && <p className="text-red-600 bg-red-50 p-3 rounded-lg text-sm text-center">{error}</p>}
                
            <button 
                onClick={handleAnalyzeClick}
                disabled={!selectedId}
                className="w-full text-lg bg-gradient-to-r from-brand-cyan-500 to-brand-cyan-600 hover:from-brand-cyan-600 hover:to-brand-cyan-700 text-white font-bold py-4 px-6 rounded-xl shadow-lg hover:shadow-xl transform hover:-translate-y-0.5 disabled:bg-gray-300 disabled:from-gray-300 disabled:cursor-not-allowed"
            >
                Chạy Phân tích Chuyên sâu
            </button>
        </div>
    );
};

export default AISkinLabTab;
