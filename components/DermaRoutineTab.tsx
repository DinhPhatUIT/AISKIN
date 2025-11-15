import React, { useState, useEffect } from 'react';
import { getSkincareDirection, getPersonalizedSkincareRoutine } from '../services/geminiService';
import type { AnalysisResult, PersonalizedRoutine, RoutineStep } from '../types';
import LoadingSpinner from './LoadingSpinner';

const RoutineSection: React.FC<{ title: string; steps: RoutineStep[]; icon: string }> = ({ title, steps, icon }) => {
    if (steps.length === 0) return null;
    return (
        <div className="bg-white p-6 rounded-2xl border shadow-sm">
            <h3 className="text-xl font-bold text-gray-800 mb-4 flex items-center">{icon}<span className="ml-2">{title}</span></h3>
            <div className="space-y-4">
                {steps.map(step => (
                    <div key={step.step} className="flex items-start gap-4">
                        <div className="flex-shrink-0 w-8 h-8 flex items-center justify-center bg-brand-cyan-50 text-brand-cyan-700 font-bold rounded-full border-2 border-brand-cyan-200">
                            {step.step}
                        </div>
                        <div className="flex-1">
                            <p className="font-bold text-gray-900">{step.name}: <span className="font-normal text-brand-cyan-800">{step.productType}</span></p>
                            <p className="text-sm text-gray-600 mt-1">{step.instructions}</p>
                            <p className="text-xs font-semibold text-gray-500 mt-1.5 bg-gray-100 px-2 py-0.5 rounded-md inline-block">{step.frequency}</p>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
};

const TipsSection: React.FC<{ title: string; items: string[]; icon: string; color: 'blue' | 'yellow' }> = ({ title, items, icon, color }) => {
    if (items.length === 0) return null;
    const colors = {
        blue: { bg: 'bg-blue-50/70', border: 'border-blue-200/60', text: 'text-blue-900', iconText: 'text-blue-500' },
        yellow: { bg: 'bg-yellow-50/70', border: 'border-yellow-300/60', text: 'text-yellow-900', iconText: 'text-yellow-500' },
    };
    const selectedColor = colors[color];

    return (
        <div className={`p-5 rounded-2xl border ${selectedColor.bg} ${selectedColor.border}`}>
            <h3 className={`text-lg font-bold mb-3 flex items-center ${selectedColor.text}`}>{icon}<span className="ml-2">{title}</span></h3>
            <ul className="space-y-2">
                {items.map((item, index) => (
                    <li key={index} className="flex items-start gap-3">
                        <span className={`${selectedColor.iconText} mt-1`}>•</span>
                        <span className={selectedColor.text}>{item}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
};


interface DermaRoutineTabProps {
    analysisResult: AnalysisResult | null;
    onNewAnalysisRequest: () => void;
}

const DermaRoutineTab: React.FC<DermaRoutineTabProps> = ({ analysisResult, onNewAnalysisRequest }) => {
    const [routine, setRoutine] = useState<PersonalizedRoutine | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const generateRoutine = async () => {
            if (!analysisResult) return;

            // Only generate a routine if confidence is high enough
            if (analysisResult.confidenceScore >= 75) {
                setIsLoading(true);
                setError(null);
                setRoutine(null);

                try {
                    const direction = await getSkincareDirection(analysisResult);
                    const generatedRoutine = await getPersonalizedSkincareRoutine(direction, analysisResult.skinType);
                    setRoutine(generatedRoutine);
                } catch (err: any) {
                    setError(err.message || 'Không thể tạo lộ trình chăm sóc da. Vui lòng thử lại.');
                } finally {
                    setIsLoading(false);
                }
            }
        };

        generateRoutine();
    }, [analysisResult]);

    if (!analysisResult) {
        return (
            <div className="text-center p-8 bg-gray-50 rounded-2xl">
                <h3 className="text-xl font-bold text-gray-800">Chọn một phân tích để bắt đầu</h3>
                <p className="text-gray-600 mt-2">Vui lòng quay lại tab "DermaScan AI", chọn một kết quả phân tích và nhấn "Xem Lộ trình Chăm sóc da".</p>
                <button onClick={onNewAnalysisRequest} className="mt-4 px-4 py-2 bg-brand-cyan-500 text-white font-semibold rounded-lg hover:bg-brand-cyan-600 transition-colors">
                    Đến DermaScan AI
                </button>
            </div>
        );
    }

    if (analysisResult.confidenceScore < 75) {
        return (
            <div className="text-center p-8 bg-yellow-50 rounded-2xl border border-yellow-300">
                <div className="flex justify-center mb-4">
                     <svg className="h-12 w-12 text-yellow-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                </div>
                <h3 className="text-xl font-bold text-yellow-900">Không thể tạo Lộ trình Chăm sóc</h3>
                <p className="text-yellow-800 mt-2 max-w-xl mx-auto">
                    Độ tin cậy của AI trong phân tích này là <strong>{analysisResult.confidenceScore}%</strong>, chưa đủ cao để đưa ra một lộ trình chăm sóc da an toàn và phù hợp.
                </p>
                <p className="text-yellow-800 mt-2 max-w-xl mx-auto">
                    Để tránh gợi ý các sản phẩm không phù hợp, chúng tôi khuyến nghị bạn nên tham khảo ý kiến của bác sĩ da liễu để có chẩn đoán chính xác nhất.
                </p>
                <button onClick={onNewAnalysisRequest} className="mt-6 px-4 py-2 bg-brand-cyan-500 text-white font-semibold rounded-lg hover:bg-brand-cyan-600 transition-colors">
                    Trở về DermaScan AI
                </button>
            </div>
        );
    }

    if (isLoading) {
        return <LoadingSpinner message="AI đang xây dựng lộ trình chăm sóc da cá nhân hóa..." />;
    }

    if (error) {
        return (
            <div className="text-center p-8">
                <p className="text-red-600 bg-red-50 p-3 rounded-lg">{error}</p>
                <button onClick={onNewAnalysisRequest} className="mt-4 px-4 py-2 bg-brand-cyan-500 text-white font-semibold rounded-lg hover:bg-brand-cyan-600 transition-colors">
                    Thử lại với phân tích khác
                </button>
            </div>
        );
    }
    
    if (routine) {
        return (
            <div className="space-y-8 animate-fade-in">
                <div className="text-center">
                    <h2 className="text-3xl font-extrabold text-gray-900">Lộ trình Chăm sóc da từ AI</h2>
                    <p className="text-gray-600 mt-2 max-w-3xl mx-auto">
                        Dựa trên phân tích da của bạn, AI đã tạo ra một chu trình chăm sóc cá nhân hóa để giúp bạn đạt được mục tiêu.
                    </p>
                </div>
                
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    <div className="space-y-8">
                        <RoutineSection title="Buổi sáng" steps={routine.morning} icon="☀️" />
                        <RoutineSection title="Buổi tối" steps={routine.evening} icon="🌙" />
                        <RoutineSection title="Hàng tuần" steps={routine.weekly} icon="🗓️" />
                    </div>
                    <div className="space-y-8">
                         <TipsSection title="Mẹo Chăm sóc" items={routine.tips} icon="💡" color="blue" />
                         <TipsSection title="Cảnh báo Quan trọng" items={routine.warnings} icon="⚠️" color="yellow" />
                    </div>
                </div>

                 <button onClick={onNewAnalysisRequest} className="w-full mt-4 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-3 px-4 rounded-xl transition-colors">
                    Trở về DermaScan
                 </button>
            </div>
        );
    }

    return null; 
};

export default DermaRoutineTab;
