import React, { useRef, useState } from 'react';
import { ImagePlus, Trash2, UploadCloud } from 'lucide-react';

interface ImageUploaderProps {
  images: string[];
  onChange: (images: string[]) => void;
  onFilesChange?: (files: File[]) => void;
  maxImages?: number;
  label?: string;
}

const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

export const ImageUploader: React.FC<ImageUploaderProps> = ({
  images,
  onChange,
  onFilesChange,
  maxImages = 5,
  label = 'Upload Evidence Images',
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList) return;
    setError(null);

    const remaining = maxImages - images.length;
    if (remaining <= 0) {
      setError(`Maximum of ${maxImages} images reached.`);
      return;
    }

    const files = Array.from(fileList).slice(0, remaining);
    const validFiles = files.filter((f) => {
      if (!f.type.startsWith('image/')) {
        setError('Only PNG, JPG, WEBP, or SVG image files are supported.');
        return false;
      }
      if (f.size > MAX_IMAGE_BYTES) {
        setError('Each image must be under 6 MB.');
        return false;
      }
      return true;
    });

    if (validFiles.length === 0) return;

    if (onFilesChange) {
      const nextFiles = [...selectedFiles, ...validFiles].slice(0, maxImages);
      setSelectedFiles(nextFiles);
      onFilesChange(nextFiles);
    }

    try {
      const dataUrls = await Promise.all(validFiles.map(readFileAsDataUrl));
      onChange([...images, ...dataUrls].slice(0, maxImages));
    } catch {
      setError('Could not read one or more selected image files.');
    } finally {
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <label className="text-xs font-medium uppercase tracking-wider text-slate-300">
          {label}
        </label>
        <span className="text-[11px] font-mono text-slate-400">
          {images.length}/{maxImages} uploaded
        </span>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          void handleFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
        }}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition ${
          dragActive
            ? 'border-cyan-400 bg-cyan-500/10'
            : 'border-slate-700/80 bg-slate-900/50 hover:border-cyan-400/50 hover:bg-slate-900/80'
        }`}
      >
        <UploadCloud className="h-8 w-8 text-cyan-400 mb-2" />
        <p className="text-sm font-medium text-slate-200">
          Drop multiple photos here or click to browse
        </p>
        <p className="mt-1 text-xs text-slate-400">
          PNG, JPG, WEBP up to 6MB each • Multi-angle shots improve visual AI matching
        </p>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => void handleFiles(e.target.files)}
        />
      </div>

      {error && <p className="text-xs text-rose-400">{error}</p>}

      {images.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          {images.map((src, idx) => (
            <div
              key={`${src.slice(0, 24)}-${idx}`}
              className="group relative h-24 overflow-hidden rounded-xl border border-slate-700/80 bg-slate-950"
            >
              <img
                src={src}
                alt={`Upload preview ${idx + 1}`}
                loading="lazy"
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(images.filter((_, i) => i !== idx));
                  if (onFilesChange) {
                    const nextFiles = selectedFiles.filter((_, i) => i !== idx);
                    setSelectedFiles(nextFiles);
                    onFilesChange(nextFiles);
                  }
                }}
                aria-label="Remove image"
                className="absolute top-1.5 right-1.5 rounded-lg bg-slate-950/80 p-1.5 text-rose-300 opacity-0 group-hover:opacity-100 hover:bg-rose-600 hover:text-white transition"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              <span className="absolute bottom-1 left-1.5 rounded bg-slate-950/80 px-1.5 py-0.5 text-[10px] font-mono text-slate-300">
                IMG-{idx + 1}
              </span>
            </div>
          ))}
          {images.length < maxImages && (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex h-24 flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-900/40 text-xs text-slate-400 hover:border-cyan-400/50 hover:text-cyan-300 transition"
            >
              <ImagePlus className="h-5 w-5 mb-1" />
              Add more
            </button>
          )}
        </div>
      )}
    </div>
  );
};
