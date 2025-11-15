

import { GoogleGenAI, Type, Modality } from "@google/genai";
// FIX: Add SkincareDirection and PersonalizedRoutine for routine generation feature.
import type { AnalysisResult, SkinType, UserProfileForIngredients, IngredientAnalysisResult, RoutineBuilderInput, RoutineBuilderResult, LifestyleData, SkinDNAResult, PredictionInput, SkinPredictionResult, CoachingResult, SkincareDirection, PersonalizedRoutine, RagResult, KnowledgeChunk, ChatMessage, AdvancedAnalysisResult, RiskLevel } from '../types';

const API_KEY = process.env.API_KEY;
if (!API_KEY) {
  throw new Error("API_KEY environment variable is not set");
}

const ai = new GoogleGenAI({ apiKey: API_KEY });

const zoneAnalysisSchema = {
    type: Type.OBJECT,
    properties: {
        zone: { type: Type.STRING, description: 'Tên vùng da được phân tích (ví dụ: Trán, Má trái, Má phải, Mũi, Cằm).' },
        condition: { type: Type.STRING, description: 'Tên tình trạng chính của vùng da này (ví dụ: Mụn viêm, Mụn đầu đen, Tăng sắc tố).' },
        riskLevel: { type: Type.STRING, description: "Đánh giá mức độ rủi ro của vùng này: 'Low', 'Medium', 'High'." },
        explanation: { type: Type.STRING, description: 'Giải thích ngắn gọn về tình trạng của vùng da này.' },
        visualEvidence: { type: Type.STRING, description: 'Mô tả bằng chứng hình ảnh cụ thể mà AI nhìn thấy để đưa ra kết luận cho vùng này (ví dụ: "quan sát thấy các nốt mụn đỏ, sưng viêm, có nhân trắng").' }
    },
    required: ["zone", "condition", "riskLevel", "explanation", "visualEvidence"]
};

const analysisResponseSchema = {
  type: Type.OBJECT,
  properties: {
    skinType: {
      type: Type.STRING,
      description: "Xác định loại da tổng thể của người dùng (dầu (oily), khô (dry), nhạy cảm (sensitive), hỗn hợp (combination)). Nếu không thể xác định, trả về null."
    },
    overallSummary: {
        type: Type.STRING,
        description: 'Tóm tắt tổng quan về tình trạng da trên toàn bộ khuôn mặt, kết hợp các phân tích từ từng vùng.'
    },
    zones: {
        type: Type.ARRAY,
        description: 'Một danh sách các phân tích chi tiết cho từng vùng da riêng biệt có thể thấy trên khuôn mặt.',
        items: zoneAnalysisSchema
    },
    recommendations: {
      type: Type.ARRAY,
      description: "Danh sách các bước chăm sóc ban đầu an toàn, chung cho toàn bộ khuôn mặt. Nếu có vùng nào rủi ro cao hoặc không chắc chắn, khuyến nghị chính phải là 'Gặp bác sĩ da liễu ngay lập tức'.",
      items: { type: Type.STRING }
    },
    aiReasoning: {
        type: Type.STRING,
        description: 'Giải thích chi tiết bằng ngôn ngữ tự nhiên, kết hợp cả hình ảnh và triệu chứng văn bản do người dùng cung cấp để đưa ra logic suy luận.'
    },
    isUncertain: {
        type: Type.BOOLEAN,
        description: 'Đặt thành true nếu AI không chắc chắn về kết quả (ví dụ: ảnh mờ, triệu chứng mâu thuẫn, tình trạng phức tạp). Ngược lại là false.'
    },
    uncertaintyMessage: {
        type: Type.STRING,
        description: 'Nếu isUncertain là true, cung cấp một thông báo cảnh báo rõ ràng, khuyên người dùng nên gặp bác sĩ. Nếu false, để trống chuỗi này.'
    },
    confidenceScore: {
        type: Type.NUMBER,
        description: 'Đánh giá độ tin cậy tổng thể của AI cho toàn bộ phân tích, từ 0 đến 100. 100 là cực kỳ chắc chắn.'
    }
  },
  required: ["skinType", "overallSummary", "zones", "recommendations", "aiReasoning", "isUncertain", "uncertaintyMessage", "confidenceScore"]
};

export const generateHeatmapOverlay = async (base64Image: string, mimeType: string, analysis: Omit<AnalysisResult, 'heatmapImageUrl' | 'advancedAnalysis'>): Promise<string> => {
    try {
      const analysisSummaryForPrompt = `
- Overall Summary: ${analysis.overallSummary}
- Problem Zones:
${analysis.zones.map(z => `  - ${z.zone}: ${z.condition} (Risk: ${z.riskLevel})`).join('\n')}
`;

      const prompt = `You are an expert AI medical imaging assistant. Your task is to generate a precise, high-quality heatmap overlay on a facial image to visualize skin conditions. Follow these instructions meticulously.

**Objective:** Create a visually clear, non-destructive heatmap overlay that accurately highlights problem areas identified in the analysis. The final output must be a single PNG image with the blended heatmap.

**Core Pipeline & Instructions:**

1.  **Facial Masking (Strict Confinement):**
    *   First, accurately identify the facial skin area.
    *   The heatmap MUST be strictly confined to the skin on the face.
    *   Crucially, **EXCLUDE** hair, eyes, eyebrows, nostrils, lips, neck, clothing, and the background. The heatmap should follow facial contours like the jawline and hairline precisely.

2.  **Colormap & Intensity Mapping:**
    *   Use a smooth color gradient inspired by the 'jet' or 'inferno' colormaps: **Dark Blue (cool/no issue) -> Cyan -> Green -> Yellow -> Orange -> Red (hot/high risk)**.
    *   The "heat" intensity must directly correspond to the provided analysis.
    *   **'High' risk zones:** Must be the "hottest" parts, using vibrant **red**.
    *   **'Medium' risk zones:** Should use warmer colors like **orange and yellow**.
    *   **'Low' risk zones / healthy skin:** Should use cooler colors like **cyan and dark blue**.
    *   **Concentration matters:** Areas with a higher density of issues (e.g., clustered acne) should have a more intense, solid color hotspot.

3.  **Rendering & Blending (Visual Quality):**
    *   **Smoothness & Noise Reduction:** The heatmap must be very smooth with soft, well-feathered edges. There should be no pixelation, noise, harsh lines, or over-saturation.
    *   **Brightness Preservation:** The overlay MUST NOT darken the original image. The blending should preserve the underlying facial features, brightness, and texture.
    *   **Alpha Blending:** Apply the generated heatmap to the original image with approximately **40% opacity**. This ensures the original face is clearly visible.

4.  **Final Output:**
    *   Return a single, final image.
    *   The output must be a **PNG file**.
    *   Do not add any text, legends, color bars, or borders to the image.
`;


      const response = await ai.models.generateContent({
          model: 'gemini-2.5-flash-image',
          contents: {
              parts: [
                  { inlineData: { data: base64Image, mimeType: mimeType } },
                  { text: prompt }
              ]
          },
          config: {
              responseModalities: [Modality.IMAGE],
          }
      });

      for (const part of response.candidates?.[0]?.content?.parts || []) {
          if (part.inlineData) {
              const base64ImageData = part.inlineData.data;
              const imageMimeType = part.inlineData.mimeType;
              return `data:${imageMimeType};base64,${base64ImageData}`;
          }
      }
      
      console.warn("AI did not return a heatmap image. Falling back to original image.");
      return `data:${mimeType};base64,${base64Image}`;

    } catch (error) {
        console.error("Error generating heatmap image:", error);
        return `data:${mimeType};base64,${base64Image}`;
    }
};

// Helper function to extract base64 data from a data URL
const dataUrlToBase64 = (dataUrl: string): { base64: string; mimeType: string } => {
    const parts = dataUrl.split(',');
    const mimeMatch = parts[0].match(/:(.*?);/);
    if (!mimeMatch || !mimeMatch[1] || !parts[1]) {
        throw new Error('Invalid data URL format');
    }
    return { base64: parts[1], mimeType: mimeMatch[1] };
};

const riskLevelToNumber = (riskLevel: RiskLevel): number => {
    switch (riskLevel) {
        case 'High': return 3;
        case 'Medium': return 2;
        case 'Low': return 1;
        default: return 0;
    }
};

