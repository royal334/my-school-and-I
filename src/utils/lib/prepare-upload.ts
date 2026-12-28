'use client';

import imageCompression from 'browser-image-compression';
import {
  MAX_FILE_SIZE,
  MAX_FILE_SIZE_MB,
  MAX_PDF_SOURCE_BYTES,
  MAX_VIDEO_DURATION_SECONDS,
  MAX_VIDEO_UPLOAD_BYTES,
  MAX_VIDEO_UPLOAD_MB,
  PDF_COMPRESS_THRESHOLD_BYTES,
} from '@/utils/constants/constants';

/** Reject source images larger than this before attempting compression. */
export const MAX_IMAGE_SOURCE_BYTES = 50 * 1024 * 1024;

export {
  MAX_FILE_SIZE,
  MAX_FILE_SIZE_MB,
  MAX_PDF_SOURCE_BYTES,
  MAX_VIDEO_DURATION_SECONDS,
  MAX_VIDEO_UPLOAD_BYTES,
  MAX_VIDEO_UPLOAD_MB,
  PDF_COMPRESS_THRESHOLD_BYTES,
};

export const ALLOWED_VIDEO_MIME_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
] as const;

export type ImageCompressionPreset = 'avatar' | 'photo' | 'document';

const IMAGE_PRESETS: Record<
  ImageCompressionPreset,
  { maxSizeMB: number; maxWidthOrHeight: number }
> = {
  avatar: { maxSizeMB: 0.5, maxWidthOrHeight: 1024 },
  photo: { maxSizeMB: 1.5, maxWidthOrHeight: 1920 },
  document: { maxSizeMB: 1, maxWidthOrHeight: 2048 },
};

export class UploadPreparationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UploadPreparationError';
  }
}

function extensionForMime(mime: string, fallbackName: string): string {
  const fromName = fallbackName.split('.').pop()?.toLowerCase();
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/gif') return 'gif';
  if (mime === 'application/pdf') return 'pdf';
  if (mime === 'video/mp4') return 'mp4';
  if (mime === 'video/webm') return 'webm';
  if (mime === 'video/quicktime') return 'mov';
  return fromName || 'bin';
}

function renameFile(file: Blob, originalName: string, mimeType: string): File {
  const base = originalName.replace(/\.[^.]+$/, '') || 'upload';
  const ext = extensionForMime(mimeType, originalName);
  return new File([file], `${base}.${ext}`, {
    type: mimeType,
    lastModified: Date.now(),
  });
}

/**
 * Compress an image in the browser before upload.
 * Returns the original file when compression does not shrink it.
 */
export async function compressImage(
  file: File,
  preset: ImageCompressionPreset = 'photo',
): Promise<File> {
  if (!file.type.startsWith('image/')) {
    throw new UploadPreparationError('Expected an image file.');
  }
  if (file.size <= 0) {
    throw new UploadPreparationError('The selected image is empty.');
  }
  if (file.size > MAX_IMAGE_SOURCE_BYTES) {
    throw new UploadPreparationError(
      'Image must be smaller than 50MB before upload.',
    );
  }

  // Skip work for already-small images (e.g. tiny logos).
  const { maxSizeMB, maxWidthOrHeight } = IMAGE_PRESETS[preset];
  if (file.size <= maxSizeMB * 1024 * 1024 * 0.9) {
    return file;
  }

  try {
    const compressed = await imageCompression(file, {
      maxSizeMB,
      maxWidthOrHeight,
      useWebWorker: true,
      initialQuality: 0.8,
    });

    const mimeType = compressed.type || file.type;
    const next =
      compressed instanceof File
        ? compressed
        : renameFile(compressed, file.name, mimeType);

    // Prefer the smaller of original vs compressed.
    return next.size < file.size ? next : file;
  } catch {
    throw new UploadPreparationError(
      'Could not compress this image. Try a different file.',
    );
  }
}

function readVideoDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    const objectUrl = URL.createObjectURL(file);

    const cleanup = () => {
      URL.revokeObjectURL(objectUrl);
      video.removeAttribute('src');
      video.load();
    };

    video.onloadedmetadata = () => {
      const duration = video.duration;
      cleanup();
      if (!Number.isFinite(duration) || duration <= 0) {
        reject(new UploadPreparationError('Could not read video duration.'));
        return;
      }
      resolve(duration);
    };

    video.onerror = () => {
      cleanup();
      reject(new UploadPreparationError('Could not read this video file.'));
    };

    video.src = objectUrl;
  });
}

/**
 * Validate video size and duration. Does not re-encode.
 */
