import { IncomingForm, File as FormidableFile, Fields, Files } from 'formidable';
import { NextRequest } from 'next/server';
import path from 'path';
import fs from 'fs/promises';
import sharp from 'sharp';
import crypto from 'crypto';

// File size limits from specification
export const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB per file
export const MAX_TOTAL_SIZE = 50 * 1024 * 1024; // 50MB per ticket
export const MAX_FILES_PER_UPLOAD = 5; // 5 files per upload

// Supported file types
export const ALLOWED_MIME_TYPES = [
  // Images
  'image/jpeg',
  'image/jpg', 
  'image/png',
  'image/gif',
  'image/webp',
  // Documents
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/csv',
  // Archives
  'application/zip',
  'application/x-zip-compressed',
  'application/gzip',
  'application/x-tar'
];

// File extensions mapping
export const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'text/plain': '.txt',
  'text/csv': '.csv',
  'application/zip': '.zip',
  'application/x-zip-compressed': '.zip',
  'application/gzip': '.gz',
  'application/x-tar': '.tar'
};

export interface UploadedFile {
  filename: string;
  originalName: string;
  mimeType: string;
  size: number;
  path: string;
}

export interface UploadResult {
  success: boolean;
  files?: UploadedFile[];
  error?: string;
  details?: string;
}

// Create uploads directory structure
export async function ensureUploadDirectories(ticketId: string): Promise<string> {
  const uploadDir = path.join(process.cwd(), 'uploads');
  const ticketDir = path.join(uploadDir, 'tickets', ticketId);
  const thumbnailDir = path.join(ticketDir, 'thumbnails');
  
  await fs.mkdir(uploadDir, { recursive: true });
  await fs.mkdir(ticketDir, { recursive: true });
  await fs.mkdir(thumbnailDir, { recursive: true });
  
  return ticketDir;
}

// Generate secure filename
export function generateSecureFilename(originalName: string, mimeType: string): string {
  const hash = crypto.randomBytes(16).toString('hex');
  const ext = MIME_TO_EXT[mimeType] || path.extname(originalName) || '';
  const timestamp = Date.now();
  
  return `${timestamp}-${hash}${ext}`;
}

// Validate file type and size
export function validateFile(file: FormidableFile): { valid: boolean; error?: string } {
  // Check file size
  if (file.size > MAX_FILE_SIZE) {
    return {
      valid: false,
      error: `File ${file.originalFilename} exceeds maximum size of ${MAX_FILE_SIZE / (1024 * 1024)}MB`
    };
  }

  // Check MIME type
  if (!file.mimetype || !ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    return {
      valid: false,
      error: `File ${file.originalFilename} has unsupported type: ${file.mimetype}`
    };
  }

  return { valid: true };
}

// Check if file type is image
export function isImageFile(mimeType: string): boolean {
  return mimeType.startsWith('image/');
}

// Generate thumbnail for images
export async function generateThumbnail(
  filePath: string,
  thumbnailPath: string,
  maxWidth: number = 200,
  maxHeight: number = 200
): Promise<void> {
  try {
    await sharp(filePath)
      .resize(maxWidth, maxHeight, {
        fit: 'inside',
        withoutEnlargement: true
      })
      .jpeg({ quality: 80 })
      .toFile(thumbnailPath);
  } catch (error) {
    console.error('Error generating thumbnail:', error);
    throw new Error('Failed to generate thumbnail');
  }
}

// Parse multipart form data
export async function parseMultipartForm(request: NextRequest): Promise<{
  fields: Fields;
  files: Files;
}> {
  return new Promise((resolve, reject) => {
    const form = new IncomingForm({
      maxFileSize: MAX_FILE_SIZE,
      maxTotalFileSize: MAX_TOTAL_SIZE,
      maxFiles: MAX_FILES_PER_UPLOAD,
      allowEmptyFiles: false,
      keepExtensions: true,
    });

    // Convert NextRequest to Node.js IncomingMessage format
    const req = request as unknown as Parameters<typeof form.parse>[0];
    
    form.parse(req, (err, fields, files) => {
      if (err) {
        reject(err);
      } else {
        resolve({ fields, files });
      }
    });
  });
}

// Process and store uploaded files
export async function processUploadedFiles(
  files: Files,
  ticketId: string
): Promise<UploadResult> {
  try {
    const uploadDir = await ensureUploadDirectories(ticketId);
    const processedFiles: UploadedFile[] = [];
    
    // Convert files object to array
    const fileArray = Object.values(files).flat().filter((f): f is FormidableFile => f !== undefined);
    
    if (fileArray.length === 0) {
      return {
        success: false,
        error: 'No files to upload'
      };
    }

    if (fileArray.length > MAX_FILES_PER_UPLOAD) {
      return {
        success: false,
        error: `Too many files. Maximum ${MAX_FILES_PER_UPLOAD} files allowed per upload`
      };
    }

    // Calculate total size
    const totalSize = fileArray.reduce((sum, file) => sum + file.size, 0);
    if (totalSize > MAX_TOTAL_SIZE) {
      return {
        success: false,
        error: `Total file size exceeds limit of ${MAX_TOTAL_SIZE / (1024 * 1024)}MB`
      };
    }

    // Process each file
    for (const file of fileArray) {
      // Validate file
      const validation = validateFile(file);
      if (!validation.valid) {
        return {
          success: false,
          error: validation.error
        };
      }

      // Generate secure filename
      const secureFilename = generateSecureFilename(
        file.originalFilename || 'unnamed',
        file.mimetype || 'application/octet-stream'
      );
      
      const finalPath = path.join(uploadDir, secureFilename);
      
      // Move file from temp location
      await fs.rename(file.filepath, finalPath);
      
      // Generate thumbnail for images
      if (isImageFile(file.mimetype || '')) {
        const thumbnailPath = path.join(uploadDir, 'thumbnails', secureFilename);
        try {
          await generateThumbnail(finalPath, thumbnailPath);
        } catch (error) {
          console.warn('Failed to generate thumbnail for', file.originalFilename, error);
          // Continue processing even if thumbnail generation fails
        }
      }

      processedFiles.push({
        filename: secureFilename,
        originalName: file.originalFilename || 'unnamed',
        mimeType: file.mimetype || 'application/octet-stream',
        size: file.size,
        path: path.relative(process.cwd(), finalPath)
      });
    }

    return {
      success: true,
      files: processedFiles
    };
    
  } catch (error) {
    console.error('Error processing uploaded files:', error);
    return {
      success: false,
      error: 'Failed to process uploaded files',
      details: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

// Virus scanning stub interface
export interface VirusScanResult {
  clean: boolean;
  threats?: string[];
  error?: string;
}

// Virus scanning stub (for future integration)
export async function scanFileForViruses(filePath: string): Promise<VirusScanResult> {
  // TODO: Integrate with actual virus scanning service (ClamAV, VirusTotal, etc.)
  // For now, return clean result
  console.log('Virus scan stub called for:', filePath);
  
  return {
    clean: true
  };
}

// Clean up temporary files on error
export async function cleanupFiles(filePaths: string[]): Promise<void> {
  for (const filePath of filePaths) {
    try {
      await fs.unlink(filePath);
    } catch (error) {
      console.warn('Failed to cleanup file:', filePath, error);
    }
  }
}