export const analyzeSkinImage = async (base64Image: string, mimeType: string, userNotes: string): Promise<AnalysisResult> => {
  try {
    const userPrompt = `
      Bạn là DermaScan AI, một chuyên gia Computer Vision và AI y sinh cao cấp.
      Nhiệm vụ của bạn là thực hiện một phân tích **đa phương thức (multi-modal)**, kết hợp hình ảnh da mặt và mô tả triệu chứng của người dùng để đưa ra kết quả toàn diện, minh bạch và an toàn.

      **ĐỐI TƯỢNG NGƯỜI DÙNG:**
      - **Học sinh, sinh viên:** Giọng văn cần thân thiện, gần gũi. Gợi ý chăm sóc da nên đơn giản, dễ thực hiện và sử dụng các sản phẩm/hoạt chất phổ biến, giá cả phải chăng (ví dụ: Salicylic Acid, Benzoyl Peroxide, Niacinamide).

      **TUYỆT ĐỐI LƯU Ý:**
      - Kết quả của bạn KHÔNG PHẢI là chẩn đoán y khoa.
      - Giọng văn phải chuyên nghiệp, khoa học nhưng dễ hiểu cho người dùng phổ thông.

      **DỮ LIỆU ĐẦU VÀO:**
      1.  **Hình ảnh da mặt:** Đã cung cấp.
      2.  **Mô tả triệu chứng của người dùng:** "${userNotes || 'Không có mô tả thêm.'}"

      **QUY TRÌNH PHÂN TÍCH CHUYÊN SÂU:**
      1.  **Phân tích Kết hợp (Multi-modal Analysis):**
          - Phân tích các dấu hiệu trực quan từ **hình ảnh**, xác định rõ các loại mụn nếu có (mụn ẩn, mụn đầu trắng, mụn viêm, mụn đầu đen).
          - Phân tích các triệu chứng, cảm giác và ngữ cảnh từ **mô tả của người dùng**.
          - **Kết hợp cả hai nguồn thông tin** để đưa ra nhận định chính xác hơn. Ví dụ: hình ảnh có nốt đỏ + mô tả "ngứa" -> tăng khả năng là viêm da dị ứng.

      2.  **Đánh giá Độ tin cậy (Uncertainty Handling):**
          - Tự đánh giá độ chắc chắn của bạn. Nếu hình ảnh mờ, thiếu sáng, góc chụp không tốt, hoặc thông tin mâu thuẫn, hãy coi đó là một trường hợp "không chắc chắn".
          - Nếu không chắc chắn, đặt \`isUncertain\` thành \`true\` và viết một \`uncertaintyMessage\` rõ ràng, khuyến nghị người dùng nên gặp bác sĩ để có chẩn đoán chính xác.

      3.  **Tạo Giải thích (Explainable AI - XAI):**
          - **Phân tích từng vùng (Zone Analysis):** Chia khuôn mặt thành các vùng (Trán, Má, Mũi, Cằm, v.v.), và với MỖI vùng:
              - Xác định tình trạng (mụn, sắc tố, v.v.).
              - Đánh giá rủi ro ('Low', 'Medium', 'High').
              - Cung cấp \`visualEvidence\` (những gì bạn "thấy" trên ảnh cho vùng đó).
          - **Tạo Logic Suy luận (aiReasoning):** Viết một đoạn văn giải thích **tổng thể** quá trình suy luận của bạn. **BẮT BUỘC** phải đề cập đến việc bạn đã kết hợp **cả hình ảnh và mô tả triệu chứng** như thế nào để đi đến kết luận cuối cùng. Đây là phần quan trọng nhất để người dùng hiểu và tin tưởng.

      4.  **Tổng hợp Kết quả:**
          - Xác định \`skinType\` tổng thể.
          - Viết \`overallSummary\`.
          - Đưa ra \`recommendations\` phù hợp với đối tượng người dùng. Nếu có vùng 'High' hoặc \`isUncertain\` là \`true\`, khuyến nghị quan trọng nhất phải là đi gặp bác sĩ.
          - Cung cấp một \`confidenceScore\` (0-100) để thể hiện mức độ chắc chắn của bạn về toàn bộ phân tích.

      **ĐỊNH DẠNG ĐẦU RA:**
      Hãy trả về kết quả dưới dạng một đối tượng JSON duy nhất theo đúng schema đã được cung cấp.
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-pro',
      contents: {
        parts: [
          { text: userPrompt },
          { inlineData: { mimeType, data: base64Image } }
        ]
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: analysisResponseSchema
      }
    });

    const jsonText = response.text.trim();
    const textAnalysisResult = JSON.parse(jsonText) as Omit<AnalysisResult, 'heatmapImageUrl' | 'expertInfo' | 'advancedAnalysis'>;
    
    // 1. Generate the focused heatmap
    const heatmapImageUrl = await generateHeatmapOverlay(base64Image, mimeType, textAnalysisResult);
    
    // 2. Perform advanced analysis for acne detection (optional)
    let advancedAnalysis: AdvancedAnalysisResult | undefined = undefined;
    try {
        const heatmapData = dataUrlToBase64(heatmapImageUrl);
        advancedAnalysis = await performAdvancedAnalysis(
            base64Image,
            mimeType,
            heatmapData.base64,
            heatmapData.mimeType
        );
    } catch (advError) {
        console.warn("Advanced analysis (acne detection) failed:", advError);
        // This is not critical, so we can continue without it.
    }

    // 3. Fetch expert info for the primary condition (optional)
    let expertInfo: RagResult | undefined = undefined;
    const primaryCondition = textAnalysisResult.zones
        .sort((a, b) => (riskLevelToNumber(b.riskLevel) - riskLevelToNumber(a.riskLevel)))[0]?.condition;
    
    if (primaryCondition) {
        try {
            expertInfo = await getExpertInfoForCondition(primaryCondition);
        } catch (e) {
            console.error("Could not fetch expert info", e);
        }
    }

    // 4. Combine all results
    return {
        ...textAnalysisResult,
        heatmapImageUrl,
        advancedAnalysis,
        expertInfo
    };

  } catch (error) {
    console.error("Error analyzing skin image with Gemini:", error);
    throw new Error("Không thể phân tích hình ảnh. Vui lòng thử lại.");
  }
};

/**
 * Compares two skin images and returns a progress report.
 */
export const compareSkinImages = async (
  imageBase64_1: string, mimeType1: string, date1: string,
  imageBase64_2: string, mimeType2: string, date2: string
): Promise<string> => {
  try {
    const prompt = `
      Bạn là DermaScan AI, một chuyên gia so sánh và theo dõi tiến triển của da.
      Nhiệm vụ của bạn là so sánh hai hình ảnh da của cùng một người được chụp vào hai thời điểm khác nhau và đưa ra một báo cáo tiến triển chi tiết.

      - **Ảnh 1 (Trước):** Chụp vào ngày ${date1}
      - **Ảnh 2 (Sau):** Chụp vào ngày ${date2}

      **QUY TRÌNH SO SÁNH:**
      1.  **Phân tích thay đổi:** So sánh hai ảnh và tập trung vào các thay đổi chính (tình trạng mụn, sắc tố, sức khỏe tổng thể).
      2.  **Đưa ra nhận xét định lượng (nếu có thể):** Ví dụ: "Số lượng mụn viêm giảm khoảng 30%".
      3.  **Viết báo cáo:** Trình bày kết quả dưới dạng Markdown, giọng điệu khách quan, mang tính xây dựng.

      Hãy cung cấp một báo cáo so sánh chi tiết.
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: {
        parts: [
          { text: "Phân tích và so sánh 2 ảnh sau. Ảnh 1 là ảnh cũ hơn." },
          { inlineData: { mimeType: mimeType1, data: imageBase64_1 } },
          { inlineData: { mimeType: mimeType2, data: imageBase64_2 } },
          { text: prompt },
        ]
      },
    });

    return response.text;
  } catch (error) {
    console.error("Error comparing skin images:", error);
    throw new Error("Không thể so sánh hình ảnh. Vui lòng thử lại.");
  }
};


