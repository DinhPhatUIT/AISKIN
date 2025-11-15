import React, { useState } from 'react';
import type { AnalysisResult, RiskLevel, ZoneAnalysis, RagResult, HistoryEntry, Feedback } from '../types';
import ReactMarkdown from 'react-markdown';

const getRiskColorClasses = (riskLevel: RiskLevel): { bg: string; text: string; border: string, title: string, badge: string } => {
  switch (riskLevel) {
    case 'High':
      return { bg: 'bg-red-50', text: 'text-red-800', border: 'border-red-400', title: 'text-red-600', badge: 'bg-red-100 text-red-700 ring-red-600/20'};
    case 'Medium':
      return { bg: 'bg-yellow-50', text: 'text-yellow-800', border: 'border-yellow-400', title: 'text-yellow-600', badge: 'bg-yellow-100 text-yellow-700 ring-yellow-600/20' };
    case 'Low':
      return { bg: 'bg-green-50', text: 'text-green-800', border: 'border-green-400', title: 'text-green-600', badge: 'bg-green-100 text-green-700 ring-green-600/20' };
    default:
      return { bg: 'bg-gray-100', text: 'text-gray-800', border: 'border-gray-400', title: 'text-gray-600', badge: 'bg-gray-200 text-gray-700 ring-gray-500/20' };
  }
};

const RiskBadge: React.FC<{ riskLevel: RiskLevel }> = ({ riskLevel }) => {
    const colors = getRiskColorClasses(riskLevel);
    const riskTextMap = {
        'High': 'Rủi ro cao',
        'Medium': 'Rủi ro trung bình',
        'Low': 'Rủi ro thấp',
        'Unknown': 'Chưa xác định'
    }

    return (
        <span className={`px-3 py-1 text-xs font-bold rounded-full ring-1 ring-inset ${colors.badge}`}>
            {riskTextMap[riskLevel] || 'Không xác định'}
        </span>
    );
}

const ZoneCard: React.FC<{ zone: ZoneAnalysis }> = ({ zone }) => {
    const colors = getRiskColorClasses(zone.riskLevel);
    return (
        <div className={`border-l-4 ${colors.border} ${colors.bg} p-4 rounded-r-lg`}>
            <div className="flex justify-between items-start gap-2">
                <h4 className={`text-base font-bold ${colors.title}`}>{zone.zone}: <span className="font-semibold">{zone.condition}</span></h4>
                <div className="flex-shrink-0">
                    <RiskBadge riskLevel={zone.riskLevel} />
                </div>
            </div>
            <div className="mt-2 text-sm space-y-2">
                <p><strong className="font-semibold text-gray-700">Giải thích:</strong> {zone.explanation}</p>
                <div className="p-2 bg-white/60 rounded-md border border-gray-200/80">
                    <p className="font-semibold text-gray-700 text-xs flex items-center">
                         <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 mr-1.5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" /></svg>
                        AI "thấy" gì (XAI):
                    </p>
                    <p className="italic text-gray-600 mt-1 text-xs">"{zone.visualEvidence}"</p>
                </div>
            </div>
        </div>
    );
}

const ConfidenceBar: React.FC<{ score: number }> = ({ score }) => {
    const getBarColor = () => {
        if (score > 80) return 'bg-green-500';
        if (score > 50) return 'bg-yellow-500';
        return 'bg-red-500';
    };
    return (
        <div>
            <h4 className="text-sm font-semibold text-gray-700 mb-1">Độ tin cậy của AI</h4>
            <div className="flex items-center gap-3">
                <div className="w-full bg-gray-200 rounded-full h-2.5">
                    <div className={`${getBarColor()} h-2.5 rounded-full transition-all duration-500`} style={{ width: `${score}%` }}></div>
                </div>
                <span className={`font-bold text-lg ${getBarColor().replace('bg-','text-')}`}>{score}%</span>
            </div>
        </div>
    );
};

const ExpertInfoCard: React.FC<{ info: RagResult }> = ({ info }) => (
    <div className="mt-8">
        <h3 className="text-xl font-bold text-gray-900 mb-4">📖 Thông tin từ Chuyên gia</h3>
        <div className="p-4 bg-gray-50/70 rounded-2xl border border-gray-200/60 text-sm">
            <article className="prose prose-sm max-w-none text-gray-800">
                <ReactMarkdown>{info.answer}</ReactMarkdown>
            </article>
            {info.sources.length > 0 && (
                <div className="mt-3 pt-3 border-t border-gray-200">
                    <h4 className="text-xs font-bold text-gray-500">Nguồn tham khảo:</h4>
                     <div className="flex flex-wrap gap-2 mt-2">
                        {info.sources.map((source, i) => (
                           <a href={source.url} key={i} target="_blank" rel="noopener noreferrer" className="text-xs bg-white border border-gray-300 text-gray-700 px-2 py-1 rounded-md hover:bg-gray-100 transition-colors">
                                {source.sourceName}
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3 inline-block ml-1" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" /></svg>
                            </a>
                        ))}
                    </div>
                </div>
            )}
        </div>
    </div>
);

