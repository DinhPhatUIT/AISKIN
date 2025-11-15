import React, { useState, useEffect, useRef } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import type { HistoryEntry, RiskLevel, AnalysisResult } from '../types';
import HistoryList from './HistoryList';
import ResultCard from './ResultCard';
import { analyzeSkinImage, compareSkinImages, sendReportToWebhook, generateEmailConfirmationMessage } from '../services/geminiService';
import ReactMarkdown from 'react-markdown';
import LoadingSpinner from './LoadingSpinner';

interface DermaScanTabProps {
  history: HistoryEntry[];
  onAnalysisComplete: (entry: HistoryEntry) => void;
  onViewRoutine: (result: AnalysisResult) => void;
  onUpdateHistoryEntry: (entry: HistoryEntry) => void;
  userEmail: string;
}

// Helper function to fetch an image URL and convert it to base64
const imageUrlToBase64 = async (url: string): Promise<{ base64: string, mimeType: string }> => {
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

const dataUrlToGenerativePart = (dataUrl: string) => {
    if (!dataUrl.startsWith('data:image')) {
        throw new Error("Invalid data URL format");
    }
    const parts = dataUrl.split(',');
    const mimeType = parts[0].match(/:(.*?);/)?.[1];
    if (!mimeType || !parts[1]) {
        throw new Error("Invalid data URL format");
    }
    return { base64: parts[1], mimeType };
};


const riskLevelToNumber = (riskLevel: RiskLevel): number => {
    switch (riskLevel) {
        case 'High': return 3;
        case 'Medium': return 2;
        case 'Low': return 1;
        default: return 0;
    }
};

const ComparisonResultModal: React.FC<{
  entry1: HistoryEntry;
  entry2: HistoryEntry;
  comparisonResult: string;
  onClose: () => void;
}> = ({ entry1, entry2, comparisonResult, onClose }) => {
    const [olderEntry, newerEntry] = new Date(entry1.id) < new Date(entry2.id) ? [entry1, entry2] : [entry2, entry1];

    return (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={onClose}>
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto p-6 animate-fade-in-up" onClick={e => e.stopPropagation()}>
                <div className="flex justify-between items-center mb-4">
                    <h2 className="text-2xl font-bold text-gray-900">Báo cáo So sánh Tiến triển</h2>
                    <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                    </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                    <div>
                        <h3 className="font-bold text-lg text-center mb-2">Trước ({olderEntry.date})</h3>
                        <img src={olderEntry.imageUrl} alt="Before" className="rounded-xl w-full object-cover shadow-md" />
                    </div>
                    <div>
                        <h3 className="font-bold text-lg text-center mb-2">Sau ({newerEntry.date})</h3>
                        <img src={newerEntry.imageUrl} alt="After" className="rounded-xl w-full object-cover shadow-md" />
                    </div>
                </div>
                <div className="p-4 bg-gray-50 rounded-xl border">
                    <h3 className="font-bold text-lg text-brand-cyan-800 mb-2">Đánh giá của AI</h3>
                    <article className="prose prose-sm sm:prose-base max-w-none">
                        <ReactMarkdown>{comparisonResult}</ReactMarkdown>
                    </article>
                </div>
            </div>
        </div>
    )
}

const NewAnalysisView: React.FC<{ onComplete: (result: AnalysisResult, previewUrl: string, notes: string, save: boolean) => void, onCancel: () => void, historyAvailable: boolean }> = ({ onComplete, onCancel, historyAvailable }) => {
    const [mode, setMode] = useState<'upload' | 'camera'>('upload');
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [notes, setNotes] = useState<string>('');
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [saveToHistory, setSaveToHistory] = useState(true);

    const fileInputRef = useRef<HTMLInputElement>(null);
    const videoRef = useRef<HTMLVideoElement>(null);
    const [stream, setStream] = useState<MediaStream | null>(null);

    useEffect(() => {
        let currentStream: MediaStream | null = null;
        const startCamera = async () => {
          try {
            const mediaStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
            currentStream = mediaStream;
            setStream(mediaStream);
            if (videoRef.current) {
              videoRef.current.srcObject = mediaStream;
            }
          } catch (err) {
            console.error("Error accessing camera: ", err);
            setError('Không thể truy cập camera. Vui lòng cấp quyền và thử lại.');
            setMode('upload');
          }
        };

        const stopCamera = () => {
          const streamToStop = stream || currentStream;
          if (streamToStop) {
            streamToStop.getTracks().forEach(track => track.stop());
            setStream(null);
          }
        };

        if (mode === 'camera') {
          startCamera();
        } else {
          stopCamera();
        }

        return () => {
          stopCamera();
        };
    }, [mode]);

    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            if (!['image/jpeg', 'image/png'].includes(file.type)) {
                setError('Vui lòng chọn ảnh JPG hoặc PNG.');
                setPreviewUrl(null);
                return;
            }
            if (file.size > 2 * 1024 * 1024) { // 2MB
                setError('Kích thước ảnh không được vượt quá 2MB.');
                setPreviewUrl(null);
                return;
            }

            const reader = new FileReader();
            reader.onloadend = () => {
                const dataUrl = reader.result as string;
                if (dataUrl && dataUrl.startsWith('data:image')) {
                    setPreviewUrl(dataUrl);
                    setError(null);
                } else {
                    setError('Ảnh không hợp lệ, vui lòng chọn lại ảnh hoặc chụp lại.');
                    setPreviewUrl(null);
                }
            };
            reader.onerror = () => {
                setError('Không thể đọc tệp hình ảnh.');
                setPreviewUrl(null);
            };
            reader.readAsDataURL(file);
        }
    };

    const handleCapture = () => {
        if (videoRef.current) {
          const video = videoRef.current;
          const canvas = document.createElement('canvas');
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const context = canvas.getContext('2d');
          if (context) {
            context.translate(canvas.width, 0);
            context.scale(-1, 1);
            context.drawImage(video, 0, 0, canvas.width, canvas.height);
            const dataUrl = canvas.toDataURL('image/jpeg');
            if (dataUrl && dataUrl.startsWith('data:image')) {
                setPreviewUrl(dataUrl);
                setError(null);
            } else {
                setError('Ảnh không hợp lệ, vui lòng chọn lại ảnh hoặc chụp lại.');
                setPreviewUrl(null);
            }
            setMode('upload'); 
          }
        }
    };

    const handleAnalyzeClick = async () => {
        if (!previewUrl) {
            setError('Vui lòng cung cấp một hình ảnh để phân tích.');
            return;
        }
        setIsLoading(true);
        setError(null);
        try {
            const { base64, mimeType } = dataUrlToGenerativePart(previewUrl);
            const finalResult = await analyzeSkinImage(base64, mimeType, notes);
            onComplete(finalResult, previewUrl, notes, saveToHistory);
        } catch (err: any) {
            setError(err.message || 'Đã xảy ra lỗi không mong muốn.');
        } finally {
            setIsLoading(false);
        }
    };

    if (isLoading) return <LoadingSpinner message="AI đang phân tích hình ảnh của bạn..." />;

    return (
        <div className="animate-fade-in">
             <div className="flex justify-between items-center mb-6">
                <h2 className="text-3xl font-extrabold text-gray-900">Phân tích Da Mới</h2>
                 {historyAvailable && <button onClick={onCancel} className="text-sm font-semibold text-gray-600 hover:text-gray-800 bg-gray-100 px-3 py-2 rounded-lg hover:bg-gray-200 transition-colors">← Quay lại Lịch sử</button>}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12">
                <div className="space-y-6">
                    {mode === 'camera' && !previewUrl ? (
                         <div className="w-full space-y-4">
                            <video ref={videoRef} autoPlay playsInline muted className="w-full aspect-square bg-gray-900 rounded-2xl object-cover transform -scale-x-100"></video>
                            <div className="flex gap-2">
                                <button onClick={handleCapture} className="flex-grow bg-rose-500 hover:bg-rose-600 text-white font-bold py-3 px-4 rounded-xl transition-all duration-300 flex items-center justify-center space-x-2">
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path d="M2 6a2 2 0 012-2h1.586a1 1 0 00.707-.293l1.414-1.414A1 1 0 019.414 2h1.172a1 1 0 01.707.293l1.414 1.414A1 1 0 0014.414 4H16a2 2 0 012 2v8a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" /><path d="M10 12a3 3 0 100-6 3 3 0 000 6z" /></svg>
                                    <span>Chụp ảnh</span>
                                </button>
                                <button onClick={() => setMode('upload')} className="bg-gray-200 hover:bg-gray-300 text-gray-700 font-semibold py-3 px-4 rounded-xl transition-colors">Hủy</button>
                            </div>
                        </div>
                    ) : !previewUrl ? (
                         <div className="flex flex-col items-center text-center space-y-4">
                            {error && <p className="text-red-600 bg-red-50 p-3 rounded-lg text-sm w-full">{error}</p>}
                            <div className="w-full p-6 bg-gray-50 rounded-2xl border border-dashed border-gray-300 hover:border-brand-cyan-400 cursor-pointer" onClick={() => fileInputRef.current?.click()}>
                                <svg xmlns="http://www.w3.org/2000/svg" className="mx-auto h-12 w-12 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                                <p className="font-semibold text-gray-600 mt-2">Tải ảnh lên</p>
                            </div>
                             <div className="flex w-full gap-2">
                                 <button onClick={() => setMode('camera')} className="w-full flex items-center justify-center gap-2 p-3 bg-gray-100 hover:bg-gray-200 rounded-xl">📷 Dùng Camera</button>
                             </div>
                            <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept="image/png, image/jpeg, image/webp" />
                        </div>
                    ) : (
                        <>
                            <div className="w-full aspect-square rounded-2xl flex items-center justify-center p-2 bg-gray-100 relative">
                                <img src={previewUrl} alt="Preview" className="max-h-full max-w-full object-contain rounded-xl" />
                                 <button onClick={() => { setPreviewUrl(null); }} className="absolute top-3 right-3 bg-black/50 text-white rounded-full p-1.5 hover:bg-black/70 transition-colors z-10">
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                                </button>
                            </div>
                            <div>
                                <label htmlFor="notes" className="block text-base font-bold text-gray-800 mb-2">Mô tả triệu chứng (rất quan trọng)</label>
                                <textarea id="notes" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ví dụ: Vùng da này bị ngứa và đỏ 2 ngày nay, không đau, có cảm giác hơi sần..." className="w-full p-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-brand-cyan-400" />
                            </div>
                            <div className="flex items-center space-x-2 p-3 bg-gray-50 rounded-lg">
                                <input id="save-history" type="checkbox" checked={saveToHistory} onChange={(e) => setSaveToHistory(e.target.checked)} className="h-4 w-4 rounded border-gray-300 text-brand-cyan-600 focus:ring-brand-cyan-500" />
                                <label htmlFor="save-history" className="text-sm font-medium text-gray-700">Lưu kết quả vào lịch sử</label>
                            </div>
                            {error && <p className="text-red-600 bg-red-50 p-3 rounded-lg text-sm">{error}</p>}
                            <button onClick={handleAnalyzeClick} disabled={!previewUrl} className="w-full text-lg bg-gradient-to-r from-brand-cyan-500 to-brand-cyan-600 text-white font-bold py-4 px-6 rounded-xl shadow-lg hover:shadow-xl transform hover:-translate-y-0.5 disabled:bg-gray-300 disabled:from-gray-300 disabled:shadow-none disabled:transform-none disabled:cursor-not-allowed">
                                Phân tích
                            </button>
                        </>
                    )}
                </div>

                <div className="space-y-6">
                    <div>
                        <h3 className="text-lg font-bold text-gray-800">Để có kết quả tốt nhất</h3>
                         <ul className="mt-3 space-y-3 text-gray-600">
                            <li className="flex items-start gap-3"><span className="text-green-500 mt-1">✅</span><span><strong>Ánh sáng tốt:</strong> Chụp ảnh ở nơi đủ sáng, tránh bóng tối.</span></li>
                            <li className="flex items-start gap-3"><span className="text-green-500 mt-1">✅</span><span><strong>Rõ nét:</strong> Giữ camera ổn định để ảnh không bị mờ.</span></li>
                            <li className="flex items-start gap-3"><span className="text-green-500 mt-1">✅</span><span><strong>Không trang điểm:</strong> Để mặt mộc để AI phân tích chính xác nhất.</span></li>
                            <li className="flex items-start gap-3"><span className="text-green-500 mt-1">✅</span><span><strong>Chụp cận cảnh:</strong> Tập trung vào vùng da bạn quan tâm.</span></li>
                        </ul>
                    </div>
                     <div className="p-4 bg-cyan-50/70 border border-cyan-200/80 rounded-2xl">
                        <div className="flex items-start">
                            <div className="flex-shrink-0 text-cyan-500">
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" /></svg>
                            </div>
                            <div className="ml-3">
                                <h3 className="text-sm font-bold text-cyan-900">Lưu ý quan trọng</h3>
                                <div className="mt-1 text-sm text-cyan-800">
                                    <p>DermaCheck AI là một công cụ hỗ trợ sàng lọc ban đầu, không thay thế cho việc chẩn đoán của bác sĩ. Hãy luôn tham khảo ý kiến chuyên gia y tế.</p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

interface HistoryViewProps {
  history: HistoryEntry[];
  onNewAnalysis: () => void;
  onViewRoutine: (result: AnalysisResult) => void;
  onUpdateEntry: (entry: HistoryEntry) => void;
}

const HistoryView: React.FC<HistoryViewProps> = ({ history, onNewAnalysis, onViewRoutine, onUpdateEntry }) => {
    const [selectedEntry, setSelectedEntry] = useState<HistoryEntry | null>(null);
    const [isCompareMode, setIsCompareMode] = useState(false);
    const [comparisonIds, setComparisonIds] = useState<string[]>([]);
    const [isComparing, setIsComparing] = useState(false);
    const [comparisonResult, setComparisonResult] = useState<string | null>(null);
    const [comparisonError, setComparisonError] = useState<string | null>(null);

    useEffect(() => {
        if (history.length > 0 && !selectedEntry) {
            setSelectedEntry(history[0]);
        } else if (history.length > 0 && selectedEntry) {
            const updatedSelectedEntry = history.find(e => e.id === selectedEntry.id);
            setSelectedEntry(updatedSelectedEntry || history[0]);
        } else if (history.length === 0) {
            setSelectedEntry(null);
        }
    }, [history, selectedEntry]);

    const handleItemSelected = (id: string) => {
        if (isCompareMode) {
            setComparisonIds(prev => {
                if (prev.includes(id)) return prev.filter(i => i !== id);
                if (prev.length < 2) return [...prev, id];
                return [prev[1], id];
            });
        } else {
            const entry = history.find(e => e.id === id);
            if (entry) setSelectedEntry(entry);
        }
    };

    const handleStartComparison = async () => {
        if (comparisonIds.length !== 2) return;
        setIsComparing(true);
        setComparisonError(null);
        setComparisonResult(null);
        try {
            const entry1 = history.find(h => h.id === comparisonIds[0]);
            const entry2 = history.find(h => h.id === comparisonIds[1]);
            if (!entry1 || !entry2) throw new Error("Không tìm thấy mục đã chọn.");
            const [img1Data, img2Data] = await Promise.all([imageUrlToBase64(entry1.imageUrl), imageUrlToBase64(entry2.imageUrl)]);
            const result = await compareSkinImages(img1Data.base64, img1Data.mimeType, entry1.date, img2Data.base64, img2Data.mimeType, entry2.date);
            setComparisonResult(result);
        } catch (e: any) {
            setComparisonError(e.message || "Đã xảy ra lỗi khi so sánh.");
        } finally {
            setIsComparing(false);
        }
    };

    const chartData = history.slice().reverse().map(entry => {
        const maxRisk = entry.result.zones.reduce((max, zone) => Math.max(max, riskLevelToNumber(zone.riskLevel)), 0);
        return { name: new Date(entry.id).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }), 'Mức độ rủi ro': maxRisk };
    });

    return (
        <div className="space-y-10">
            {comparisonResult && (
                <ComparisonResultModal 
                    entry1={history.find(h => h.id === comparisonIds[0])!}
                    entry2={history.find(h => h.id === comparisonIds[1])!}
                    comparisonResult={comparisonResult}
                    onClose={() => setComparisonResult(null)}
                />
            )}
            <section>
                <h3 className="text-2xl font-bold text-gray-900 mb-4">Biểu đồ tiến triển</h3>
                <div className="w-full h-72 bg-gray-50/80 p-4 rounded-2xl border border-gray-200/80">
                    <ResponsiveContainer width="100%" height="100%"><LineChart data={chartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" /><XAxis dataKey="name" stroke="#6b7280" /><YAxis stroke="#6b7280" domain={[0, 4]} ticks={[1, 2, 3]} tickFormatter={(value) => ['Thấp', 'TB', 'Cao'][value-1] || ''} /><Tooltip contentStyle={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '0.75rem' }} /><Legend wrapperStyle={{ paddingTop: '20px' }} /><Line type="monotone" dataKey="Mức độ rủi ro" stroke="#0282c7" strokeWidth={3} activeDot={{ r: 8, stroke: '#bae8fd', strokeWidth: 4 }} dot={{ stroke: '#0282c7', strokeWidth: 1, r: 5 }} /></LineChart></ResponsiveContainer>
                </div>
            </section>
            <section>
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center mb-4 gap-4">
                    <h3 className="text-2xl font-bold text-gray-900">Lịch sử phân tích</h3>
                    <div className="flex gap-2">
                        <button onClick={() => { setIsCompareMode(!isCompareMode); setComparisonIds([]); }} className={`px-4 py-2 text-sm font-semibold rounded-lg transition-colors duration-200 flex items-center space-x-2 ${isCompareMode ? 'bg-red-100 text-red-700' : 'bg-brand-cyan-50 text-brand-cyan-700'}`}>So sánh</button>
                        <button onClick={onNewAnalysis} className="px-4 py-2 text-sm font-semibold rounded-lg bg-gray-100 text-gray-700">Phân tích mới</button>
                    </div>
                </div>
                {isCompareMode && (
                    <div className="p-4 bg-brand-cyan-50 rounded-xl mb-6 border border-brand-cyan-200 flex flex-col sm:flex-row items-center justify-between gap-4">
                        <div><h4 className="font-bold text-brand-cyan-800">Chế độ so sánh</h4><p className="text-sm text-brand-cyan-700">Chọn 2 mục để so sánh.</p></div>
                        <button disabled={comparisonIds.length !== 2 || isComparing} onClick={handleStartComparison} className="w-full sm:w-auto px-5 py-2.5 bg-brand-cyan-500 text-white font-bold rounded-lg shadow disabled:bg-gray-300">So sánh ({comparisonIds.length}/2)</button>
                    </div>
                )}
                {comparisonError && <p className="text-red-600 bg-red-50 p-3 rounded-lg text-sm mb-4">{comparisonError}</p>}
                <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
                    <div className="lg:col-span-2"><HistoryList history={history} onItemSelected={handleItemSelected} selectedIds={isCompareMode ? comparisonIds : (selectedEntry ? [selectedEntry.id] : [])} isCompareMode={isCompareMode} /></div>
                    <div className="lg:col-span-3">
                        {isComparing ? <LoadingSpinner message="AI đang so sánh..." /> : (isCompareMode ? (<div className="flex flex-col items-center justify-center p-8 text-center text-gray-500 bg-gray-50 rounded-xl h-full min-h-[300px]">Chọn 2 mục để so sánh</div>) : (
                            selectedEntry ? (
                                <div className="animate-fade-in space-y-6">
                                    <div className="p-4 bg-gray-50 rounded-2xl border">
                                        <h3 className="text-lg font-bold text-gray-800 mb-4 text-center">So sánh Trực quan</h3>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            <div>
                                                <h4 className="text-base font-semibold text-center mb-2 text-gray-700">Ảnh Gốc</h4>
                                                <img src={selectedEntry.imageUrl} alt="Ảnh gốc" className="rounded-2xl object-cover w-full aspect-square shadow-lg border border-gray-200" />
                                            </div>
                                            <div>
                                                <h4 className="text-base font-semibold text-center mb-2 text-gray-700">Phân tích Mụn & Heatmap</h4>
                                                <div className="relative w-full aspect-square rounded-2xl shadow-lg border bg-gray-100 overflow-hidden">
                                                    <img src={selectedEntry.imageUrl} alt="Ảnh gốc" className="block w-full h-full object-cover"/>
                                                    <img src={selectedEntry.result.heatmapImageUrl} alt="Lớp heatmap" className="absolute top-0 left-0 w-full h-full object-cover mix-blend-multiply opacity-90 pointer-events-none"/>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="pt-2"><ResultCard entry={selectedEntry} onUpdate={onUpdateEntry} /></div>
                                    
                                    {selectedEntry.notes && (<div className="p-4 bg-gray-50 rounded-xl border border-gray-200/80"><p className="font-semibold text-sm text-gray-800">Ghi chú của bạn:</p><p className="text-sm text-gray-600 italic mt-1">"{selectedEntry.notes}"</p></div>)}

                                    <div className="space-y-3 pt-6 border-t border-gray-200/80">
                                        <button onClick={() => onViewRoutine(selectedEntry.result)} className="w-full text-lg bg-gradient-to-r from-brand-cyan-500 to-brand-cyan-600 text-white font-bold py-4 px-6 rounded-xl shadow-lg">Xem Lộ trình Chăm sóc da</button>
                                        <button onClick={onNewAnalysis} className="w-full bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-3 px-4 rounded-xl">Phân tích ảnh khác</button>
                                    </div>
                                </div>
                            ) : (<div className="flex flex-col items-center justify-center p-8 text-center text-gray-500 bg-gray-50 rounded-xl h-full min-h-[300px]">Chọn một mục để xem chi tiết.</div>)
                        ))}
                    </div>
                </div>
            </section>
        </div>
    );
}