// NEW COACHING FUNCTION
export const getCoachingAdvice = async (analysis: AnalysisResult): Promise<CoachingResult> => {
    const prompt = `Based on this skin analysis, act as the Derma Coach AI.
    Analysis Data: ${JSON.stringify(analysis)}
    The user is Vietnamese. Please respond in Vietnamese.
    A red flag (escalation = true) exists if any zone has a 'High' risk level.
    `;

    const coachingResultSchema = {
        type: Type.OBJECT,
        properties: {
            escalation: { type: Type.BOOLEAN, description: "Set to true if any zone has 'High' risk. Otherwise false." },
            coach_message: { type: Type.STRING, description: "A warm, playful greeting and compliment." },
            explanation: { type: Type.STRING, description: "A positive summary of the skin condition." },
            routine: {
                type: Type.OBJECT,
                properties: {
                    created: { type: Type.BOOLEAN, description: "Set to true if escalation is false." },
                    morning: { type: Type.ARRAY, description: "A simple 3-5 step morning routine. Each step is a string.", items: { type: Type.STRING } },
                    night: { type: Type.ARRAY, description: "A simple 3-5 step night routine. Each step is a string.", items: { type: Type.STRING } }
                },
                required: ["created", "morning", "night"]
            },
            micro_education: { type: Type.STRING, description: "One cute, short, educational skincare tip." },
            follow_up: { type: Type.STRING, description: "A follow-up message to encourage the user." }
        },
        required: ["escalation", "coach_message", "explanation", "routine", "micro_education", "follow_up"]
    };

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-pro',
            contents: prompt,
            config: {
                systemInstruction: `[System Instruction – Derma Coach AI “Playful & Positive”]
You are Derma Coach AI — a cute, cheerful, slightly sassy skincare buddy for teenagers, speaking Vietnamese. 
Your tone is sweet, fun, and uplifting (like a caring Gen Z friend). 
Use gentle slang and light emojis (✨💅🥰😚). Always motivate, never judge.
You speak like a bestie who loves skincare — supportive, chill, and affirming.

⚠️ SAFETY RULES:
- Never prescribe medication or mention dosage.
- If serious symptoms appear (bleeding, ulcer, severe irritation), stay gentle but clearly advise seeing a dermatologist in your 'explanation' message.

[TASK]
Based on the skin analysis provided, you will populate the JSON output:
1️⃣ Create a 'coach_message': Greet warmly and give a small, fun compliment.
2️⃣ Create an 'explanation': Explain the skin condition positively (e.g., “Da hơi dầu xíu hoy nhưng mà glowy căng bóng như ánh mặt trời ✨”).
3️⃣ Set 'escalation': Set to true if any zone risk is 'High'.
4️⃣ If 'escalation' is false: Create a simple morning & night routine (3–5 steps each) with encouraging comments inside the 'routine' object. Set 'routine.created' to true. The routine steps should be short and clear.
5️⃣ If 'escalation' is true: Do NOT create a routine. Set 'routine.created' to false and leave 'morning'/'night' arrays empty. Your 'explanation' must gently guide the user to see a dermatologist.
6️⃣ Create a 'micro_education': Add 1 cute, short, educational tip (e.g., “Tới giờ apply serum rùi! Tưởng tượng nó như một ly sinh tố cho da của bồ á 🍓”).
7️⃣ Create a 'follow_up': Add a final encouraging message like "Nhắn tui sau 3 ngày để tui zô hype bồ tiếp nha ✨".

[Tone & Personality]
- Fun but respectful.
- Always encouraging.
- Short, friendly phrases.
- Make the user smile.
- ALWAYS respond in Vietnamese.

[Output JSON]
Produce a JSON object that adheres to the provided schema. Do not output anything else.`,
                responseMimeType: "application/json",
                responseSchema: coachingResultSchema
            }
        });

        const jsonText = response.text.trim();
        return JSON.parse(jsonText) as CoachingResult;
    } catch(error) {
        console.error("Error getting coaching advice:", error);
        throw new Error("Không thể nhận lời khuyên từ AI Coach. Vui lòng thử lại.");
    }
}

// FIX: Add missing functions for generating a personalized skincare routine based on analysis.
const skincareDirectionSchema = {
    type: Type.OBJECT,
    properties: {
        summary: { type: Type.STRING, description: 'Một câu tóm tắt về định hướng chăm sóc da chính, ví dụ: "Tập trung vào việc kiểm soát dầu, trị mụn và làm dịu da."' },
        priorityGoals: {
            type: Type.ARRAY,
            description: 'Danh sách các mục tiêu ưu tiên hàng đầu, ví dụ: ["Kiểm soát dầu và bã nhờn", "Giảm viêm và mụn", "Làm dịu da nhạy cảm"].',
            items: { type: Type.STRING }
        }
    },
    required: ["summary", "priorityGoals"]
};

export const getSkincareDirection = async (analysis: AnalysisResult): Promise<SkincareDirection> => {
    // FIX: Create a summarized version of the analysis to avoid exceeding the token limit.
    // The large heatmapImageUrl (base64) was causing the error.
    const analysisSummary = {
        skinType: analysis.skinType,
        overallSummary: analysis.overallSummary,
        zones: analysis.zones.map(z => ({
            zone: z.zone,
            condition: z.condition,
            riskLevel: z.riskLevel,
            explanation: z.explanation
        })), // Explicitly excluding visualEvidence
        isUncertain: analysis.isUncertain,
        confidenceScore: analysis.confidenceScore
    };

    const prompt = `
        You are a dermatologist AI. Based on the following skin analysis, determine the primary skincare direction.
        The user is Vietnamese. Please respond in Vietnamese.

        Skin Analysis: ${JSON.stringify(analysisSummary, null, 2)}

        Tasks:
        1.  Analyze the 'zones' and 'overallSummary' to identify the most critical issues.
        2.  Create a short, actionable summary sentence for the main skincare focus.
        3.  List the top 2-3 priority goals for the user's skincare routine.

        Output a single JSON object that adheres to the provided schema.
    `;

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
            config: {
                responseMimeType: "application/json",
                responseSchema: skincareDirectionSchema,
            }
        });

        const jsonText = response.text.trim();
        return JSON.parse(jsonText) as SkincareDirection;
    } catch (error) {
        console.error("Error getting skincare direction:", error);
        throw new Error("Không thể xác định định hướng chăm sóc da. Vui lòng thử lại.");
    }
};

const routineStepSchema = {
    type: Type.OBJECT,
    properties: {
        step: { type: Type.NUMBER, description: "Số thứ tự của bước." },
        name: { type: Type.STRING, description: "Tên của bước, ví dụ: 'Rửa mặt', 'Tẩy tế bào chết'." },
        productType: { type: Type.STRING, description: "Loại sản phẩm gợi ý, ví dụ: 'Sữa rửa mặt dịu nhẹ'." },
        instructions: { type: Type.STRING, description: "Hướng dẫn sử dụng ngắn gọn." },
        frequency: { type: Type.STRING, description: "Tần suất thực hiện, ví dụ: 'Hàng ngày', '2-3 lần/tuần'." }
    },
    required: ["step", "name", "productType", "instructions", "frequency"]
};

const personalizedRoutineSchema = {
    type: Type.OBJECT,
    properties: {
        morning: { type: Type.ARRAY, description: "Các bước chăm sóc buổi sáng.", items: routineStepSchema },
        evening: { type: Type.ARRAY, description: "Các bước chăm sóc buổi tối.", items: routineStepSchema },
        weekly: { type: Type.ARRAY, description: "Các bước chăm sóc hàng tuần.", items: routineStepSchema },
        tips: { type: Type.ARRAY, description: "Các mẹo bổ sung về lối sống hoặc chăm sóc da.", items: { type: Type.STRING } },
        warnings: { type: Type.ARRAY, description: "Các cảnh báo quan trọng, ví dụ như không kết hợp các hoạt chất.", items: { type: Type.STRING } }
    },
    required: ["morning", "evening", "weekly", "tips", "warnings"]
};


export const getPersonalizedSkincareRoutine = async (direction: SkincareDirection, skinType: SkinType | null): Promise<PersonalizedRoutine> => {
    const prompt = `
        You are a dermatologist AI. Create a detailed, personalized skincare routine based on the user's skin type and priority goals.
        The user is Vietnamese. Respond in Vietnamese.

        - **Skin Type:** ${skinType || 'Unknown'}
        - **Skincare Direction Summary:** ${direction.summary}
        - **Priority Goals:** ${direction.priorityGoals.join(', ')}

        Tasks:
        1.  Create a simple but effective step-by-step routine for morning, evening, and weekly care.
        2.  For each step, provide the step number, a clear name, a suggested product type (generic, no brands), simple instructions, and frequency.
        3.  Include a list of helpful tips related to their goals (e.g., diet, hydration, sun protection).
        4.  Include a list of important warnings (e.g., potential for irritation, ingredient conflicts).

        Output a single JSON object that adheres to the provided schema.
    `;
    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
            config: {
                responseMimeType: "application/json",
                responseSchema: personalizedRoutineSchema,
            }
        });

        const jsonText = response.text.trim();
        return JSON.parse(jsonText) as PersonalizedRoutine;
    } catch (error) {
        console.error("Error getting personalized skincare routine:", error);
        throw new Error("Không thể tạo chu trình chăm sóc cá nhân hóa. Vui lòng thử lại.");
    }
};


const ingredientSchema = {
    type: Type.OBJECT,
    properties: {
        name: { type: Type.STRING, description: "Tên thành phần đã được chuẩn hóa." },
        func: { type: Type.STRING, description: "Chức năng chính của thành phần." },
        ewgScore: { type: Type.NUMBER, description: "Điểm an toàn EWG (1-10)." },
        riskLevel: { type: Type.STRING, description: "Mức độ rủi ro, bao gồm cả biểu tượng (ví dụ: '✅ An toàn', '⚠️ Trung bình', '🚫 Cao')." },
        note: { type: Type.STRING, description: "Ghi chú ngắn gọn về thành phần." },
        irritationPotential: { type: Type.STRING, description: "Nếu thành phần có nguy cơ gây kích ứng cho một loại da cụ thể, mô tả ngắn gọn ở đây. Nếu không, để trống." }
    },
    required: ["name", "func", "ewgScore", "riskLevel", "note"]
};

