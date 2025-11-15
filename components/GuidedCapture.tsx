import React, { useState, useEffect, useRef, useCallback } from 'react';
import LoadingSpinner from './LoadingSpinner';
import type { CapturedFrame } from '../types';

/*
  KẾ HOẠCH TRIỂN KHAI VÀ HƯỚNG DẪN KIỂM THỬ

  1. Kế hoạch triển khai:
     - Component này (`GuidedCaptureView`) được thiết kế để thay thế giao diện chụp ảnh tĩnh.
     - Nó sử dụng `getUserMedia` để truy cập camera của người dùng.
     - Một vòng lặp xử lý (`requestAnimationFrame`) được sử dụng để phân tích luồng video trực tiếp, thay vì quay video rồi xử lý sau, để tiết kiệm tài nguyên và tăng hiệu suất.
     - Vòng lặp này thực hiện việc lấy mẫu khung hình (khoảng 8 FPS), vẽ lên một canvas ẩn để phân tích.
     - Logic CV (phát hiện khuôn mặt, ước tính tư thế, kiểm tra chất lượng) được MÔ PHỎNG để trình diễn luồng hoạt động. Các hàm mô phỏng có chú thích rõ ràng (`// --- SIMULATION ---`).
     - Giao diện người dùng cung cấp phản hồi trực tiếp để hướng dẫn người dùng di chuyển đầu đến các tư thế mục tiêu.
     - Khi một khung hình cho một tư thế mục tiêu đạt tất cả các bài kiểm tra chất lượng (mô phỏng), nó sẽ được lưu lại.
     - Quá trình kết thúc khi tất cả các tư thế cần thiết đã được chụp hoặc sau một khoảng thời gian chờ (timeout).
     - Component trả về một mảng các khung hình đã chụp qua callback `onComplete`.

  2. Hướng dẫn kiểm thử:
     - Tải ứng dụng và điều hướng đến tab "DermaScan AI".
     - Nhấp vào "Phân tích mới", sau đó chọn "Chụp ảnh 3D".
     - Cấp quyền truy cập camera khi được hỏi.
     - Giao diện chụp ảnh có hướng dẫn sẽ xuất hiện. Đưa khuôn mặt của bạn vào trong hình elip.
     - Làm theo các hướng dẫn trên màn hình: "Nhìn thẳng", "Nghiêng sang trái", v.v.
     - Khi bạn giữ đúng tư thế (mô phỏng), một dấu tick sẽ xuất hiện và hướng dẫn sẽ chuyển sang tư thế tiếp theo.
     - Sau khi hoàn thành tất cả các tư thế, component sẽ tự động đóng và trả về ảnh chụp chính diện để bạn tiếp tục phân tích.

  3. Vị trí tích hợp ML Inference:
     - Trong hàm `processFrame`, có một chú thích `// TODO: Tích hợp MediaPipe Face Mesh tại đây`. Đây là nơi bạn sẽ gọi mô hình ML để lấy các điểm mốc (landmarks) trên khuôn mặt từ `canvasContext`.
     - Các hàm `estimateHeadPose`, `checkBlur`, và `getFaceBoundingBox` là các hàm mô phỏng. Dữ liệu landmarks thực tế sẽ được đưa vào các hàm này để tính toán tư thế, độ mờ và vị trí khuôn mặt thực tế.
*/


// --- CÁC HẰNG SỐ CẤU HÌNH ---
const CAPTURE_DURATION_MS = 15000; // Thời gian tối đa cho việc chụp (15 giây)
const FRAME_SAMPLE_INTERVAL_MS = 125; // Khoảng thời gian lấy mẫu khung hình (1000ms / 8fps = 125ms)

// Ngưỡng kiểm tra chất lượng
const QUALITY_THRESHOLDS = {
  exposure: { min: 40, max: 220 },
  faceCoverage: { min: 0.30, max: 0.55 },
  blur: 100, // Ngưỡng phương sai của bộ lọc Laplacian
  poseMatch: 10, // Sai số độ cho phép (yaw, pitch)
};

// Các tư thế mục tiêu cần chụp
const TARGET_POSES = [
  { name: 'frontal', yaw: 0, pitch: 0, instruction: 'Giữ yên và nhìn thẳng vào camera' },
  { name: 'left30', yaw: -30, pitch: 0, instruction: 'Từ từ xoay mặt sang trái' },
  { name: 'right30', yaw: 30, pitch: 0, instruction: 'Bây giờ, từ từ xoay mặt sang phải' },
];

