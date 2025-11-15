import React, { useState, useEffect, useRef, FormEvent } from 'react';
import ReactMarkdown from 'react-markdown';
import { getChatbotResponse } from '../services/geminiService';
import type { ChatMessage, RagSource, AnalysisResult } from '../types';

// Helper to convert file to data URL and then to a generative part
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


const TypingIndicator: React.FC = () => (
    <div className="flex items-center space-x-1.5 p-3">
        <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
        <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
        <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
    </div>
);


interface DermaCoachTabProps {
  coachHistory: ChatMessage[];
  onHistoryUpdate: (newHistory: ChatMessage[]) => void;
  analysisResult: AnalysisResult | null;
  onNewAnalysisRequest: () => void;
}

const DermaCoachTab: React.FC<DermaCoachTabProps> = ({ coachHistory, onHistoryUpdate, analysisResult, onNewAnalysisRequest }) => {
    const [messages, setMessages] = useState<ChatMessage[]>(coachHistory);
    const [input, setInput] = useState('');
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const analysisHandledRef = useRef(false);

    // Effect to handle incoming analysis from DermaScan
    useEffect(() => {
        if (analysisResult && !analysisHandledRef.current) {
            analysisHandledRef.current = true;
            const introMessage: ChatMessage = {
                role: 'model',
                text: "Hí lu bạn iu! Tui thấy bồ vừa dùng DermaScan nè. Cùng xem qua kết quả và trò chuyện về làn da của bồ nha! 💖",
            };
            // This is a bit of a hack since the full history entry isn't passed
            // In a real app, you'd pass the history item ID to fetch the image URL
            // For now, we'll just use the heatmap as a placeholder if available
             const analysisMessage: ChatMessage = {
                role: 'user',
                text: `Đây là kết quả phân tích gần nhất của tui. Bồ xem giúp với nha! Tóm tắt của AI là: "${analysisResult.overallSummary}"`,
                imageUrl: analysisResult.heatmapImageUrl,
            };
            setMessages(prev => [...prev, introMessage, analysisMessage]);
            onNewAnalysisRequest(); // Clear analysis result in parent
        }
    }, [analysisResult, onNewAnalysisRequest]);


    // Sync messages with parent state for persistence
    useEffect(() => {
        onHistoryUpdate(messages);
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, onHistoryUpdate]);


    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
          if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 2 * 1024 * 1024) {
            console.error("Invalid file: Must be JPG/PNG and under 2MB.");
            // In a real app, you might want to set an error state to show in the UI.
            return;
          }
          const reader = new FileReader();
          reader.onloadend = () => {
              const dataUrl = reader.result as string;
              if (dataUrl && dataUrl.startsWith('data:image')) {
                  setPreviewUrl(dataUrl);
              }
          };
          reader.readAsDataURL(file);
        }
    };
    
    const removeImage = () => {
        setPreviewUrl(null);
        if(fileInputRef.current) fileInputRef.current.value = "";
    };

    const handleSendMessage = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if ((!input.trim() && !previewUrl) || isLoading) return;

        // Prepare user message
        const userMessage: ChatMessage = { 
            role: 'user', 
            text: input.trim(),
            imageUrl: previewUrl || undefined,
        };
        setMessages(prev => [...prev, userMessage]);

        // Prepare for AI call
        let imagePart;
        if (previewUrl) {
            try {
                imagePart = dataUrlToGenerativePart(previewUrl);
            } catch (err) {
                console.error("Invalid data URL in chat:", err);
                const errorMessage: ChatMessage = { role: 'model', text: "Ảnh bạn tải lên có vẻ không hợp lệ. Vui lòng thử lại. 😢" };
                setMessages(prev => [...prev, errorMessage]);
                setInput('');
                removeImage();
                return;
            }
        }

        // Reset inputs
        setInput('');
        removeImage();
        setIsLoading(true);

        try {
            const modelMessage = await getChatbotResponse(messages, userMessage.text, imagePart);
            setMessages(prev => [...prev, modelMessage]);
        } catch (error) {
            console.error("Error sending message:", error);
            const errorMessage: ChatMessage = { role: 'model', text: "Xin lỗi, tui đang gặp sự cố. Bồ thử lại sau nha. 😢" };
            setMessages(prev => [...prev, errorMessage]);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="flex flex-col h-[75vh] max-h-[800px] bg-white rounded-2xl shadow-inner">
            <div className="flex-1 p-4 sm:p-6 space-y-4 overflow-y-auto">
                {messages.map((msg, index) => (
                    <div key={index} className={`flex items-end gap-2 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                         {msg.role === 'model' && (
                             <div className="w-8 h-8 rounded-full bg-gradient-to-br from-brand-cyan-400 to-brand-cyan-500 flex-shrink-0 flex items-center justify-center shadow">
                                <span className="text-lg">💅</span>
                             </div>
                         )}
                        <div className={`max-w-xs md:max-w-md lg:max-w-lg p-3 rounded-2xl ${msg.role === 'user' ? 'bg-brand-cyan-500 text-white rounded-br-lg' : 'bg-gray-100 text-gray-800 rounded-bl-lg'}`}>
                            {msg.imageUrl && (
                                <img src={msg.imageUrl} alt="User upload" className="rounded-lg mb-2 max-h-48" />
                            )}
                             <article className="prose prose-sm max-w-none prose-p:my-1">
                                <ReactMarkdown>{msg.text}</ReactMarkdown>
                            </article>
                            {msg.sources && msg.sources.length > 0 && (
                                <div className="mt-3 pt-2 border-t border-gray-200">
                                    <h4 className="text-xs font-bold text-gray-500">Nguồn tham khảo:</h4>
                                    <ul className="text-xs list-none p-0">
                                        {msg.sources.map((source, i) => (
                                            <li key={i}>
                                                <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-brand-cyan-700 hover:underline">
                                                    [{i+1}] {source.sourceName}
                                                </a>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                        </div>
                    </div>
                ))}
                 {isLoading && (
                    <div className="flex items-end gap-2 justify-start">
                        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-brand-cyan-400 to-brand-cyan-500 flex-shrink-0 flex items-center justify-center shadow">
                            <span className="text-lg">💅</span>
                        </div>
                        <div className="p-3 rounded-2xl bg-gray-100 rounded-bl-lg">
                            <TypingIndicator />
                        </div>
                    </div>
                )}
                <div ref={messagesEndRef} />
            </div>
            
            <div className="p-4 border-t border-gray-200 bg-white/80 backdrop-blur-sm rounded-b-2xl">
                {previewUrl && (
                    <div className="relative w-24 h-24 p-1 border rounded-lg mb-2">
                        <img src={previewUrl} alt="Preview" className="w-full h-full object-cover rounded"/>
                        <button onClick={removeImage} className="absolute -top-2 -right-2 bg-gray-700 text-white rounded-full h-6 w-6 flex items-center justify-center text-xs">&times;</button>
                    </div>
                )}
                <form onSubmit={handleSendMessage} className="flex items-center space-x-2">
                     <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept="image/png, image/jpeg, image/webp"/>
                     <button type="button" onClick={() => fileInputRef.current?.click()} className="p-3 bg-gray-100 text-gray-600 rounded-xl hover:bg-gray-200 transition-colors">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                    </button>
                    <input
                        type="text"
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        placeholder="Kể tui nghe chuyện da dẻ của bồ..."
                        className="flex-1 w-full p-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-brand-cyan-400"
                        disabled={isLoading}
                    />
                    <button type="submit" disabled={isLoading || (!input.trim() && !previewUrl)} className="p-3 bg-brand-cyan-500 text-white rounded-xl disabled:bg-gray-300 hover:bg-brand-cyan-600 transition-colors">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 20 20" fill="currentColor"><path d="M10.894 2.553a1 1 0 00-1.788 0l-7 14a1 1 0 001.169 1.409l5-1.429A1 1 0 009 15.571V11a1 1 0 112 0v4.571a1 1 0 00.725.962l5 1.428a1 1 0 001.17-1.408l-7-14z" /></svg>
                    </button>
                </form>
            </div>
        </div>
    );
};

export default DermaCoachTab;