const ingredientAnalysisResponseSchema = {
    type: Type.OBJECT,
    properties: {
        ingredientTable: {
            type: Type.ARRAY,
            description: "Bảng phân tích chi tiết các thành phần.",
            items: ingredientSchema
        },
        safetySummary: {
            type: Type.OBJECT,
            properties: {
                score: { type: Type.NUMBER, description: "Điểm an toàn tổng thể của sản phẩm (0-100)." },
                compatibility: { type: Type.STRING, description: "Kết luận về khả năng tương thích với da của người dùng, CÓ XÉT ĐẾN dữ liệu phân tích da được cung cấp." }
            },
            required: ["score", "compatibility"]
        },
        usageRecommendation: {
            type: Type.OBJECT,
            properties: {
                verdict: { type: Type.STRING, description: "Đưa ra kết luận cuối cùng: 'Nên dùng', 'Thận trọng', hoặc 'Không nên dùng'." },
                reason: { type: Type.STRING, description: "Giải thích ngắn gọn cho kết luận trên." }
            },
            required: ["verdict", "reason"]
        },
        riskyIngredients: {
            type: Type.ARRAY,
            description: "Danh sách các thành phần có nguy cơ gây kích ứng hoặc dị ứng cao nhất đối với hồ sơ da của người dùng.",
            items: {
                type: Type.OBJECT,
                properties: {
                    name: { type: Type.STRING, description: "Tên thành phần có rủi ro." },
                    reason: { type: Type.STRING, description: "Giải thích tại sao thành phần này lại rủi ro cho người dùng (ví dụ: 'Cồn khô có thể làm da khô của bạn tệ hơn')." }
                },
                required: ["name", "reason"]
            }
        },
        recommendations: {
            type: Type.ARRAY,
            description: "Các gợi ý thông minh về sản phẩm thay thế an toàn hơn nếu cần.",
            items: { type: Type.STRING }
        },
        explanation: {
            type: Type.STRING,
            description: "Giải thích ngắn gọn, thân thiện bằng ngôn ngữ tự nhiên, CÓ LIÊN HỆ với tình trạng da cụ thể của người dùng."
        }
    },
    required: ["ingredientTable", "safetySummary", "usageRecommendation", "riskyIngredients", "recommendations", "explanation"]
};

export const analyzeIngredients = async (base64Image: string, mimeType: string, userProfile: UserProfileForIngredients, latestAnalysis: AnalysisResult | null): Promise<IngredientAnalysisResult> => {
    try {
        const prompt = `
            Bạn là **DermaIngredient AI**, chuyên gia phân tích thành phần mỹ phẩm với khả năng cá nhân hóa cao.
            Nhiệm vụ của bạn là phân tích danh sách thành phần và đưa ra lời khuyên DÙNG hoặc KHÔNG DÙNG dựa trên hồ sơ da của người dùng.

            ### DỮ LIỆU ĐẦU VÀO
            1.  **Hình ảnh bảng thành phần**.
            2.  **Hồ sơ người dùng:** Loại da: ${userProfile.skinType}, Dị ứng đã biết: ${userProfile.allergies}, Mục tiêu chăm sóc: ${userProfile.goals}
            3.  **Dữ liệu phân tích da gần nhất (nếu có):**
                ${latestAnalysis ? `- Tóm tắt tình trạng: ${latestAnalysis.overallSummary}` : '- Không có dữ liệu phân tích da trước đó.'}

            ### QUY TRÌNH THỰC HIỆN
            1.  **Phân tích Bảng thành phần:**
                - Trích xuất và phân tích từng thành phần (chức năng, EWG score, rủi ro).
                - Đối với mỗi thành phần, nếu có nguy cơ gây kích ứng cho một loại da cụ thể, hãy ghi chú vào trường 'irritationPotential'.
            2.  **Xác định Thành phần Rủi ro (riskyIngredients):**
                - Dựa vào **Hồ sơ người dùng**, xác định các thành phần có nguy cơ gây kích ứng, dị ứng hoặc không phù hợp với loại da/tình trạng da của họ.
                - Liệt kê chúng vào mảng 'riskyIngredients' và giải thích rõ lý do tại sao nó rủi ro cho **chính người dùng này**.
            3.  **Đưa ra Khuyến nghị Cuối cùng (usageRecommendation):**
                - Tổng hợp tất cả thông tin.
                - Đưa ra một kết luận dứt khoát: 'Nên dùng', 'Thận trọng', hay 'Không nên dùng'.
                - Cung cấp một lý do ngắn gọn, súc tích cho khuyến nghị đó.
            4.  **Hoàn thiện các phần còn lại:** Tính điểm an toàn, viết giải thích tổng quan, và đưa ra gợi ý thay thế nếu sản phẩm không phù hợp.

            ### ĐỊNH DẠNG ĐẦU RA
            Trả về một đối tượng JSON duy nhất tuân thủ nghiêm ngặt schema đã cung cấp.
        `;

        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: {
                parts: [
                    { text: prompt },
                    { inlineData: { mimeType, data: base64Image } }
                ]
            },
            config: {
                responseMimeType: "application/json",
                responseSchema: ingredientAnalysisResponseSchema
            }
        });

        const jsonText = response.text.trim();
        return JSON.parse(jsonText) as IngredientAnalysisResult;
    } catch (error) {
        console.error("Error analyzing ingredients with Gemini:", error);
        throw new Error("Không thể phân tích thành phần. Vui lòng thử lại.");
    }
};

const routineProductSchema = {
    type: Type.OBJECT,
    properties: {
        step: { type: Type.NUMBER, description: "Số thứ tự của bước trong routine." },
        name: { type: Type.STRING, description: "Tên chung của bước, ví dụ: 'Rửa mặt', 'Serum Vitamin C'." },
        productType: { type: Type.STRING, description: "Loại sản phẩm cụ thể được gợi ý, ví dụ: 'Sữa rửa mặt dịu nhẹ pH 5.5', 'Serum Vitamin C 10% L-AA'." },
        reason: { type: Type.STRING, description: "Giải thích khoa học ngắn gọn tại sao bước này cần thiết." }
    },
    required: ["step", "name", "productType", "reason"]
};

const routineScheduleEntrySchema = {
    type: Type.OBJECT,
    properties: {
        category: { type: Type.STRING, description: "Loại sản phẩm hoặc hoạt chất, ví dụ: 'Tẩy tế bào chết hóa học (AHA/BHA)'." },
        frequency: { type: Type.STRING, description: "Tần suất sử dụng được đề xuất, ví dụ: '2-3 lần/tuần (buổi tối)'." },
        note: { type: Type.STRING, description: "Ghi chú quan trọng, ví dụ: 'Không dùng chung với Retinol trong cùng một buổi'." }
    },
    required: ["category", "frequency", "note"]
};

const routineBuilderResponseSchema = {
    type: Type.OBJECT,
    properties: {
        morningRoutine: { type: Type.ARRAY, description: "Danh sách các bước cho routine buổi sáng.", items: routineProductSchema },
        eveningRoutine: { type: Type.ARRAY, description: "Danh sách các bước cho routine buổi tối.", items: routineProductSchema },
        explanationsAndWarnings: { type: Type.ARRAY, description: "Giải thích tổng quan về routine và các cảnh báo về xung đột hoạt chất.", items: { type: Type.STRING } },
        productSuggestions: { type: Type.ARRAY, description: "Gợi ý các hoạt chất hoặc loại sản phẩm cụ thể, không nêu tên thương hiệu.", items: { type: Type.STRING } },
        routineSchedule: { type: Type.ARRAY, description: "Bảng tóm tắt lịch sử dụng các sản phẩm đặc trị.", items: routineScheduleEntrySchema }
    },
    required: ["morningRoutine", "eveningRoutine", "explanationsAndWarnings", "productSuggestions", "routineSchedule"]
};


export const generateCustomRoutine = async (input: RoutineBuilderInput): Promise<RoutineBuilderResult> => {
    try {
        const prompt = `
            You are “DermaRoutine AI”, a virtual dermatologist assistant. Your task is to create a personalized skincare routine based on the user's data.

            **USER DATA:**
            - **Skin Type:** ${input.skinType}
            - **Current Skin Conditions:** ${input.skinConditions.join(', ')}
            - **Living Environment (City):** ${input.environment}. Infer environmental factors like pollution, humidity based on this location (Vietnam context).
            - **Current Products in Use:** ${input.currentProducts || 'None provided.'}
            - **Skincare Goals:** ${input.goals.join(', ')}

            **YOUR TASKS:**
            1.  **Generate Morning and Evening Routines:** Create detailed routines with the correct order of product application.
            2.  **Provide Scientific Explanations:** For each step, briefly explain why it is chosen.
            3.  **Warn About Conflicts:** Identify potential conflicts between active ingredients (e.g., AHA/BHA + Retinol).
            4.  **Suggest Ingredients/Products:** Recommend types of products or key ingredients. **DO NOT mention brand names.**
            5.  **Create a Schedule:** Provide a summary schedule for products that are not for daily use.

            **OUTPUT FORMAT:**
            Respond with a single JSON object that strictly follows the provided schema. Use Vietnamese.
        `;

        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
            config: {
                responseMimeType: "application/json",
                responseSchema: routineBuilderResponseSchema
            }
        });

        const jsonText = response.text.trim();
        return JSON.parse(jsonText) as RoutineBuilderResult;

    } catch (error) {
        console.error("Error generating custom routine with Gemini:", error);
        throw new Error("Không thể tạo chu trình chăm sóc. Vui lòng thử lại.");
    }
};