const PostAnalysisView: React.FC<{
  entry: HistoryEntry;
  userEmail: string;
  onConfirm: (save: boolean) => void;
  onUpdateHistoryEntry: (entry: HistoryEntry) => void;
  shouldSave: boolean;
}> = ({ entry, userEmail, onConfirm, onUpdateHistoryEntry, shouldSave }) => {
  const [isSending, setIsSending] = useState(false);

  const handleSendEmail = async () => {
    setIsSending(true);
    try {
      await sendReportToWebhook(entry.result, userEmail);
      const confirmationMessage = await generateEmailConfirmationMessage(entry.result);
      alert(confirmationMessage);
    } catch (error) {
      console.error('Failed to send email report:', error);
      alert('Đã có lỗi xảy ra khi gửi báo cáo qua email.');
    } finally {
      onConfirm(shouldSave);
    }
  };

  const handleSkip = () => {
    onConfirm(shouldSave);
  };

  return (
    <div className="animate-fade-in space-y-6">
        <div className="p-4 bg-gray-50 rounded-2xl border">
            <h3 className="text-lg font-bold text-gray-800 mb-4 text-center">So sánh Trực quan</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                    <h4 className="text-base font-semibold text-center mb-2 text-gray-700">Ảnh Gốc</h4>
                    <img src={entry.imageUrl} alt="Ảnh gốc" className="rounded-2xl object-cover w-full aspect-square shadow-lg border border-gray-200" />
                </div>
                <div>
                    <h4 className="text-base font-semibold text-center mb-2 text-gray-700">Phân tích Mụn & Heatmap</h4>
                     <div className="relative w-full aspect-square rounded-2xl shadow-lg border bg-gray-100 overflow-hidden">
                        <img src={entry.imageUrl} alt="Ảnh gốc" className="block w-full h-full object-cover"/>
                        <img src={entry.result.heatmapImageUrl} alt="Lớp heatmap" className="absolute top-0 left-0 w-full h-full object-cover mix-blend-multiply opacity-90 pointer-events-none"/>
                    </div>
                </div>
            </div>
        </div>
        <div className="pt-2">
            <ResultCard entry={entry} onUpdate={onUpdateHistoryEntry} />
        </div>
        <div className="p-6 bg-gray-50 rounded-2xl border text-center space-y-4">
            <h3 className="text-xl font-bold text-gray-800">Bạn có muốn nhận thông tin qua gmail chứ?</h3>
            <p className="text-gray-600">
            Nhận bản phân tích chi tiết và routine chăm sóc được cá nhân hóa gửi thẳng đến hộp thư của bạn.
            </p>
            <div className="flex justify-center gap-4">
            <button onClick={handleSkip} className="px-8 py-3 text-sm font-semibold bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors">
                Bỏ qua
            </button>
            <button onClick={handleSendEmail} disabled={isSending} className="px-8 py-3 text-sm font-semibold bg-brand-cyan-500 text-white rounded-lg hover:bg-brand-cyan-600 transition-colors disabled:bg-gray-400">
                {isSending ? 'Đang gửi...' : 'Gửi qua Gmail'}
            </button>
            </div>
        </div>
    </div>
  );
};