// --- CÁC KIỂU DỮ LIỆU ---
interface Pose { yaw: number; pitch: number; }
interface QualityScores { exposure: number; faceCoverage: number; blur: number; }

interface GuidedCaptureViewProps {
  onComplete: (frames: CapturedFrame[]) => void;
  onCancel: () => void;
}

// --- CÁC HÀM MÔ PHỎNG LOGIC CV ---

const estimateHeadPose = (): Pose => {
  // --- SIMULATION ---
  const noise = () => (Math.random() - 0.5) * 45;
  return { yaw: noise(), pitch: noise() };
};

const getFaceBoundingBox = (videoElement: HTMLVideoElement) => {
  // --- SIMULATION ---
  const { videoWidth, videoHeight } = videoElement;
  const boxHeight = videoHeight * (QUALITY_THRESHOLDS.faceCoverage.min + Math.random() * 0.1);
  return {
    x: (videoWidth - boxHeight) / 2,
    y: (videoHeight - boxHeight) / 2,
    width: boxHeight,
    height: boxHeight,
  };
};

const checkExposure = (ctx: CanvasRenderingContext2D, width: number, height: number): number => {
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    sum += 0.299 * r + 0.587 * g + 0.114 * b;
  }
  return sum / (width * height);
};

const checkBlur = (): number => {
  // --- SIMULATION ---
  return QUALITY_THRESHOLDS.blur + Math.random() * 50;
};