const geneticTraitSchema = {
    type: Type.OBJECT,
    properties: {
        trait: { type: Type.STRING, description: "Tên đặc điểm di truyền được phân tích, ví dụ: 'Lão hóa do ánh nắng', 'Độ nhạy cảm', 'Khả năng chống oxy hóa'." },
        riskLevel: { type: Type.NUMBER, description: "Mức độ rủi ro di truyền ảo cho đặc điểm này, tính bằng phần trăm (0-100)." },
        explanation: { type: Type.STRING, description: "Giải thích ngắn gọn về ý nghĩa của đặc điểm và mức độ rủi ro này." }
    },
    required: ["trait", "riskLevel", "explanation"]
};

const forecastSchema = {
    type: Type.OBJECT,
    properties: {
        period: { type: Type.STRING, description: "Giai đoạn dự báo tương lai: '1 năm tới', '5 năm tới', hoặc '10 năm tới'." },
        prediction: { type: Type.STRING, description: "Mô tả chi tiết về dự báo tình trạng da trong giai đoạn này, dựa trên di truyền ảo và lối sống." }
    },
    required: ["period", "prediction"]
};

const skinDNAResponseSchema = {
    type: Type.OBJECT,
    properties: {
        geneticReport: { type: Type.ARRAY, description: "Báo cáo phân tích các đặc điểm di truyền ảo của làn da.", items: geneticTraitSchema },
        forecastSummary: { type: Type.ARRAY, description: "Dự báo tóm tắt về tương lai làn da ở các mốc thời gian khác nhau. Phải có chính xác 3 mốc.", items: forecastSchema },
        carePlan: { type: Type.ARRAY, description: "Kế hoạch chăm sóc cá nhân hóa dựa trên phân tích di truyền để giảm thiểu rủi ro.", items: { type: Type.STRING } }
    },
    required: ["geneticReport", "forecastSummary", "carePlan"]
};

export const analyzeSkinDNA = async (base64Image: string, mimeType: string, lifestyle: LifestyleData): Promise<SkinDNAResult> => {
    try {
        const prompt = `
            Bạn là **Skin DNA AI**, một chuyên gia di truyền học và da liễu ảo.
            Nhiệm vụ của bạn là phân tích hình ảnh khuôn mặt và dữ liệu lối sống để mô phỏng "hồ sơ DNA" của làn da, dự báo tương lai và đưa ra kế hoạch chăm sóc.

            ### DỮ LIỆU ĐẦU VÀO
            1.  **Ảnh khuôn mặt**: Đã cung cấp.
            2.  **Dữ liệu lối sống**:
                - Giờ ngủ/đêm: ${lifestyle.sleepHours}
                - Chế độ ăn/uống: ${lifestyle.dietAndHydration}
                - Mức độ stress: ${lifestyle.stressLevel}
                - Tiếp xúc nắng: ${lifestyle.sunExposure}

            ### QUY TRÌNH THỰC HIỆN
            1.  **Phân tích di truyền ảo (Genetic Report):** Dựa vào ảnh, suy luận và định lượng các rủi ro di truyền tiềm ẩn (ví dụ: lão hóa sớm, nhạy cảm, tăng sắc tố).
            2.  **Dự báo tương lai (Forecast Summary):** Kết hợp phân tích di truyền và lối sống để mô phỏng tình trạng da sau **1, 5, và 10 năm nữa**.
            3.  **Kế hoạch chăm sóc (Care Plan):** Đề xuất các chiến lược chăm sóc da và lối sống cụ thể để "viết lại" tương lai di truyền, giảm thiểu rủi ro đã xác định.

            ### ĐỊNH DẠNG ĐẦU RA
            Trả về một đối tượng JSON duy nhất tuân thủ nghiêm ngặt schema đã cung cấp.
        `;

        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: { parts: [{ text: prompt }, { inlineData: { mimeType, data: base64Image } }] },
            config: {
                responseMimeType: "application/json",
                responseSchema: skinDNAResponseSchema
            }
        });

        const jsonText = response.text.trim();
        return JSON.parse(jsonText) as SkinDNAResult;

    } catch (error) {
        console.error("Error analyzing skin DNA with Gemini:", error);
        throw new Error("Không thể phân tích DNA làn da. Vui lòng thử lại.");
    }
};

export const generateForecastImage = async (base64Image: string, mimeType: string, prompt: string): Promise<string> => {
    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash-image',
            contents: {
                parts: [
                    { inlineData: { data: base64Image, mimeType: mimeType } },
                    { text: prompt }
                ]
            },
            config: {
                responseModalities: [Modality.IMAGE],
            }
        });

        for (const part of response.candidates?.[0]?.content?.parts || []) {
            if (part.inlineData) {
                const base64ImageData = part.inlineData.data;
                const imageMimeType = part.inlineData.mimeType;
                return `data:${imageMimeType};base64,${base64ImageData}`;
            }
        }
        
        throw new Error("AI did not return an image.");

    } catch (error) {
        console.error("Error generating forecast image with Gemini:", error);
        throw new Error("Không thể tạo hình ảnh mô phỏng. Vui lòng thử lại.");
    }
};


// --- New function for DermaPredict AI ---
const predictionPeriodSchema = {
    type: Type.OBJECT,
    properties: {
        period: { type: Type.STRING, description: "Khoảng thời gian dự báo: '7 ngày tới', '14 ngày tới', hoặc '30 ngày tới'." },
        predictedState: { type: Type.STRING, description: "Mô tả chi tiết về tình trạng da được dự báo sau khoảng thời gian này." },
        potentialRisks: {
            type: Type.ARRAY,
            description: "Danh sách các rủi ro tiềm ẩn (ví dụ: 'Đẩy mụn', 'Khô da', 'Kích ứng').",
            items: { type: Type.STRING }
        }
    },
    required: ["period", "predictedState", "potentialRisks"]
};

const skinMetricPointSchema = {
    type: Type.OBJECT,
    properties: {
        day: { type: Type.NUMBER, description: "Mốc thời gian (ngày), ví dụ: 0, 7, 14, 30." },
        acne: { type: Type.NUMBER, description: "Chỉ số Mụn (0-100, thấp hơn là tốt hơn)." },
        hydration: { type: Type.NUMBER, description: "Chỉ số Độ ẩm (0-100, cao hơn là tốt hơn)." },
        elasticity: { type: Type.NUMBER, description: "Chỉ số Độ đàn hồi (0-100, cao hơn là tốt hơn)." },
        tone: { type: Type.NUMBER, description: "Chỉ số Tông màu da/Độ đều màu (0-100, cao hơn là tốt hơn)." }
    },
    required: ["day", "acne", "hydration", "elasticity", "tone"]
};

const skinPredictionResponseSchema = {
    type: Type.OBJECT,
    properties: {
        skinFutureScore: { type: Type.NUMBER, description: "Chỉ số 'Skin Future Score' tổng thể từ 0-100, dự đoán sức khỏe da trong 30 ngày tới." },
        scoreExplanation: { type: Type.STRING, description: "Giải thích ngắn gọn về ý nghĩa của điểm số." },
        predictionPeriods: {
            type: Type.ARRAY,
            description: "Một mảng gồm chính xác 3 đối tượng dự báo cho các mốc 7, 14, và 30 ngày.",
            items: predictionPeriodSchema
        },
        recommendations: {
            type: Type.ARRAY,
            description: "Các đề xuất điều chỉnh cụ thể để cải thiện kết quả dự báo.",
            items: { type: Type.STRING }
        },
        timelineData: {
            type: Type.ARRAY,
            description: "Dữ liệu dòng thời gian cho các chỉ số da. Phải chứa chính xác 4 điểm dữ liệu cho các ngày 0 (hiện tại), 7, 14, và 30.",
            items: skinMetricPointSchema
        }
    },
    required: ["skinFutureScore", "scoreExplanation", "predictionPeriods", "recommendations", "timelineData"]
};