const DermaScanTab: React.FC<DermaScanTabProps> = ({ history, onAnalysisComplete, onViewRoutine, onUpdateHistoryEntry, userEmail }) => {
  const [view, setView] = useState<'new' | 'history' | 'result'>(history.length > 0 ? 'history' : 'new');
  const [freshAnalysisEntry, setFreshAnalysisEntry] = useState<HistoryEntry | null>(null);
  const [shouldSave, setShouldSave] = useState(true);

  const handleAnalysisComplete = (result: AnalysisResult, previewUrl: string, notes: string, save: boolean) => {
    const newEntry: HistoryEntry = {
      id: new Date().toISOString(),
      date: new Date().toLocaleString('vi-VN'),
      imageUrl: previewUrl, 
      result,
      notes,
    };
    setFreshAnalysisEntry(newEntry);
    setShouldSave(save);
    setView('result');
  };

  const handleConfirmPostAnalysis = (save: boolean) => {
    if (freshAnalysisEntry && save) {
        onAnalysisComplete(freshAnalysisEntry);
    }
    setFreshAnalysisEntry(null);
    setView(history.length > 0 || save ? 'history' : 'new');
  };

  if (view === 'new') {
    return <NewAnalysisView onComplete={handleAnalysisComplete} onCancel={() => setView('history')} historyAvailable={history.length > 0} />;
  }

  if (view === 'result' && freshAnalysisEntry) {
    return <PostAnalysisView 
        entry={freshAnalysisEntry}
        userEmail={userEmail}
        onConfirm={handleConfirmPostAnalysis}
        onUpdateHistoryEntry={onUpdateHistoryEntry}
        shouldSave={shouldSave}
    />
  }

  return <HistoryView history={history} onNewAnalysis={() => setView('new')} onViewRoutine={onViewRoutine} onUpdateEntry={onUpdateHistoryEntry} />;
};

export default DermaScanTab;