const FeedbackModal: React.FC<{
  onClose: () => void;
  onSubmit: (details: string, doctorDiagnosis: string) => void;
}> = ({ onClose, onSubmit }) => {
    const [details, setDetails] = useState('');
    const [doctorDiagnosis, setDoctorDiagnosis] = useState('');

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        onSubmit(details, doctorDiagnosis);
    };
    
    return (
      <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={onClose}>
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 animate-fade-in-up" onClick={e => e.stopPropagation()}>
          <h3 className="text-xl font-bold text-gray-900 mb-4">Cung cấp thêm phản hồi</h3>
          <p className="text-sm text-gray-600 mb-6">Phản hồi của bạn rất quý giá để chúng tôi cải thiện AI. Cảm ơn bạn!</p>
          <form onSubmit={handleSubmit} className="space-y-4">
             <div>
                <label htmlFor="details" className="block text-sm font-medium text-gray-700">Điều gì chưa ổn?</label>
                <textarea id="details" value={details} onChange={e => setDetails(e.target.value)} rows={3} placeholder="Ví dụ: Kết quả có vẻ không chính xác, giải thích khó hiểu..." className="mt-1 w-full p-2 border border-gray-300 rounded-lg focus:ring-1 focus:ring-brand-cyan-400"></textarea>
             </div>
             <div>
                <label htmlFor="doctorDiagnosis" className="block text-sm font-medium text-gray-700">Chẩn đoán của bác sĩ (nếu có)</label>
                <input type="text" id="doctorDiagnosis" value={doctorDiagnosis} onChange={e => setDoctorDiagnosis(e.target.value)} placeholder="Ví dụ: Bác sĩ chẩn đoán là Viêm da quanh miệng" className="mt-1 w-full p-2 border border-gray-300 rounded-lg focus:ring-1 focus:ring-brand-cyan-400" />
             </div>
             <div className="flex justify-end gap-3 pt-4">
                <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-semibold bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg">Bỏ qua</button>
                <button type="submit" className="px-4 py-2 text-sm font-semibold bg-brand-cyan-500 hover:bg-brand-cyan-600 text-white rounded-lg">Gửi phản hồi</button>
             </div>
          </form>
        </div>
      </div>
    );
};


interface ResultCardProps {
    entry: HistoryEntry;
    onUpdate: (updatedEntry: HistoryEntry) => void;
}