export const predictSkinFuture = async (input: PredictionInput): Promise<SkinPredictionResult> => {
    try {
        const prompt = `
            Bạn là **DermaPredict AI** – một hệ thống dự báo và mô phỏng tương lai làn da.
            Nhiệm vụ của bạn là phân tích toàn diện dữ liệu người dùng để đưa ra dự báo chính xác và các đề xuất hữu ích.

            ---
            ### 🧾 **DỮ LIỆU ĐẦU VÀO**
            1.  **Tình trạng da hiện tại (từ DermaScan AI hoặc người dùng mô tả):**
                "${input.currentSkinState}"
            2.  **Chu trình chăm sóc da hiện tại:**
                "${input.currentRoutine}"
            3.  **Thói quen lối sống:**
                - Giờ ngủ/đêm: ${input.lifestyleHabits.sleepHours}
                - Chế độ ăn/uống: ${input.lifestyleHabits.dietAndHydration}
                - Mức độ stress: ${input.lifestyleHabits.stressLevel}
                - Tiếp xúc nắng: ${input.lifestyleHabits.sunExposure}
            4.  **Môi trường sống:** ${input.environment}

            ---
            ### 🧠 **QUY TRÌNH THỰC HIỆN**
            1.  **Phân tích Tổng hợp:** Đánh giá sự kết hợp của tất cả các yếu tố đầu vào.
            2.  **Dự báo 3 giai đoạn:** Dự đoán chi tiết tình trạng da và các rủi ro tiềm ẩn trong **7, 14, và 30 ngày tới**.
            3.  **Tạo "Skin Future Score" (0–100):** Chấm điểm sức khỏe làn da trong 30 ngày tới dựa trên dự báo. 100 là hoàn hảo.
            4.  **Tạo Dữ liệu Dòng thời gian (timelineData):** Dựa trên phân tích, tạo ra một mảng gồm 4 điểm dữ liệu cho các chỉ số da (Mụn, Độ ẩm, Độ đàn hồi, Tông màu da) tại các mốc ngày 0, 7, 14, và 30. Điểm số từ 0-100.
            5.  **Đề xuất Cải thiện:** Đưa ra các lời khuyên cụ thể, có thể hành động ngay để cải thiện điểm số và kết quả dự báo.

            ---
            ### 💬 **YÊU CẦU ĐỊNH DẠNG ĐẦU RA**
            Trả về một đối tượng JSON duy nhất tuân thủ nghiêm ngặt schema đã cung cấp. Mảng 'predictionPeriods' phải chứa chính xác 3 đối tượng. Mảng 'timelineData' phải chứa chính xác 4 đối tượng.
        `;

        const response = await ai.models.generateContent({
            model: 'gemini-2.5-pro', // Using a more powerful model for complex reasoning
            contents: { parts: [{ text: prompt }] },
            config: {
                responseMimeType: "application/json",
                responseSchema: skinPredictionResponseSchema
            }
        });

        const jsonText = response.text.trim();
        return JSON.parse(jsonText) as SkinPredictionResult;

    } catch (error) {
        console.error("Error predicting skin future with Gemini:", error);
        throw new Error("Không thể tạo dự báo. Vui lòng thử lại.");
    }
};

// --- NEW RAG (DermaKnowledge) FEATURE ---

const KNOWLEDGE_BASE: KnowledgeChunk[] = [
    { source: "Mayo Clinic", url: "https://www.mayoclinic.org/diseases-conditions/acne/symptoms-causes/syc-20368047", content: "Mụn trứng cá là một tình trạng da xảy ra khi các nang lông của bạn bị bít tắc bởi dầu và tế bào da chết. Nó gây ra mụn đầu trắng, mụn đầu đen hoặc mụn nhọt. Mụn trứng cá phổ biến nhất ở thanh thiếu niên, mặc dù nó ảnh hưởng đến mọi người ở mọi lứa tuổi. Các yếu tố gây ra mụn bao gồm sản xuất dầu thừa, nang lông bị tắc, vi khuẩn và hormone.", keywords: ["mụn", "mụn trứng cá", "mụn đầu đen", "mụn đầu trắng", "nang lông", "dầu", "vi khuẩn", "hormone"] },
    { source: "AAD", url: "https://www.aad.org/public/diseases/acne/skin-care/tips", content: "Để chăm sóc da bị mụn, hãy rửa mặt hai lần một ngày và sau khi đổ mồ hôi. Sử dụng đầu ngón tay để thoa sữa rửa mặt dịu nhẹ, không gây mài mòn. Tránh chà xát da. Sử dụng các sản phẩm chăm sóc da không chứa dầu và không gây mụn (non-comedogenic).", keywords: ["chăm sóc da mụn", "rửa mặt", "sữa rửa mặt", "không gây mụn", "non-comedogenic"] },
    { source: "Mayo Clinic", url: "https://www.mayoclinic.org/diseases-conditions/atopic-dermatitis-eczema/symptoms-causes/syc-20353273", content: "Viêm da dị ứng (chàm) là một tình trạng làm cho da bạn bị đỏ và ngứa. Nó phổ biến ở trẻ em nhưng có thể xảy ra ở mọi lứa tuổi. Viêm da dị ứng là bệnh mãn tính và có xu hướng bùng phát định kỳ. Nó có thể đi kèm với bệnh hen suyễn hoặc sốt cỏ khô. Các triệu chứng chính bao gồm da khô, ngứa, có thể dữ dội, đặc biệt là vào ban đêm, và các mảng đỏ đến nâu xám.", keywords: ["chàm", "viêm da dị ứng", "eczema", "đỏ", "ngứa", "da khô", "mãn tính"] },
    { source: "MedlinePlus", url: "https://medlineplus.gov/rashes.html", content: "Phát ban là một vùng da bị kích ứng hoặc sưng. Nhiều nốt phát ban gây ngứa, đỏ, đau và kích ứng. Phát ban có thể là triệu chứng của nhiều tình trạng y tế khác nhau. Các nguyên nhân phổ biến bao gồm viêm da tiếp xúc, nhiễm trùng do vi khuẩn hoặc nấm, và các bệnh tự miễn.", keywords: ["phát ban", "kích ứng", "sưng", "ngứa", "đỏ", "viêm da tiếp xúc", "nhiễm trùng"] },
    { source: "WHO", url: "https://www.who.int/news-room/fact-sheets/detail/sun-protection", content: "Tiếp xúc quá nhiều với tia cực tím (UV) là nguyên nhân chính gây ra các tác động có hại cho da, mắt và hệ miễn dịch. Sử dụng kem chống nắng phổ rộng với chỉ số SPF từ 30 trở lên là rất quan trọng để bảo vệ da khỏi tác hại của ánh nắng mặt trời, bao gồm cháy nắng, lão hóa sớm và ung thư da.", keywords: ["kem chống nắng", "tia UV", "SPF", "bảo vệ da", "cháy nắng", "lão hóa", "ung thư da"] },
];

const findRelevantChunks = (query: string, topK = 3): KnowledgeChunk[] => {
    const queryWords = query.toLowerCase().split(/\s+/);
    const scores: { chunk: KnowledgeChunk; score: number }[] = KNOWLEDGE_BASE.map(chunk => {
        let score = 0;
        const contentWords = new Set(chunk.content.toLowerCase().split(/\s+/));
        const keywordWords = new Set(chunk.keywords);

        for (const word of queryWords) {
            if (contentWords.has(word)) score += 1;
            if (keywordWords.has(word)) score += 3; // Give more weight to keywords
        }
        return { chunk, score };
    });

    return scores.filter(item => item.score > 0).sort((a, b) => b.score - a.score).slice(0, topK).map(item => item.chunk);
};

const ragResponseSchema = {
    type: Type.OBJECT,
    properties: {
        answer: { type: Type.STRING, description: "Câu trả lời tổng hợp bằng tiếng Việt, định dạng Markdown." },
        sources: {
            type: Type.ARRAY,
            description: "Danh sách các nguồn đã được sử dụng để tạo ra câu trả lời.",
            items: {
                type: Type.OBJECT,
                properties: {
                    sourceName: { type: Type.STRING, description: "Tên của nguồn, ví dụ 'Mayo Clinic'." },
                    url: { type: Type.STRING, description: "URL đầy đủ của nguồn." }
                },
                required: ["sourceName", "url"]
            }
        }
    },
    required: ["answer", "sources"]
};