// --- COMPONENT CHÍNH ---
const GuidedCaptureView: React.FC<GuidedCaptureViewProps> = ({ onComplete, onCancel }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [feedback, setFeedback] = useState('Đang khởi tạo camera...');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(3);
  const [currentTargetIndex, setCurrentTargetIndex] = useState(0);
  const [capturedPoses, setCapturedPoses] = useState<Set<string>>(new Set());

  const processingLoopRef = useRef<number>();
  const lastSampleTimeRef = useRef(0);
  const captureStartTimeRef = useRef(0);
  const capturedFramesRef = useRef<CapturedFrame[]>([]);

  const finishCapture = useCallback(() => {
    if (processingLoopRef.current) {
      cancelAnimationFrame(processingLoopRef.current);
    }
    if (videoRef.current?.srcObject) {
      (videoRef.current.srcObject as MediaStream).getTracks().forEach(track => track.stop());
    }
    if (capturedFramesRef.current.length > 0) {
      onComplete(capturedFramesRef.current);
    } else {
      onCancel();
    }
  }, [onComplete, onCancel]);

  const processFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) {
      processingLoopRef.current = requestAnimationFrame(processFrame);
      return;
    }

    const now = performance.now();
    
    if (now - captureStartTimeRef.current > CAPTURE_DURATION_MS) {
        setFeedback('Đã hết thời gian. Đang hoàn tất...');
        finishCapture();
        return;
    }

    if (now - lastSampleTimeRef.current < FRAME_SAMPLE_INTERVAL_MS) {
      processingLoopRef.current = requestAnimationFrame(processFrame);
      return;
    }
    lastSampleTimeRef.current = now;

    const { videoWidth, videoHeight } = video;
    canvas.width = videoWidth;
    canvas.height = videoHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    ctx.translate(videoWidth, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, videoWidth, videoHeight);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    const targetPose = TARGET_POSES[currentTargetIndex];
    const pose = estimateHeadPose();
    const faceBox = getFaceBoundingBox(video);

    const exposure = checkExposure(ctx, videoWidth, videoHeight);
    const blur = checkBlur();
    const faceCoverage = faceBox.height / videoHeight;

    const isExposureOk = exposure >= QUALITY_THRESHOLDS.exposure.min && exposure <= QUALITY_THRESHOLDS.exposure.max;
    const isFaceCoverageOk = faceCoverage >= QUALITY_THRESHOLDS.faceCoverage.min && faceCoverage <= QUALITY_THRESHOLDS.faceCoverage.max;
    const isBlurOk = blur >= QUALITY_THRESHOLDS.blur;
    const isPoseMatch = Math.abs(pose.yaw - targetPose.yaw) <= QUALITY_THRESHOLDS.poseMatch && Math.abs(pose.pitch - targetPose.pitch) <= QUALITY_THRESHOLDS.poseMatch;
    
    let feedbackMsg = targetPose.instruction;
    if (!isExposureOk) feedbackMsg = 'Vui lòng điều chỉnh ánh sáng';
    else if (!isFaceCoverageOk) feedbackMsg = 'Vui lòng di chuyển lại gần hoặc ra xa hơn';
    
    setFeedback(feedbackMsg);

    if (isExposureOk && isFaceCoverageOk && isBlurOk && isPoseMatch) {
      const dataUrl = canvas.toDataURL('image/jpeg');
      capturedFramesRef.current.push({ poseName: targetPose.name, dataUrl });
      setCapturedPoses(prev => new Set(prev).add(targetPose.name));

      if (currentTargetIndex < TARGET_POSES.length - 1) {
        setCurrentTargetIndex(idx => idx + 1);
      } else {
        setFeedback('Hoàn tất! Cảm ơn bạn.');
        finishCapture();
        return;
      }
    }

    processingLoopRef.current = requestAnimationFrame(processFrame);
  }, [currentTargetIndex, finishCapture]);

  useEffect(() => {
    let stream: MediaStream | undefined;
    const setupCamera = async () => {
      try {
        const mediaStream = await navigator.mediaDevices.getUserMedia({ video: { width: 480, height: 480, facingMode: 'user' } });
        stream = mediaStream;
        const video = videoRef.current;
        if (video) {
          video.onloadedmetadata = async () => {
            try {
              await video.play();
              setIsLoading(false);
            } catch (playError) {
              console.error("Lỗi khi phát video từ camera:", playError);
              setError("Không thể phát video từ camera.");
              setIsLoading(false);
            }
          };
          video.srcObject = stream;
        } else {
            setError("Lỗi giao diện: Không thể tìm thấy thành phần video.");
            setIsLoading(false);
        }
      } catch (err) {
        console.error("Lỗi cài đặt camera:", err);
        setError('Không thể truy cập camera. Vui lòng cấp quyền và thử lại.');
        setIsLoading(false);
      }
    };
    setupCamera();

    return () => {
      if (processingLoopRef.current) {
        cancelAnimationFrame(processingLoopRef.current);
      }
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (!isLoading && !error && countdown > 0) {
      setFeedback(`Bắt đầu sau ${countdown}...`);
      const timer = setTimeout(() => setCountdown(c => c - 1), 1000);
      return () => clearTimeout(timer);
    }
    if (countdown === 0) {
      captureStartTimeRef.current = performance.now();
      lastSampleTimeRef.current = performance.now();
      processingLoopRef.current = requestAnimationFrame(processFrame);
    }
  }, [isLoading, error, countdown, processFrame]);

  if (isLoading) return <div className="absolute inset-0 bg-gray-900 flex items-center justify-center z-20"><LoadingSpinner message="Đang khởi tạo camera..." /></div>;
  if (error) {
    return (
      <div className="absolute inset-0 bg-gray-900 flex flex-col items-center justify-center z-20 p-4">
        <p className="text-red-400 bg-red-900/50 p-3 rounded-lg">{error}</p>
        <button onClick={onCancel} className="mt-4 px-4 py-2 bg-gray-700 text-white font-semibold rounded-lg">Quay lại</button>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 w-full h-full flex flex-col items-center justify-center p-4 bg-gray-900 text-white animate-fade-in z-20">
        <div className="relative w-full max-w-sm aspect-square">
            <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover rounded-full transform -scale-x-100"></video>
            <canvas ref={canvasRef} className="hidden"></canvas>
            <div className="absolute inset-0 border-[10px] border-white/20 rounded-full pointer-events-none"></div>
            <div className={`absolute inset-0 border-[10px] border-brand-cyan-400 rounded-full transition-opacity duration-500 pointer-events-none ${countdown > 0 ? 'opacity-0' : 'opacity-100'}`}></div>
        </div>
        <p className="mt-6 text-xl font-bold text-center h-14">{feedback}</p>
        <div className="flex space-x-4 mt-4">
            {TARGET_POSES.map(pose => (
                <div key={pose.name} className={`w-4 h-4 rounded-full transition-all duration-300 ${capturedPoses.has(pose.name) ? 'bg-green-400' : 'bg-gray-600'}`}></div>
            ))}
        </div>
        <button onClick={onCancel} className="mt-8 text-sm bg-white/10 px-4 py-2 rounded-lg hover:bg-white/20">Hủy</button>
    </div>
  );
};

export default GuidedCaptureView;