export async function validateVideo(file: File): Promise<File> {
  const mimeOk =
    ALLOWED_VIDEO_MIME_TYPES.includes(
      file.type as (typeof ALLOWED_VIDEO_MIME_TYPES)[number],
    ) || file.type.startsWith('video/');

  if (!mimeOk) {
    throw new UploadPreparationError(
      'Videos must be MP4, WebM, or QuickTime (MOV).',
    );
  }
  if (file.size <= 0) {
    throw new UploadPreparationError('The selected video is empty.');
  }
  if (file.size > MAX_VIDEO_UPLOAD_BYTES) {
    throw new UploadPreparationError(
      `Video must be ${MAX_VIDEO_UPLOAD_MB}MB or smaller. Trim or compress it on your phone first.`,
    );
  }

  const duration = await readVideoDuration(file);
  if (duration > MAX_VIDEO_DURATION_SECONDS) {
    const minutes = Math.round(MAX_VIDEO_DURATION_SECONDS / 60);
    throw new UploadPreparationError(
      `Video must be ${minutes} minutes or shorter (yours is ~${Math.ceil(duration / 60)} min).`,
    );
  }

  return file;
}

/**
 * Compress PDFs above 10MB via the server-side `compress-pdf` (Ghostscript) endpoint.
 * Returns the original file when it is already under the threshold or when compression does not shrink it.
 */
export async function compressPdf(
  file: File,
  maxBytes: number = MAX_FILE_SIZE,
): Promise<File> {
  if (file.size <= PDF_COMPRESS_THRESHOLD_BYTES) {
    return file;
  }
  if (file.size > MAX_PDF_SOURCE_BYTES) {
    throw new UploadPreparationError(
      `PDF must be ${MAX_PDF_SOURCE_BYTES / (1024 * 1024)}MB or smaller before compression.`,
    );
  }

  try {
    const response = await fetch('/api/compress-pdf', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/pdf',
        'X-Target-Size': String(Math.min(maxBytes, MAX_FILE_SIZE)),
      },
      body: file,
    });

    if (!response.ok) {
      let message = 'Could not compress this PDF. Please try again.';
      try {
        const data = (await response.json()) as { error?: string };
        if (data.error) message = data.error;
      } catch {
        // Keep the default error message when the response is not JSON.
      }
      throw new UploadPreparationError(message);
    }

    const blob = await response.blob();
    const compressed = new File([blob], file.name, {
      type: 'application/pdf',
      lastModified: Date.now(),
    });

    return compressed.size < file.size ? compressed : file;
  } catch (error) {
    if (error instanceof UploadPreparationError) throw error;
    throw new UploadPreparationError(
      'Could not compress this PDF. Please try again.',
    );
  }
}

/**
 * Auto-compress PDFs above 10MB, then enforce the final size limit (50MB by default).
 */
export async function validatePdf(
  file: File,
  maxBytes: number = MAX_FILE_SIZE,
): Promise<File> {
  if (file.type !== 'application/pdf') {
    throw new UploadPreparationError('Only PDF files are allowed.');
  }
  if (file.size <= 0) {
    throw new UploadPreparationError('The selected PDF is empty.');
  }

  const prepared = await compressPdf(file, maxBytes);
  if (prepared.size > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    throw new UploadPreparationError(
      `PDF must not exceed ${maxMb || MAX_FILE_SIZE_MB}MB${prepared !== file ? ' even after compression' : ''}.`,
    );
  }
  return prepared;
}

export type PrepareUploadOptions = {
  imagePreset?: ImageCompressionPreset;
  /** Override PDF max size (e.g. agent ID docs use 5MB). */
  maxPdfBytes?: number;
};

/**
 * Prepare a single file for upload: compress images, limit-check videos/PDFs.
 */
export async function prepareUploadFile(
  file: File,
  options: PrepareUploadOptions = {},
): Promise<File> {
  if (file.type.startsWith('image/')) {
    return compressImage(file, options.imagePreset ?? 'photo');
  }
  if (file.type.startsWith('video/')) {
    return validateVideo(file);
  }
  if (file.type === 'application/pdf') {
    return await validatePdf(file, options.maxPdfBytes);
  }
  throw new UploadPreparationError(
    'Unsupported file type. Use an image, PDF, or video.',
  );
}

/**
 * Prepare many files. Failed items are collected as errors; successful ones returned.
 */
export async function prepareUploadFiles(
  files: File[],
  options: PrepareUploadOptions = {},
): Promise<{ prepared: File[]; errors: string[] }> {
  const prepared: File[] = [];
  const errors: string[] = [];

  for (const file of files) {
    try {
      prepared.push(await prepareUploadFile(file, options));
    } catch (error) {
      const message =
        error instanceof UploadPreparationError
          ? error.message
          : `Could not prepare ${file.name}.`;
      errors.push(`${file.name}: ${message}`);
    }
  }

  return { prepared, errors };
}

export function videoLimitHint(): string {
  return `MP4/MOV · max ${MAX_VIDEO_UPLOAD_MB}MB · up to ${Math.round(MAX_VIDEO_DURATION_SECONDS / 60)} min`;
}