const ResultCard: React.FC<ResultCardProps> = ({ entry, onUpdate }) => {
  const [showFeedbackForm, setShowFeedbackForm] = useState(false);
  const [feedbackStep, setFeedbackStep] = useState<'prompt' | 'reason' | 'done'>('prompt');
  const [selectedReason, setSelectedReason] = useState<Feedback['reason'] | null>(null);

  const { result } = entry;
  const { skinType, overallSummary, zones, recommendations, aiReasoning, confidenceScore, expertInfo, advancedAnalysis } = result;

  const handleRating = (rating: 'helpful' | 'unhelpful') => {
    if (rating === 'helpful') {
      const updatedEntry = { ...entry, feedback: { rating: 'helpful' } };
      onUpdate(updatedEntry);
      setFeedbackStep('done');
    } else {
      setFeedbackStep('reason');
    }
  };

  const handleReasonSelected = (reason: Feedback['reason']) => {
    setSelectedReason(reason);
    setShowFeedbackForm(true);
  };

  const handleFeedbackSubmit = (details: string, doctorDiagnosis: string) => {
    const updatedEntry: HistoryEntry = {
      ...entry,
      feedback: {
        rating: 'unhelpful',
        reason: selectedReason || 'other',
        details,
        doctorDiagnosis,
      },
    };
    onUpdate(updatedEntry);
    setShowFeedbackForm(false);
    setFeedbackStep('done');
  };

  const feedbackReasons: { key: NonNullable<Feedback['reason']>; label: string }[] = [
    { key: 'inaccurate', label: 'Kết quả không chính xác' },
    { key: 'unclear', label: 'Giải thích khó hiểu' },
    { key: 'unsuitable', label: 'Khuyến nghị không phù hợp' },
    { key: 'other', label: 'Lý do khác...' },
  ];

  const renderFeedbackContent = () => {
    if (entry.feedback || feedbackStep === 'done') {
      return <p className="font-semibold text-green-700">Cảm ơn bạn đã phản hồi!</p>;
    }

    if (feedbackStep === 'reason') {
      return (
        <>
          <h4 className="font-semibold text-gray-800 mb-3">Lý do bạn thấy không hữu ích là gì?</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {feedbackReasons.map(reason => (
              <button
                key={reason.key}
                onClick={() => handleReasonSelected(reason.key)}
                className="px-4 py-3 text-sm font-semibold bg-white border border-gray-300 rounded-lg hover:bg-gray-100 hover:border-gray-400 text-left transition-colors"
              >
                {reason.label}
              </button>
            ))}
          </div>
          <button onClick={() => setFeedbackStep('prompt')} className="text-xs text-gray-500 hover:underline mt-3">Quay lại</button>
        </>
      );
    }

    return (
      <>
        <h4 className="font-semibold text-gray-800 mb-3">Đánh giá này có hữu ích không?</h4>
        <div className="flex justify-center gap-3">
          <button onClick={() => handleRating('helpful')} className="px-5 py-2 text-sm font-semibold bg-white border border-gray-300 rounded-lg hover:bg-green-50 hover:border-green-400 flex items-center gap-2 transition-colors">👍 Hữu ích</button>
          <button onClick={() => handleRating('unhelpful')} className="px-5 py-2 text-sm font-semibold bg-white border border-gray-300 rounded-lg hover:bg-red-50 hover:border-red-400 flex items-center gap-2 transition-colors">👎 Không hữu ích</button>
        </div>
      </>
    );
  };


  return (
    <div className="space-y-6">
        <h2 className="text-2xl font-extrabold text-brand-cyan-800">Kết quả Phân tích Sơ bộ</h2>
      
        {/* Main Disclaimer */}
        <div className="p-4 bg-yellow-50 border border-yellow-300 rounded-xl">
            <div className="flex items-start">
                <div className="flex-shrink-0">
                    <svg className="h-6 w-6 text-yellow-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                </div>
                <div className="ml-3">
                    <h3 className="text-sm font-bold text-yellow-900">Đây không phải là chẩn đoán y khoa</h3>
                    <div className="mt-1 text-sm text-yellow-800">
                        <p>Kết quả chỉ mang tính tham khảo. Hãy luôn tham khảo ý kiến bác sĩ da liễu để có chẩn đoán chính xác.</p>
                    </div>
                </div>
            </div>
        </div>

        {/* Overall Summary & Confidence */}
        <div className="bg-gray-50/80 p-5 rounded-2xl border border-gray-200/80 space-y-4">
            <div>
                 {skinType && <p className="text-sm font-semibold text-gray-600">Loại da được xác định: <span className="text-brand-cyan-700 font-bold">{skinType}</span></p>}
                 <p className="mt-2 text-base text-gray-700 leading-relaxed">{overallSummary}</p>
            </div>
            {confidenceScore > 0 && <ConfidenceBar score={confidenceScore} />}
        </div>

       {/* AI Reasoning */}
       <div>
        <h3 className="text-xl font-bold text-gray-900 mb-2">Logic Suy luận của AI</h3>
         <div className="p-4 bg-blue-50/70 rounded-2xl border border-blue-200/60 text-sm text-blue-900/90 leading-relaxed space-y-2">
            <p>{aiReasoning}</p>
        </div>
      </div>

      {/* Advanced Acne Analysis Summary */}
      {advancedAnalysis && advancedAnalysis.summary_vi && (
         <div>
            <h3 className="text-xl font-bold text-gray-900 mb-2">Đánh giá Vùng Mụn Chuyên sâu</h3>
            <div className="p-4 bg-gray-50/70 rounded-2xl border border-gray-200/60 text-sm text-gray-800 leading-relaxed">
                <p>{advancedAnalysis.summary_vi}</p>
            </div>
        </div>
      )}


      {/* Zone-by-Zone Analysis */}
      <div>
        <h3 className="text-xl font-bold text-gray-900 mb-4">Phân tích chi tiết từng vùng</h3>
        {zones.length > 0 ? (
            <div className="space-y-3">
            {zones.map((zone, index) => (
                <ZoneCard key={index} zone={zone} />
            ))}
            </div>
        ) : (
            <p className="text-gray-500 p-4 bg-gray-100 rounded-lg">Không xác định được vùng da cụ thể nào để phân tích chi tiết.</p>
        )}
      </div>
      
      {/* Recommendations */}
      <div>
        <h3 className="font-bold text-lg text-gray-900 mb-2 flex items-center">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-2 text-gray-500" viewBox="0 0 20 20" fill="currentColor"><path d="M9 2a1 1 0 000 2h2a1 1 0 100-2H9z" /><path fillRule="evenodd" d="M4 5a2 2 0 012-2 3 3 0 003 3h2a3 3 0 003-3 2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2V5zm3 4a1 1 0 000 2h.01a1 1 0 100-2H7zm3 0a1 1 0 000 2h3a1 1 0 100-2h-3zm-3 4a1 1 0 100 2h.01a1 1 0 100-2H7zm3 0a1 1 0 100 2h3a1 1 0 100-2h-3z" clipRule="evenodd" /></svg>
            Gợi ý chăm sóc chung
        </h3>
        <ul className="list-disc list-inside space-y-2 text-gray-800 pl-2">
        {recommendations.map((rec, index) => (
            <li key={index}>{rec}</li>
        ))}
        </ul>
      </div>

      {expertInfo && <ExpertInfoCard info={expertInfo} />}
      
      {/* NEW FEEDBACK SECTION */}
      <div className="mt-8 pt-6 border-t border-gray-200/80">
          <div className="bg-gray-50 rounded-2xl p-4 text-center">
              {renderFeedbackContent()}
          </div>
      </div>
      
      {showFeedbackForm && (
          <FeedbackModal
              onClose={() => setShowFeedbackForm(false)}
              onSubmit={handleFeedbackSubmit}
          />
      )}
    </div>
  );
};

export default ResultCard;