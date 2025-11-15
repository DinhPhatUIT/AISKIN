
import React, { useState, useRef, useEffect } from 'react';
import { analyzeIngredients } from '../services/geminiService';
import type { IngredientAnalysisResult, UserProfileForIngredients, Ingredient, HistoryEntry } from '../types';
import LoadingSpinner from './LoadingSpinner';
import ReactMarkdown from 'react-markdown';

interface IngredientAITabProps {
  history: HistoryEntry[];
}

const fileToGenerativePart = async (file: File) => {
  const base64EncodedDataPromise = new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result.split(',')[1]);
      }
    };
    reader.readAsDataURL(file);
  });
  return {
    base64: await base64EncodedDataPromise,
    mimeType: file.type
  };
};

const ResultDisplay: React.FC<{ result: IngredientAnalysisResult; onReset: () => void }> = ({ result, onReset }) => {
    
    const getEwgRiskColor = (score: number) => {
        if (score >= 7) return { bg: 'bg-red-100', text: 'text-red-800' };
        if (score >= 3) return { bg: 'bg-yellow-100', text: 'text-yellow-800' };
        return { bg: 'bg-green-100', text: 'text-green-800' };
    };

    const getOverallScoreColor = (score: number) => {
        if (score < 50) return 'text-red-500';
        if (score < 80) return 'text-yellow-500';
        return 'text-green-500';
    };

    return (
        <div className="space-y-8 animate-fade-in">
            <div className="text-center">
                <h2 className="text-3xl font-extrabold text-gray-900">🧪 Phân tích Thành phần AI</h2>
                <p className="text-gray-600 mt-2 max-w-2xl mx-auto">
                    AI đã quét và đánh giá danh sách thành phần dựa trên hồ sơ da của bạn.
                </p>
            </div>
            
            {/* Section 1: Ingredient Table */}
            <div>
                <h3 className="text-xl font-bold text-gray-900 mb-4">Phần 1 – Bảng phân tích Thành phần</h3>
                <div className="overflow-x-auto bg-gray-50/80 p-1 sm:p-2 rounded-2xl border border-gray-200/80">
                    <table className="min-w-full divide-y divide-gray-200">
                        <thead className="bg-gray-100/80">
                            <tr>
                                <th scope="col" className="px-4 py-3 text-left text-xs font-bold text-gray-600 uppercase tracking-wider">Thành phần</th>
                                <th scope="col" className="px-4 py-3 text-left text-xs font-bold text-gray-600 uppercase tracking-wider">Chức năng</th>
                                <th scope="col" className="px-4 py-3 text-left text-xs font-bold text-gray-600 uppercase tracking-wider">EWG</th>
                                <th scope="col" className="px-4 py-3 text-left text-xs font-bold text-gray-600 uppercase tracking-wider">Ghi chú</th>
                            </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-200">
                            {result.ingredientTable.map((item, index) => {
                                const ewgColor = getEwgRiskColor(item.ewgScore);
                                return (
                                <tr key={index}>
                                    <td className="px-4 py-4 whitespace-normal text-sm font-medium text-gray-900">{item.name}</td>
                                    <td className="px-4 py-4 whitespace-normal text-sm text-gray-600">{item.func}</td>
                                    <td className="px-4 py-4 whitespace-nowrap text-sm font-bold">
                                         <span className={`px-2 py-1 rounded-md text-xs ${ewgColor.bg} ${ewgColor.text}`}>{item.ewgScore}</span>
                                    </td>
                                    <td className="px-4 py-4 whitespace-normal text-sm text-gray-600">
                                        <span className="font-bold">{item.riskLevel}</span> {item.note}
                                    </td>
                                </tr>
                            )})}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Section 2: AI Safety Summary */}
            <div>
                 <h3 className="text-xl font-bold text-gray-900 mb-4">Phần 2 – Tóm tắt An toàn của AI</h3>
                 <div className="bg-white p-6 rounded-2xl border border-gray-200/80 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-6">
                    <div className="text-center">
                        <p className="text-sm font-medium text-gray-600">Điểm an toàn tổng thể</p>
                        <p className={`text-6xl font-extrabold ${getOverallScoreColor(result.safetySummary.score)}`}>{result.safetySummary.score}<span className="text-3xl text-gray-400">/100</span></p>
                    </div>
                    <div className="flex-1 text-center sm:text-left">
                         <h4 className="font-bold text-lg text-gray-800">Kết luận Tương thích</h4>
                         <p className="text-gray-600 mt-1">{result.safetySummary.compatibility}</p>
                    </div>
                 </div>
            </div>
            
            {/* Section 3: Smart Recommendations */}
            {result.recommendations.length > 0 && (
                <div>
                    <h3 className="text-xl font-bold text-gray-900 mb-4">Phần 3 – Gợi ý Thông minh</h3>
                    <div className="p-4 sm:p-6 bg-blue-50/70 rounded-2xl border border-blue-200/60">
                         <ul className="space-y-3">
                            {result.recommendations.map((rec, index) => (
                                <li key={index} className="flex items-start gap-3">
                                    <span className="text-blue-500 mt-1">💡</span>
                                    <span className="text-blue-900/90">{rec}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>
            )}

            {/* Section 4: Natural Language Explanation */}
            <div>
                <h3 className="text-xl font-bold text-gray-900 mb-4">Phần 4 – Giải thích từ AI</h3>
                 <div className="p-4 sm:p-6 bg-gray-50/70 rounded-2xl border border-gray-200/60 prose prose-sm max-w-none">
                     <ReactMarkdown>{result.explanation}</ReactMarkdown>
                </div>
            </div>

            <div className="text-center italic text-gray-600 bg-gray-100 p-4 rounded-xl">
                 🌿 *AI Ingredient Detector giúp bạn hiểu rõ những gì bạn thoa lên da — vì kiến thức là cách chăm sóc da tốt nhất.* 💧
            </div>

            <button
                onClick={onReset}
                className="w-full bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-3 px-4 rounded-xl transition-colors duration-300"
            >
                Phân tích sản phẩm khác
            </button>
        </div>
    );
};


const IngredientAITab: React.FC<IngredientAITabProps> = ({ history }) => {
    const [mode, setMode] = useState<'upload' | 'camera'>('upload');
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [userProfile, setUserProfile] = useState<UserProfileForIngredients>({
        skinType: 'Hỗn hợp',
        allergies: 'Không',
        goals: 'Dưỡng ẩm',
    });
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [analysisResult, setAnalysisResult] = useState<IngredientAnalysisResult | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const videoRef = useRef<HTMLVideoElement>(null);
    const [stream, setStream] = useState<MediaStream | null>(null);

    useEffect(() => {
        // Camera handling logic copied from AnalysisTab
        let currentStream: MediaStream | null = null;
        const startCamera = async () => {
        try {
            const mediaStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode]);

    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            setImageFile(file);
            setPreviewUrl(URL.createObjectURL(file));
            setError(null);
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
            context.drawImage(video, 0, 0, canvas.width, canvas.height);
            const dataUrl = canvas.toDataURL('image/jpeg');
            setPreviewUrl(dataUrl);
    
            canvas.toBlob((blob) => {
              if (blob) {
                const file = new File([blob], "capture.jpg", { type: 'image/jpeg' });
                setImageFile(file);
              }
            }, 'image/jpeg');
          }
        }
    };

    const handleProfileChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const { name, value } = e.target;
        setUserProfile(prev => ({ ...prev, [name]: value }));
    };

    const handleAnalyzeClick = async () => {
        if (!imageFile) {
            setError('Vui lòng cung cấp hình ảnh thành phần sản phẩm.');
            return;
        }

        setIsLoading(true);
        setError(null);
        setAnalysisResult(null);

        try {
            const { base64, mimeType } = await fileToGenerativePart(imageFile);
            const latestAnalysis = history.length > 0 ? history[0].result : null;
            const result = await analyzeIngredients(base64, mimeType, userProfile, latestAnalysis);
            setAnalysisResult(result);
        } catch (err: any) {
            setError(err.message || 'Đã xảy ra lỗi không mong muốn.');
        } finally {
            setIsLoading(false);
        }
    };

    const resetAll = () => {
        setImageFile(null);
        setPreviewUrl(null);
        setAnalysisResult(null);
        setError(null);
    };

    if (isLoading) {
        return <LoadingSpinner message="AI đang đọc và phân tích thành phần..." />;
    }

    if (analysisResult) {
        return <ResultDisplay result={analysisResult} onReset={resetAll} />;
    }

    return (
        <div className="space-y-8 animate-fade-in">
            <div className="text-center">
                <h2 className="text-3xl font-extrabold text-gray-900">🧪 Ingredient AI</h2>
                <p className="text-gray-600 mt-2 max-w-3xl mx-auto">
                    Chụp hoặc tải lên ảnh bảng thành phần của một sản phẩm chăm sóc da để AI phân tích độ an toàn và mức độ phù hợp với làn da của bạn.
                </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
                {/* Image Upload / Camera */}
                <div className="space-y-4">
                    <label className="block text-lg font-bold text-gray-800">1. Ảnh thành phần sản phẩm</label>
                    <p className="text-sm text-gray-500 -mt-2">Chụp ảnh rõ nét, đầy đủ danh sách thành phần.</p>

                    {previewUrl ? (
                         <div className="w-full aspect-square rounded-2xl relative">
                            <img src={previewUrl} alt="Preview" className="w-full h-full object-cover rounded-2xl shadow-lg" />
                            <button onClick={() => { setPreviewUrl(null); setImageFile(null); }} className="absolute top-3 right-3 bg-black/50 text-white rounded-full p-1.5 hover:bg-black/70 transition-colors z-10">
                               <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                            </button>
                        </div>
                    ) : (
                        <>
                            <div className="flex justify-center">
                                <div className="flex space-x-2 border border-gray-200 rounded-xl p-1.5 bg-gray-100/80">
                                    <button onClick={() => setMode('upload')} className={`px-6 py-2 text-sm font-semibold rounded-lg transition-colors duration-200 flex items-center space-x-2 ${mode === 'upload' ? 'bg-white text-brand-cyan-700 shadow-sm' : 'text-gray-600 hover:bg-gray-200/50'}`}>
                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zM6.293 6.707a1 1 0 010-1.414l3-3a1 1 0 011.414 0l3 3a1 1 0 01-1.414 1.414L11 5.414V13a1 1 0 11-2 0V5.414L7.707 6.707a1 1 0 01-1.414 0z" clipRule="evenodd" /></svg>
                                        <span>Tải ảnh lên</span>
                                    </button>
                                    <button onClick={() => setMode('camera')} className={`px-6 py-2 text-sm font-semibold rounded-lg transition-colors duration-200 flex items-center space-x-2 ${mode === 'camera' ? 'bg-white text-brand-cyan-700 shadow-sm' : 'text-gray-600 hover:bg-gray-200/50'}`}>
                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M4 5a2 2 0 00-2 2v8a2 2 0 002 2h12a2 2 0 002-2V7a2 2 0 00-2-2h-1.586a1 1 0 01-.707-.293l-1.414-1.414A1 1 0 009.586 3H10a1 1 0 000-2H7.586a1 1 0 00-.707.293L5.464 2.707A1 1 0 014.757 3H4zm10 6a4 4 0 11-8 0 4 4 0 018 0z" clipRule="evenodd" /><path d="M10 12a2 2 0 100-4 2 2 0 000 4z" /></svg>
                                        <span>Dùng Camera</span>
                                    </button>
                                </div>
                            </div>
                            
                            {mode === 'camera' ? (
                                <div className="w-full">
                                    <video ref={videoRef} autoPlay playsInline muted className="w-full aspect-square bg-gray-900 rounded-2xl object-cover shadow-xl"></video>
                                    <button onClick={handleCapture} className="mt-4 w-full bg-rose-500 hover:bg-rose-600 text-white font-bold py-3 px-4 rounded-xl transition-all duration-300 shadow-lg hover:shadow-xl flex items-center justify-center space-x-2">
                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 20 20" fill="currentColor"><path d="M10 12a2 2 0 100-4 2 2 0 000 4z" /><path fillRule="evenodd" d="M.458 10C1.732 5.943 5.522 3 10 3s8.268 2.943 9.542 7c-1.274 4.057-5.064 7-9.542 7S1.732 14.057.458 10zM14 10a4 4 0 11-8 0 4 4 0 018 0z" clipRule="evenodd" /></svg>
                                        <span className="text-lg">Chụp ảnh</span>
                                    </button>
                                </div>
                            ) : (
                                <div onClick={() => fileInputRef.current?.click()} className="w-full aspect-square border-2 border-dashed rounded-2xl flex items-center justify-center transition-all duration-300 border-gray-300 hover:border-brand-cyan-400 hover:bg-brand-cyan-50/50 bg-gray-50/50 cursor-pointer">
                                    <div className="text-gray-500 text-center space-y-2 p-4">
                                        <svg xmlns="http://www.w3.org/2000/svg" className="mx-auto h-12 w-12 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                                        <p className="font-semibold">Nhấn để tải ảnh lên</p>
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                     <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept="image/png, image/jpeg, image/webp"/>
                </div>

                {/* User Profile Form */}
                <div className="space-y-4">
                    <label className="block text-lg font-bold text-gray-800">2. Hồ sơ da của bạn</label>
                    <div>
                        <label htmlFor="skinType" className="block text-sm font-medium text-gray-700">Loại da</label>
                        <select name="skinType" id="skinType" value={userProfile.skinType} onChange={handleProfileChange} className="mt-1 w-full p-2.5 border border-gray-300 rounded-lg focus:ring-1 focus:ring-brand-cyan-400">
                            <option>Khô</option><option>Dầu</option><option>Nhạy cảm</option><option>Hỗn hợp</option><option>Da mụn</option>
                        </select>
                    </div>
                    <div>
                        <label htmlFor="allergies" className="block text-sm font-medium text-gray-700">Dị ứng đã biết</label>
                        <select name="allergies" id="allergies" value={userProfile.allergies} onChange={handleProfileChange} className="mt-1 w-full p-2.5 border border-gray-300 rounded-lg focus:ring-1 focus:ring-brand-cyan-400">
                            <option>Không</option><option>Hương liệu</option><option>Cồn</option><option>Paraben</option>
                        </select>
                    </div>
                     <div>
                        <label htmlFor="goals" className="block text-sm font-medium text-gray-700">Mục tiêu chăm sóc da</label>
                        <select name="goals" id="goals" value={userProfile.goals} onChange={handleProfileChange} className="mt-1 w-full p-2.5 border border-gray-300 rounded-lg focus:ring-1 focus:ring-brand-cyan-400">
                            <option>Dưỡng ẩm</option><option>Làm sáng</option><option>Chống lão hóa</option><option>Làm dịu</option><option>Trị mụn</option>
                        </select>
                    </div>
                </div>
            </div>

            {error && <p className="text-red-600 bg-red-50 p-3 rounded-lg text-sm text-center">{error}</p>}
            
            <button
                onClick={handleAnalyzeClick}
                disabled={!imageFile}
                className="w-full text-lg bg-gradient-to-r from-brand-cyan-500 to-brand-cyan-600 hover:from-brand-cyan-600 hover:to-brand-cyan-700 disabled:bg-gray-300 disabled:from-gray-300 disabled:cursor-not-allowed text-white font-bold py-4 px-6 rounded-xl transition-all duration-300 shadow-lg hover:shadow-xl transform hover:-translate-y-0.5"
            >
                Phân tích thành phần
            </button>
        </div>
    );
};

export default IngredientAITab;