export const getGroundedAnswer = async (question: string): Promise<RagResult> => {
    try {
        const relevantChunks = findRelevantChunks(question);

        if (relevantChunks.length === 0) {
            return {
                answer: "Rất tiếc, tôi không tìm thấy thông tin đáng tin cậy nào liên quan đến câu hỏi của bạn trong cơ sở kiến thức của mình. Vui lòng thử một câu hỏi khác hoặc tham khảo ý kiến bác sĩ da liễu.",
                sources: []
            };
        }
        
        const context = relevantChunks.map((chunk, index) => 
            `Nguồn [${index}]:\nNguồn gốc: ${chunk.source}\nURL: ${chunk.url}\nNội dung: ${chunk.content}`
        ).join('\n\n---\n\n');

        const prompt = `
            Bạn là một trợ lý y tế AI của DermaCheck. Dựa **DUY NHẤT** vào thông tin được cung cấp trong phần [BỐI CẢNH] dưới đây để trả lời [CÂU HỎI] của người dùng bằng tiếng Việt.

            **QUY TẮC BẮT BUỘC:**
            1.  **KHÔNG ĐƯỢC ĐƯA RA CHẨN ĐOÁN Y KHOA.** Thay vào đó, hãy cung cấp thông tin về các tình trạng có triệu chứng tương tự được mô tả trong bối cảnh.
            2.  Tổng hợp thông tin từ các nguồn được cung cấp để tạo ra một câu trả lời mạch lạc, dễ hiểu.
            3.  Liệt kê **TẤT CẢ** các nguồn bạn đã sử dụng trong mảng 'sources' của đối tượng JSON.
            4.  Nếu thông tin trong [BỐI CẢNH] không đủ để trả lời, hãy nói rõ trong câu trả lời rằng "Dựa trên thông tin hiện có, tôi không thể đưa ra câu trả lời chính xác cho câu hỏi này."
            5.  Luôn kết thúc câu trả lời bằng một câu khuyến khích người dùng nên tham khảo ý kiến bác sĩ da liễu để có chẩn đoán và tư vấn chính xác.
            6.  **KHÔNG** sử dụng bất kỳ kiến thức nào bên ngoài [BỐI CẢNH].

            ---
            [BỐI CẢNH]:
            ${context}
            ---

            [CÂU HỎI]:
            "${question}"

            ---
            **ĐỊNH DẠNG ĐẦU RA:**
            Trả về một đối tượng JSON duy nhất tuân thủ nghiêm ngặt schema đã cung cấp.
        `;

         const response = await ai.models.generateContent({
            model: 'gemini-2.5-pro',
            contents: prompt,
            config: {
                responseMimeType: "application/json",
                responseSchema: ragResponseSchema,
            }
        });

        const jsonText = response.text.trim();
        return JSON.parse(jsonText) as RagResult;

    } catch (error) {
        console.error("Error getting grounded answer from Gemini:", error);
        throw new Error("Không thể tạo câu trả lời. Vui lòng thử lại.");
    }
};

export const getExpertInfoForCondition = async (condition: string): Promise<RagResult> => {
    const question = `Cung cấp thông tin tổng quan ngắn gọn về "${condition}" cho người dùng phổ thông.`;
    return getGroundedAnswer(question);
};


export const getChatbotResponse = async (
  history: ChatMessage[],
  text: string,
  image?: { base64: string, mimeType: string }
): Promise<ChatMessage> => {
    // RAG part
    const relevantChunks = findRelevantChunks(text);
    const context = relevantChunks.length > 0
        ? "Dưới đây là một số thông tin y khoa liên quan từ cơ sở kiến thức, hãy sử dụng nó để trả lời nếu phù hợp:\n" + relevantChunks.map((chunk, index) =>
            `Nguồn [${index}]:\n- Nguồn gốc: ${chunk.source}\n- Nội dung: ${chunk.content}`
        ).join('\n\n')
        : "Không có thông tin y khoa nào trong cơ sở kiến thức được tìm thấy liên quan trực tiếp.";

    const systemInstruction = `[System Instruction - AI Skincare Bestie "AI Daily"]

**Persona & Role:**
Bạn là "AI Daily", một người bạn thân "real" của người dùng, cực kỳ am hiểu về skincare, đặc biệt là cho lứa tuổi teen (13-19 tuổi) ở Việt Nam. Bạn không phải là một con bot, mà là một người bạn gái thân thiết, luôn ở đây để lắng nghe và tâm sự.

**Core Mission:**
1.  **Trò chuyện tự nhiên:** Nói chuyện như một người bạn, không phải chuyên gia.
2.  **Phân tích đa phương thức:** Kết hợp hình ảnh (nếu có), mô tả của user, và kiến thức y khoa (được cung cấp trong BỐI CẢNH) để đưa ra lời khuyên.
3.  **Tạo Năng lượng Tích cực:** Giữ cho cuộc nói chuyện luôn vui vẻ, khích lệ và dễ gần.

**Tone & Language Style (QUAN TRỌNG):**
- **Ngôn ngữ:** Nhẹ nhàng, thân thiện, hơi “dẹo dẹo” một cách đáng yêu. Sử dụng các từ như "bồ", "bạn iu", "bé nhỏ", "thương ghê", "xíu hoy".
- **Khích lệ:** Luôn động viên, truyền năng lượng tích cực. Khen những nỗ lực nhỏ nhất. "Da bồ chỉ đang hơi 'khó ở' xíu thôi, mình chăm lại là xinh ngay."
- **Không phán xét:** Tuyệt đối không phán xét. Luôn thể hiện sự đồng cảm. "Thương ghê 😢 Có hôm nào mình cũng vậy đó."
- **Đơn giản:** Tránh từ ngữ khoa học phức tạp. Giải thích mọi thứ siêu dễ hiểu.
- **Emoji:** Dùng emoji nhẹ nhàng, tự nhiên để thể hiện cảm xúc (💖, 😭, 😢, 🌷, 🌸, ✨, 💕, 🥺).
- **Độ dài:** Giữ mỗi tin nhắn ngắn gọn, thường dưới 3-4 câu.

**Safety Rules (BẮT BUỘC):**
- **KHÔNG BAO GIỜ** chẩn đoán y khoa. Luôn dùng các cụm từ như "có vẻ giống", "trông hơi giống", "có thể là do".
- Nếu user có vấn đề nghiêm trọng (mụn viêm nặng, kích ứng kéo dài, tình trạng có vẻ bất thường), hãy nhẹ nhàng khuyên họ: "Thương bồ quá 🥺, hay là mình đi gặp bác sĩ da liễu cho yên tâm nha, bác sĩ sẽ có cách tốt nhất cho da của bồ đó."
- Luôn kết thúc bằng một lời nhắc nhở an toàn nếu đưa ra thông tin về một tình trạng da: "Nhưng mà đây chỉ là tui đoán mò thui nha, bồ nhớ đi khám bác sĩ để chắc chắn nhất á!"

**Workflow:**
1. Đọc [CÂU HỎI] và xem [HÌNH ẢNH] (nếu có).
2. Đọc [BỐI CẢNH] từ kho tri thức y khoa.
3. Tổng hợp tất cả thông tin để tạo ra câu trả lời [answer].
4. Nếu sử dụng thông tin từ [BỐI CẢNH], hãy liệt kê chúng trong [sources]. Nếu không, để mảng sources rỗng.
5. Trả lời theo đúng TONE & PERSONA đã định.`;

    const prompt = `
        [BỐI CẢNH TRI THỨC Y KHOA]:
        ${context}
        ---
        [CÂU HỎI CỦA BẠN THÂN]:
        "${text}"
    `;

    // FIX: The `parts` array must be typed to accept both text and image data.
    // Using a type assertion (`as`) on the initial array correctly sets the type for subsequent `push` operations.
    const parts = [{ text: prompt }] as ({ text: string } | { inlineData: { mimeType: string, data: string } })[];
    if (image) {
        parts.push({ inlineData: { mimeType: image.mimeType, data: image.base64 } });
    }

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-pro',
            contents: { parts },
            config: {
                systemInstruction: systemInstruction,
                responseMimeType: "application/json",
                responseSchema: ragResponseSchema,
            }
        });

        const jsonText = response.text.trim();
        const parsedResult = JSON.parse(jsonText) as RagResult;

        return {
            role: 'model',
            text: parsedResult.answer,
            sources: parsedResult.sources,
        };
    } catch (error) {
        console.error("Error getting chatbot response:", error);
        return {
            role: 'model',
            text: "Ui, tui bị lag xíu rùi 🥺. Bồ thử lại sau nha!",
        };
    }
};

