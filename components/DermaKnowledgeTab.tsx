
import React, { useState, FormEvent } from 'react';
import { getGroundedAnswer } from '../services/geminiService';
import type { RagResult } from '../types';
import LoadingSpinner from './LoadingSpinner';
import ReactMarkdown from 'react-markdown';

const ResultDisplay: React.FC<{ result: RagResult }> = ({ result }) => {
    return (
        <div className="space-y-6 animate-fade-in">
            <div className="p-4 bg-yellow-100 border-l-4 border-yellow-400">
                <h3 className="text-sm font-bold text-yellow-900">⚠️ Tuyên bố Miễn trừ Trách nhiệm</h3>
                <p className="mt-1 text-sm text-yellow-800">Thông tin này chỉ mang tính tham khảo, **KHÔNG** thay thế cho chẩn đoán y khoa chuyên nghiệp. Vui lòng tham khảo ý kiến bác sĩ da liễu để được tư vấn chính xác.</p>
            </div>
            
            <div>
                <h3 className="text-xl font-bold text-gray-900 mb-2">Câu trả lời từ AI</h3>
                <article className="prose prose-sm sm:prose-base max-w-none p-4 bg-gray-50 rounded-xl border">
                    <ReactMarkdown>{result.answer}</ReactMarkdown>
                </article>
            </div>

            {result.sources.length > 0 && (
                <div>
                    <h3 className="text-xl font-bold text-gray-900 mb-2">Nguồn tham khảo</h3>
                    <div className="space-y-2">
                        {result.sources.map((source, index) => (
                            <div key={index} className="p-3 bg-white rounded-lg border shadow-sm">
                                <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-brand-cyan-600 hover:underline hover:text-brand-cyan-800">
                                    [{index + 1}] {source.sourceName}
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3 inline-block ml-1" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" /></svg>
                                </a>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
};


const DermaKnowledgeTab: React.FC = () => {
    const [query, setQuery] = useState('');
    const [result, setResult] = useState<RagResult | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (!query.trim()) {
            setError("Vui lòng nhập câu hỏi của bạn.");
            return;
        }

        setIsLoading(true);
        setError(null);
        setResult(null);

        try {
            const ragResult = await getGroundedAnswer(query);
            setResult(ragResult);
        } catch (err: any) {
            setError(err.message || "Đã xảy ra lỗi không mong muốn khi truy xuất thông tin.");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="space-y-8">
            <div className="text-center">
                <h2 className="text-3xl font-extrabold text-gray-900">📚 Tra cứu Tri thức Y khoa</h2>
                <p className="text-gray-600 mt-2 max-w-3xl mx-auto">
                    Đặt câu hỏi về các tình trạng da. AI sẽ tìm kiếm thông tin từ các nguồn y khoa uy tín như Mayo Clinic, AAD để trả lời cho bạn.
                </p>
            </div>
            
            <div className="max-w-2xl mx-auto">
                <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row items-center gap-2">
                    <input
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Ví dụ: Nguyên nhân gây ra bệnh chàm (eczema)?"
                        className="flex-1 w-full p-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-brand-cyan-400 focus:border-brand-cyan-400 transition"
                        disabled={isLoading}
                    />
                    <button type="submit" disabled={isLoading} className="w-full sm:w-auto px-6 py-3 bg-brand-cyan-500 text-white font-bold rounded-xl disabled:bg-gray-300 disabled:cursor-not-allowed hover:bg-brand-cyan-600 transition-colors">
                        {isLoading ? 'Đang tìm...' : 'Hỏi AI'}
                    </button>
                </form>
            </div>

            <div className="max-w-3xl mx-auto">
                 {error && <p className="text-red-600 bg-red-50 p-3 rounded-lg text-sm text-center">{error}</p>}
                 {isLoading && <LoadingSpinner message="AI đang truy xuất kiến thức..." />}
                 {result && <ResultDisplay result={result} />}
            </div>

        </div>
    );
};

export default DermaKnowledgeTab;
