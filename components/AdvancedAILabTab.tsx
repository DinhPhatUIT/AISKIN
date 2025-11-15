import React, { useState, useEffect, FormEvent, useRef } from 'react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import type { HistoryEntry, LifestyleData, PredictionInput, SkinPredictionResult, AdvancedAnalysisResult, AcneLabel } from '../types';
import { predictSkinFuture, generateForecastImage, performAdvancedAnalysis } from '../services/geminiService';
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


// --- Part 1: DermaPredict AI ---

const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
        return (
            <div className="p-3 bg-white/80 backdrop-blur-sm shadow-lg rounded-xl border border-gray-200">
                <p className="font-bold text-gray-800">{`Ngày ${label}`}</p>
                {payload.map((pld: any) => (
                     <p key={pld.dataKey} style={{ color: pld.color }} className="text-sm font-semibold">{`${pld.dataKey}: ${pld.value}`}</p>
                ))}
            </div>
        );
    }
    return null;
};

const PredictionResultDisplay: React.FC<{ 
    result: SkinPredictionResult; 
    baseImage: string;
    onReset: () => void;
}> = ({ result, baseImage, onReset }) => {
    const [forecastImages, setForecastImages] = useState<Record<string, 'loading' | string>>({});

    useEffect(() => {
        const generateImages = async () => {
            for (const period of result.predictionPeriods) {
                setForecastImages(prev => ({ ...prev, [period.period]: 'loading' }));
                try {
                    const { base64, mimeType } = await imageUrlToBase64(baseImage);
                    const prompt = `Dựa trên ảnh gốc, hãy tạo một hình ảnh mô phỏng mới phản ánh tình trạng da sau đây: "${period.predictedState}". Chỉ trả về hình ảnh.`;
                    const imageUrl = await generateForecastImage(base64, mimeType, prompt);
                    setForecastImages(prev => ({ ...prev, [period.period]: imageUrl }));
                } catch (error) {
                    console.error(`Failed to generate image for ${period.period}`, error);
                    setForecastImages(prev => ({ ...prev, [period.period]: baseImage })); // Fallback to base image on error
                }
            }
        };
        generateImages();
    }, [result, baseImage]);

    return (
        <div className="space-y-10 animate-fade-in">
             <div className="text-center">
                <h3 className="text-2xl font-bold text-gray-900">Báo cáo Tương lai Làn da</h3>
                <p className="text-gray-600 mt-2 max-w-3xl mx-auto">AI đã phân tích và mô phỏng sự thay đổi của làn da bạn trong 30 ngày tới.</p>
            </div>

            {/* Score & Chart */}
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-8 items-center">
                <div className="lg:col-span-2 text-center bg-gray-50 p-6 rounded-2xl border">
                    <h4 className="text-lg font-bold text-gray-800">Skin Future Score</h4>
                    <p className="text-7xl font-extrabold text-brand-cyan-600 my-2">{result.skinFutureScore}</p>
                    <p className="text-sm text-gray-600">{result.scoreExplanation}</p>
                </div>
                <div className="lg:col-span-3 w-full h-72 bg-gray-50/80 p-4 rounded-2xl border border-gray-200/80">
                   <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={result.timelineData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
                            <XAxis dataKey="day" name="Ngày" unit="" stroke="#6b7280" />
                            <YAxis stroke="#6b7280" domain={[0, 100]} />
                            <Tooltip content={<CustomTooltip />} />
                            <Legend wrapperStyle={{ paddingTop: '20px' }} />
                            <Area type="monotone" dataKey="acne" name="Mụn" stackId="1" stroke="#ef4444" fill="#fecaca" />
                            <Area type="monotone" dataKey="hydration" name="Độ ẩm" stackId="1" stroke="#3b82f6" fill="#bfdbfe" />
                            <Area type="monotone" dataKey="elasticity" name="Độ đàn hồi" stackId="1" stroke="#10b981" fill="#a7f3d0" />
                            <Area type="monotone" dataKey="tone" name="Sắc tố" stackId="1" stroke="#f59e0b" fill="#fde68a" />
                        </AreaChart>
                    </ResponsiveContainer>
                </div>
            </div>

            {/* Prediction Periods */}
            <div>
                 <h4 className="text-xl font-bold text-gray-900 mb-4">Dự báo chi tiết</h4>
                 <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {result.predictionPeriods.map(period => (
                        <div key={period.period} className="bg-white p-5 rounded-2xl border shadow-sm">
                            <h5 className="font-bold text-brand-cyan-800">{period.period}</h5>
                            <div className="w-full aspect-square my-3 rounded-lg bg-gray-100 flex items-center justify-center">
                                {forecastImages[period.period] === 'loading' ? (
                                    <div className="w-8 h-8 border-2 border-gray-200 border-t-brand-cyan-500 rounded-full animate-spin"></div>
                                ) : (
                                    <img src={forecastImages[period.period] || baseImage} alt={`Dự báo ${period.period}`} className="w-full h-full object-cover rounded-lg"/>
                                )}
                            </div>
                            <p className="text-sm text-gray-700 leading-relaxed">{period.predictedState}</p>
                            {period.potentialRisks.length > 0 && (
                                <div className="mt-3">
                                    <h6 className="text-xs font-bold text-yellow-700">Rủi ro tiềm ẩn:</h6>
                                    <div className="flex flex-wrap gap-1 mt-1">
                                    {period.potentialRisks.map(risk => (
                                        <span key={risk} className="text-xs bg-yellow-100 text-yellow-800 px-2 py-0.5 rounded-full">{risk}</span>
                                    ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    ))}
                 </div>
            </div>

             {/* Recommendations */}
             <div>
                <h4 className="text-xl font-bold text-gray-900 mb-4">Đề xuất để cải thiện</h4>
                <div className="p-5 bg-blue-50/70 rounded-2xl border border-blue-200/60 text-blue-900">
                    <ul className="space-y-2">
                        {result.recommendations.map((rec, index) => (
                            <li key={index} className="flex items-start gap-3">
                                <span className="text-blue-500 mt-1">💡</span>
                                <span>{rec}</span>
                            </li>
                        ))}
                    </ul>
                </div>
             </div>

             <button onClick={onReset} className="w-full bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-3 px-4 rounded-xl transition-colors">
                Tạo một dự báo mới
             </button>
        </div>
    )
}

const DermaPredictContent: React.FC<{ history: HistoryEntry[] }> = ({ history }) => {
    const [view, setView] = useState<'setup' | 'loading' | 'result'>('setup');
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<SkinPredictionResult | null>(null);
    
    const [selectedHistoryId, setSelectedHistoryId] = useState<string>(() => history.length > 0 ? history[0].id : '');
    const [currentRoutine, setCurrentRoutine] = useState('');
    const [environment, setEnvironment] = useState('Bình thường');
    const [lifestyle, setLifestyle] = useState<LifestyleData>({
        sleepHours: 7,
        dietAndHydration: 'Uống đủ nước, ăn nhiều rau xanh.',
        stressLevel: 'Trung bình',
        sunExposure: 'Trung bình',
    });

    const selectedEntry = history.find(h => h.id === selectedHistoryId);
    
    const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (!selectedEntry) {
            setError('Vui lòng chọn một phân tích từ lịch sử.');
            return;
        }

        setView('loading');
        setError(null);
        setResult(null);

        try {
            const { base64, mimeType } = await imageUrlToBase64(selectedEntry.imageUrl);
            
            const input: PredictionInput = {
                currentSkinState: selectedEntry.result.overallSummary,
                currentRoutine,
                lifestyleHabits: lifestyle,
                environment,
                baseImage: { base64, mimeType }
            };
            
            const predictionResult = await predictSkinFuture(input);
            setResult(predictionResult);
            setView('result');

        } catch (err: any) {
            setError(err.message || 'Đã xảy ra lỗi không mong muốn khi tạo dự báo.');
            setView('setup');
        }
    };

    if (history.length === 0) {
        return (
            <div className="text-center p-8 bg-gray-50 rounded-2xl">
                <h3 className="text-xl font-bold text-gray-800">Bắt đầu hành trình của bạn!</h3>
                <p className="text-gray-600 mt-2">Tính năng DermaPredict AI cần ít nhất một lần phân tích da để làm điểm xuất phát.</p>
                <p className="text-gray-600 mt-1">Vui lòng qua tab "DermaScan AI" để thực hiện phân tích đầu tiên.</p>
            </div>
        );
    }
    
    if (view === 'loading') {
        return <LoadingSpinner message="AI đang mô phỏng tương lai làn da của bạn..." />;
    }
    
    if (view === 'result' && result && selectedEntry) {
        return <PredictionResultDisplay result={result} baseImage={selectedEntry.imageUrl} onReset={() => setView('setup')} />;
    }

    return (
        <div className="space-y-8 animate-fade-in">
             <div className="text-center">
                <h3 className="text-2xl font-bold text-gray-900">Cài đặt Dự báo</h3>
                <p className="text-gray-600 mt-2 max-w-3xl mx-auto">
                    Cung cấp thông tin về chu trình chăm sóc và lối sống của bạn để AI dự báo và mô phỏng tương lai làn da trong 30 ngày tới.
                </p>
            </div>
            
            <form onSubmit={handleSubmit} className="space-y-6 max-w-3xl mx-auto">
                {/* Step 1 */}
                <div className="p-5 bg-gray-50 rounded-2xl border">
                    <h4 className="font-bold text-lg text-gray-800 mb-3">Bước 1: Chọn điểm xuất phát</h4>
                    <select value={selectedHistoryId} onChange={e => setSelectedHistoryId(e.target.value)} className="w-full p-3 border border-gray-300 rounded-lg">
                        {history.map(entry => (
                            <option key={entry.id} value={entry.id}>
                                {entry.date} - {entry.result.overallSummary}
                            </option>
                        ))}
                    </select>
                </div>
                
                {/* Step 2 */}
                <div className="p-5 bg-gray-50 rounded-2xl border">
                     <h4 className="font-bold text-lg text-gray-800 mb-3">Bước 2: Mô tả chu trình chăm sóc da</h4>
                     <textarea rows={4} value={currentRoutine} onChange={e => setCurrentRoutine(e.target.value)} placeholder="Ví dụ: Sáng: Sữa rửa mặt A, Toner B, Kem chống nắng C. Tối: Tẩy trang D, Sữa rửa mặt A, Serum BHA E, Kem dưỡng ẩm F." className="w-full p-3 border border-gray-300 rounded-lg"></textarea>
                </div>

                {/* Step 3 */}
                <div className="p-5 bg-gray-50 rounded-2xl border">
                     <h4 className="font-bold text-lg text-gray-800 mb-3">Bước 3: Thói quen & Môi trường sống</h4>
                     <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700">Giờ ngủ / đêm</label>
                            <input type="number" value={lifestyle.sleepHours} onChange={e => setLifestyle(p => ({...p, sleepHours: parseInt(e.target.value, 10)}))} className="w-full p-2 border border-gray-300 rounded-lg mt-1"/>
                        </div>
                         <div>
                            <label className="block text-sm font-medium text-gray-700">Môi trường sống</label>
                            <select value={environment} onChange={e => setEnvironment(e.target.value)} className="w-full p-2 border border-gray-300 rounded-lg mt-1">
                                <option>Bình thường</option>
                                <option>Nhiều bụi bẩn, ô nhiễm</option>
                                <option>Nắng gắt thường xuyên</option>
                                <option>Trong lành, ít ô nhiễm</option>
                                <option>Khô hanh</option>
                                <option>Nóng ẩm</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700">Mức độ Stress</label>
                            <select value={lifestyle.stressLevel} onChange={e => setLifestyle(p => ({...p, stressLevel: e.target.value as any}))} className="w-full p-2 border border-gray-300 rounded-lg mt-1">
                                <option>Thấp</option><option>Trung bình</option><option>Cao</option>
                            </select>
                        </div>
                         <div>
                            <label className="block text-sm font-medium text-gray-700">Tiếp xúc với nắng</label>
                            <select value={lifestyle.sunExposure} onChange={e => setLifestyle(p => ({...p, sunExposure: e.target.value as any}))} className="w-full p-2 border border-gray-300 rounded-lg mt-1">
                                <option>Thấp</option><option>Trung bình</option><option>Cao</option>
                            </select>
                        </div>
                        <div className="sm:col-span-2">
                             <label className="block text-sm font-medium text-gray-700">Chế độ ăn & uống nước</label>
                             <textarea rows={2} value={lifestyle.dietAndHydration} onChange={e => setLifestyle(p => ({...p, dietAndHydration: e.target.value}))} className="w-full p-2 border border-gray-300 rounded-lg mt-1"></textarea>
                        </div>
                     </div>
                </div>

                {error && <p className="text-red-600 bg-red-50 p-3 rounded-lg text-sm text-center">{error}</p>}
                
                <button type="submit" className="w-full text-lg bg-gradient-to-r from-brand-cyan-500 to-brand-cyan-600 hover:from-brand-cyan-600 hover:to-brand-cyan-700 text-white font-bold py-4 px-6 rounded-xl shadow-lg hover:shadow-xl transform hover:-translate-y-0.5">
                    Tạo dự báo tương lai
                </button>
            </form>
        </div>
    );
};


// --- Part 2: AI Skin Lab ---

const LABEL_COLORS: Record<AcneLabel, { name: string; color: string; bg: string; text: string; }> = {
    blackhead: { name: 'Mụn đầu đen', color: '#2C3E50', bg: 'bg-gray-700', text: 'text-white' },
    whitehead: { name: 'Mụn đầu trắng', color: '#F39C12', bg: 'bg-yellow-500', text: 'text-white' },
    papule: { name: 'Mụn sẩn', color: '#E67E22', bg: 'bg-orange-500', text: 'text-white' },
    pustule: { name: 'Mụn mủ', color: '#C0392B', bg: 'bg-red-700', text: 'text-white' },
    nodule_or_cyst: { name: 'Mụn nang/nốt', color: '#8E44AD', bg: 'bg-purple-600', text: 'text-white' },
    inflammatory_area: { name: 'Vùng viêm', color: '#3498DB', bg: 'bg-blue-500', text: 'text-white' },
    uncertain: { name: 'Chưa xác định', color: '#95A5A6', bg: 'bg-gray-400', text: 'text-white' },
};

const SkinLabResultView: React.FC<{ result: AdvancedAnalysisResult; image: string; onReset: () => void }> = ({ result, image, onReset }) => {
    return (
        <div className="space-y-8 animate-fade-in">
             <div className="text-center">
                <h3 className="text-2xl font-bold text-gray-900">Kết quả Phân tích Chuyên sâu</h3>
                <p className="text-gray-600 mt-2 max-w-3xl mx-auto">AI đã sử dụng heatmap để xác định và phân loại các vùng da quan trọng.</p>
            </div>

            <div className="p-4 bg-gray-50 rounded-2xl border">
                <h4 className="text-lg font-bold text-gray-800 mb-2">Tóm tắt của AI</h4>
                <p className="text-gray-700">{result.summary_vi}</p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div className="space-y-4">
                     <h4 className="text-lg font-bold text-gray-800">Ảnh phân tích</h4>
                    <div className="relative w-full aspect-square rounded-2xl shadow-lg border bg-gray-100">
                        <img src={image} alt="Original analysis" className="w-full h-full object-cover rounded-2xl" />
                        <div className="absolute top-0 left-0 w-full h-full" dangerouslySetInnerHTML={{ __html: result.svg_overlay }} />
                    </div>
                </div>

                <div className="space-y-4">
                    <h4 className="text-lg font-bold text-gray-800">Danh sách phát hiện ({result.detections.length})</h4>
                    <div className="space-y-3 max-h-[400px] overflow-y-auto pr-2">
                        {result.detections.length > 0 ? result.detections.map(d => (
                            <div key={d.id} className="p-4 bg-white rounded-xl border border-gray-200/80">
                                <div className="flex justify-between items-start gap-2">
                                    <h5 className="font-bold text-gray-800 flex items-center">
                                       <span className={`w-3 h-3 rounded-full mr-2`} style={{backgroundColor: LABEL_COLORS[d.label].color}}></span>
                                       {LABEL_COLORS[d.label].name}
                                    </h5>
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

const AISkinLabContent: React.FC<{ history: HistoryEntry[] }> = ({ history }) => {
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
        return <SkinLabResultView result={result} image={selectedEntry.imageUrl} onReset={() => setResult(null)} />;
    }

    return (
        <div className="space-y-8 animate-fade-in max-w-3xl mx-auto">
            <div className="text-center">
                <h3 className="text-2xl font-bold text-gray-900">Cài đặt Phân tích Chuyên sâu</h3>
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


// --- Main Component ---

const AdvancedAILabTab: React.FC<{ history: HistoryEntry[] }> = ({ history }) => {
    const [activeSubTab, setActiveSubTab] = useState<'predict' | 'lab'>('predict');

    const tabButtonClasses = (isActive: boolean) => 
        `w-1/2 py-3 px-2 text-center font-semibold text-sm sm:text-base border-b-2 transition-all duration-300 focus:outline-none focus:ring-1 focus:ring-offset-2 focus:ring-brand-cyan-300 rounded-t-lg ${
            isActive
                ? 'border-brand-cyan-500 text-brand-cyan-700 bg-white'
                : 'border-transparent text-gray-500 hover:bg-gray-100/60 hover:text-gray-800'
        }`;

    return (
        <div className="space-y-6">
            <div className="text-center">
                <h2 className="text-3xl font-extrabold text-gray-900">Advanced AI Lab</h2>
                <p className="text-gray-600 mt-2 max-w-3xl mx-auto">
                    Khám phá các công cụ AI tiên tiến để dự báo tương lai làn da và phân tích chuyên sâu các vấn đề về mụn.
                </p>
            </div>
             <div className="bg-gray-100/50 rounded-xl p-1.5 max-w-md mx-auto">
                <nav className="flex space-x-2" aria-label="Tabs">
                     <button onClick={() => setActiveSubTab('predict')} className={`flex-1 ${tabButtonClasses(activeSubTab === 'predict')}`}>
                        DermaPredict AI
                    </button>
                    <button onClick={() => setActiveSubTab('lab')} className={`flex-1 ${tabButtonClasses(activeSubTab === 'lab')}`}>
                        AI Skin Lab
                    </button>
                </nav>
            </div>

            <div className="pt-4">
                {activeSubTab === 'predict' && <DermaPredictContent history={history} />}
                {activeSubTab === 'lab' && <AISkinLabContent history={history} />}
            </div>
        </div>
    );
};

export default AdvancedAILabTab;