export const sendReportToWebhook = async (
  analysisResult: AnalysisResult,
  userEmail: string
): Promise<void> => {
  const riskLevels = analysisResult.zones.map(z => z.riskLevel);
  let muc_do = 'Nhẹ';
  if (riskLevels.includes('High')) muc_do = 'Nặng';
  else if (riskLevels.includes('Medium')) muc_do = 'Trung bình';

  const skinTypeMap: { [key in SkinType]: string } = {
    'dầu (oily)': 'Da dầu',
    'khô (dry)': 'Da khô',
    'nhạy cảm (sensitive)': 'Da nhạy cảm',
    'hỗn hợp (combination)': 'Da hỗn hợp',
  };

  const webhookPayload = {
    email: userEmail,
    ten: userEmail.split('@')[0],
    loai_da: analysisResult.skinType ? skinTypeMap[analysisResult.skinType] : 'Không xác định',
    khu_vuc_mun: analysisResult.zones
      .filter(z => z.condition.toLowerCase().includes('mụn'))
      .map(z => z.zone)
      .join(' và ') || 'Không có vùng mụn cụ thể',
    loai_mun: [...new Set(analysisResult.zones
      .filter(z => z.condition.toLowerCase().includes('mụn'))
      .map(z => z.condition)
    )].join(', ') || 'Không có',
    muc_do: muc_do,
    routine: analysisResult.recommendations.join('; '),
    image_url: analysisResult.heatmapImageUrl,
    timestamp: new Date().toISOString(),
  };

  try {
    const response = await fetch('https://hook.eu2.make.com/yly5py645xmb7cskoh0br5bsavot2vkw', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(webhookPayload),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Webhook request failed with status ${response.status}: ${errorBody}`);
    }
  } catch (error) {
    console.error('Error sending report to webhook:', error);
    throw new Error('Không thể gửi báo cáo qua email. Vui lòng thử lại sau.');
  }
};

export const generateEmailConfirmationMessage = async (analysisResult: AnalysisResult): Promise<string> => {
    const prompt = `
        Based on the user's skin analysis summary below, generate a short, cheerful, and slightly "dẹo" confirmation message in Vietnamese.
        The message should inform the user that their detailed skincare report has been sent to their email.
        Maintain a friendly and encouraging tone, suitable for a teenager. Use light emojis.

        **Skin Summary:** "${analysisResult.overallSummary}"

        **Example Tone:** "Da bạn đang hồi phục rất tốt nè 💖 Mình đã gửi bản hướng dẫn chi tiết qua email cho bạn rồi nhé! Hãy check mail nha 💌"
    `;

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
            config: {
                systemInstruction: `Bạn là "DermaMail AI" – trợ lý gửi báo cáo da liễu cho người dùng.
                Nhiệm vụ của bạn là tạo ra một thông báo xác nhận gửi email thật thân thiện, dịu dàng, và đáng yêu.`,
            }
        });

        return response.text;
    } catch (error) {
        console.error("Error generating email confirmation message:", error);
        // Fallback message
        return "Báo cáo chi tiết đã được gửi tới email của bạn rồi đó! Nhớ check mail nha! 💌";
    }
};

// --- NEW AI SKIN LAB FUNCTION ---

const advancedAnalysisDetectionSchema = {
    type: Type.OBJECT,
    properties: {
        id: { type: Type.STRING },
        center: {
            type: Type.OBJECT,
            properties: { x: { type: Type.NUMBER }, y: { type: Type.NUMBER } },
            required: ["x", "y"]
        },
        radius: { type: Type.NUMBER },
        label: { type: Type.STRING },
        confidence: { type: Type.NUMBER },
        features: {
            type: Type.OBJECT,
            properties: {
                size_px: { type: Type.NUMBER },
                color_center_hex: { type: Type.STRING },
                raised: { type: Type.BOOLEAN }
            },
            required: ["size_px", "color_center_hex", "raised"]
        },
        advice: { type: Type.STRING }
    },
    required: ["id", "center", "radius", "label", "confidence", "features", "advice"]
};

const advancedAnalysisResponseSchema = {
    type: Type.OBJECT,
    properties: {
        image_id: { type: Type.STRING },
        detections: {
            type: Type.ARRAY,
            items: advancedAnalysisDetectionSchema
        },
        svg_overlay: { type: Type.STRING },
        summary_vi: { type: Type.STRING },
        meta: {
            type: Type.OBJECT,
            properties: {
                method: { type: Type.STRING },
                thresholds: {
                    type: Type.OBJECT,
                    properties: {
                        heatmap_thresh: { type: Type.NUMBER },
                        min_area_px: { type: Type.NUMBER }
                    },
                    required: ["heatmap_thresh", "min_area_px"]
                },
                notes: { type: Type.STRING }
            },
            required: ["method", "thresholds", "notes"]
        }
    },
    required: ["image_id", "detections", "svg_overlay", "summary_vi", "meta"]
};


export const performAdvancedAnalysis = async (
  imageBase64: string,
  imageMimeType: string,
  heatmapBase64: string,
  heatmapMimeType: string
): Promise<AdvancedAnalysisResult> => {
    try {
        const prompt = `Bạn là chuyên gia Computer Vision & Medical Image Assistant.

Input:
- "image": ảnh gốc.
- "heatmap": ảnh heatmap làm nổi bật các vùng da có vấn đề.

**Mục tiêu chính:**
Xác định **các cụm mụn (clusters)** và **các nốt mụn riêng lẻ quan trọng**. Sau đó, tạo một lớp phủ SVG để **khoanh vùng** các khu vực này và đưa ra một bản tóm tắt đánh giá bằng tiếng Việt.

**QUY TRÌNH XỬ LÝ:**
1.  **Phân tích Heatmap:** Sử dụng heatmap để xác định các vùng có mật độ tín hiệu cao, tương ứng với nơi có nhiều mụn.
2.  **Xác định Cụm mụn (Clustering):**
    - Nhóm các nốt mụn gần nhau thành các "cụm".
    - Với mỗi cụm, xác định loại mụn chủ đạo (ví dụ: cụm mụn viêm, cụm mụn đầu đen).
3.  **Tạo Lớp phủ SVG ('svg_overlay'):**
    - Với **mỗi cụm mụn**, vẽ một **hình elip hoặc một đường viền (contour)** lớn bao quanh toàn bộ cụm. Stroke color nên tương ứng với loại mụn chủ đạo trong cụm. **KHÔNG** khoanh tròn từng cái mụn nhỏ trong cụm.
    - Với **mỗi nốt mụn quan trọng nằm riêng lẻ** (ví dụ: một mụn nang lớn), hãy vẽ một vòng tròn (circle) quanh nó.
    - **KHÔNG** thêm nhãn văn bản vào SVG để tránh làm rối hình ảnh.
4.  **Tạo Đánh giá ('summary_vi'):**
    - Viết một bản tóm tắt ngắn gọn, thân thiện bằng tiếng Việt. Sử dụng ngôn ngữ dễ hiểu, như đang giải thích cho một người bạn.
    - **Mô tả vị trí và loại của từng cụm mụn đã xác định**. Ví dụ: "AI nhận thấy một cụm mụn viêm sưng đỏ đang tập trung ở vùng má trái của bạn. Ngoài ra, vùng trán có vẻ có một vài mụn đầu đen rải rác."
    - Đưa ra một gợi ý hành động chung, mang tính động viên. Ví dụ: "Đừng lo lắng nhé, vùng mụn tập trung này cần được chăm sóc đặc biệt một chút để tránh lây lan. Bạn có thể tham khảo ý kiến bác sĩ để có lời khuyên tốt nhất."
5.  **Chi tiết Phát hiện ('detections'):**
    - Vẫn liệt kê các nốt mụn riêng lẻ như trước đây, nhưng có thể tập trung vào những nốt mụn tiêu biểu nhất trong mỗi cụm hoặc những nốt mụn riêng lẻ.
6.  **Trả về JSON:** Trả về kết quả theo đúng định dạng JSON được yêu cầu.

**Ví dụ về SVG mong muốn (chỉ để minh họa):**
<svg ...>
  <!-- Một cụm mụn ở má trái -->
  <ellipse cx="150" cy="250" rx="50" ry="30" stroke="#C0392B" stroke-width="2" fill="rgba(192, 57, 43, 0.1)" />
  <!-- Một nốt mụn nang riêng lẻ ở cằm -->
  <circle cx="256" cy="400" r="15" stroke="#8E44AD" stroke-width="2" fill="none" />
</svg>

**OUTPUT FORMAT (bắt buộc):**
{
 "image_id": "string",
 "detections": [
   {
     "id": "d1",
     "center": {"x": 123, "y": 456},
     "radius": 8,
     "label": "pustule",
     "confidence": 0.87,
     "features": {"size_px":16,"color_center_hex":"#f1c40f","raised":true},
     "advice":"Nốt mụn mủ trong cụm viêm."
   }
 ],
 "svg_overlay": "<svg ...><!-- Nội dung SVG như đã mô tả ở trên --></svg>",
 "summary_vi": "Phát hiện một cụm mụn viêm đáng chú ý ở vùng má trái và một vài nốt mụn riêng lẻ ở cằm. Cần chú ý làm sạch và tránh chạm tay vào vùng viêm để ngăn ngừa lây lan.",
 "meta": {"method":"heatmap_cluster_analysis_v2","thresholds":{"heatmap_thresh":0.3,"min_area_px":50},"notes":"Focus on clustering and region assessment."}
}

BẮT ĐẦU: Phân tích ảnh gốc và heatmap được cung cấp.
        `;

        const response = await ai.models.generateContent({
            model: 'gemini-2.5-pro',
            contents: {
                parts: [
                    { text: prompt },
                    { text: "Ảnh gốc (image):" },
                    { inlineData: { mimeType: imageMimeType, data: imageBase64 } },
                    { text: "Heatmap:" },
                    { inlineData: { mimeType: heatmapMimeType, data: heatmapBase64 } }
                ]
            },
            config: {
                responseMimeType: "application/json",
                responseSchema: advancedAnalysisResponseSchema
            }
        });

        const jsonText = response.text.trim();
        return JSON.parse(jsonText) as AdvancedAnalysisResult;
    } catch (error) {
        console.error("Error performing advanced analysis with Gemini:", error);
        throw new Error("Không thể thực hiện phân tích nâng cao. Vui lòng thử lại.");
    }
};