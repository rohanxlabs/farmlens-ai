import { useState, useRef, DragEvent, useEffect } from 'react';

interface UploadCardProps {
  onAnalyze: (file: File) => void;
}

export default function UploadCard({ onAnalyze }: UploadCardProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Revoke blob URL when it changes or component unmounts to prevent memory leaks
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const handleFileSelect = (file: File) => {
    if (!file.type.startsWith('image/')) return;
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleDragOver = (e: DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFileSelect(file);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFileSelect(file);
  };

  const handleReset = () => {
    setSelectedFile(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="w-full bg-paper-card border border-line rounded-2xl p-5">
      {!previewUrl ? (
        <label
          htmlFor="file-input"
          aria-label="Upload crop photo — drag and drop or click to browse"
          className={`
            flex flex-col items-center justify-center border-2 border-dashed rounded-xl
            p-10 text-center cursor-pointer transition-colors
            ${isDragging
              ? 'border-moss bg-moss-soft'
              : 'border-line bg-paper hover:border-moss hover:bg-moss-soft/30'}
          `}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <div className="text-4xl mb-3" aria-hidden="true">📸</div>
          <p className="font-sans font-semibold text-sm text-ink mb-1">
            Drop your crop photo here
          </p>
          <p className="font-sans text-xs text-ink-soft mb-4">
            or click to browse from your device
          </p>
          <span
            className="inline-block font-sans text-xs font-medium px-4 py-2 rounded-xl bg-moss-soft text-moss-deep border border-line"
            aria-hidden="true"
          >
            Choose file
          </span>
          <input
            ref={fileInputRef}
            id="file-input"
            type="file"
            accept="image/*"
            onChange={handleInputChange}
            className="hidden"
            aria-label="Select crop image file"
          />
        </label>
      ) : (
        <div>
          <div className="relative rounded-xl overflow-hidden mb-4 border border-line">
            <img
              src={previewUrl}
              alt="Crop preview"
              className="w-full h-56 object-cover"
            />
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => selectedFile && onAnalyze(selectedFile)}
              className="flex-1 bg-moss text-paper-card font-sans font-semibold text-sm py-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-deep"
              aria-label="Analyze crop for diseases"
            >
              🔬 Analyze Crop
            </button>
            <button
              onClick={handleReset}
              className="font-sans text-sm font-medium px-5 py-3 rounded-xl border border-line text-ink-soft bg-paper hover:bg-paper-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
              aria-label="Remove selected image and reset"
            >
              Reset
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
