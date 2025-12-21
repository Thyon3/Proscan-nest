import { BadRequestException } from '@nestjs/common';

/**
 * File Type Validator - Validates files by magic numbers (file headers)
 * 
 * Prevents malicious files disguised with different extensions
 * Play Store Security Requirement: Content-based validation, not just extension
 */
export class FileTypeValidator {
  /**
   * Magic numbers (file signatures) for supported file types
   */
  private static readonly MAGIC_NUMBERS = {
    pdf: {
      signatures: [
        Buffer.from([0x25, 0x50, 0x44, 0x46]), // %PDF
      ],
      mimeType: 'application/pdf',
      extensions: ['.pdf'],
    },
    docx: {
      signatures: [
        Buffer.from([0x50, 0x4b, 0x03, 0x04]), // PK.. (ZIP header, DOCX is zipped XML)
      ],
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      extensions: ['.docx'],
    },
    jpg: {
      signatures: [
        Buffer.from([0xff, 0xd8, 0xff, 0xe0]), // JFIF
        Buffer.from([0xff, 0xd8, 0xff, 0xe1]), // EXIF
        Buffer.from([0xff, 0xd8, 0xff, 0xe2]), // JPEG
      ],
      mimeType: 'image/jpeg',
      extensions: ['.jpg', '.jpeg'],
    },
    png: {
      signatures: [
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), // PNG
      ],
      mimeType: 'image/png',
      extensions: ['.png'],
    },
  };

  /**
   * Maximum file sizes (in bytes) for each file type
   * Play Store Requirement: Prevent memory exhaustion
   */
  private static readonly MAX_FILE_SIZES = {
    pdf: 100 * 1024 * 1024, // 100 MB
    docx: 50 * 1024 * 1024, // 50 MB
    jpg: 10 * 1024 * 1024, // 10 MB
    png: 10 * 1024 * 1024, // 10 MB
  };

  /**
   * Validates file type by checking magic numbers and file size
   * 
   * @param buffer - File buffer (first 8 bytes minimum)
   * @param fileSize - Total file size in bytes
   * @param expectedType - Expected file type ('pdf' | 'docx' | 'jpg' | 'png')
   * @param fileName - File name for better error messages
   * @throws BadRequestException if validation fails
   */
  static validateFileType(
    buffer: Buffer,
    fileSize: number,
    expectedType: 'pdf' | 'docx' | 'jpg' | 'png',
    fileName?: string,
  ): void {
    const fileInfo = this.MAGIC_NUMBERS[expectedType];
    if (!fileInfo) {
      throw new BadRequestException(
        `Unsupported file type: ${expectedType}`,
      );
    }

    // Validate file size first (fail fast)
    const maxSize = this.MAX_FILE_SIZES[expectedType];
    if (fileSize > maxSize) {
      const maxSizeMB = Math.round(maxSize / (1024 * 1024));
      const actualSizeMB = Math.round(fileSize / (1024 * 1024));
      throw new BadRequestException(
        `File too large: ${actualSizeMB}MB. Maximum allowed size for ${expectedType.toUpperCase()} is ${maxSizeMB}MB.`,
      );
    }

    // Validate minimum buffer size
    if (buffer.length < 8) {
      throw new BadRequestException(
        `File too small or corrupted: ${fileName || 'unknown'}`,
      );
    }

    // Check magic number
    const isValid = fileInfo.signatures.some((signature) =>
      buffer.subarray(0, signature.length).equals(signature),
    );

    if (!isValid) {
      throw new BadRequestException(
        `Invalid ${expectedType.toUpperCase()} file. The file may be corrupted or is not a valid ${expectedType.toUpperCase()} file. Expected magic number not found.`,
      );
    }

    // Additional validation for DOCX (must contain specific content)
    if (expectedType === 'docx') {
      this.validateDocxContent(buffer, fileName);
    }
  }

  /**
   * Validates DOCX content (checks for document.xml presence)
   * DOCX files are ZIP archives containing XML files
   * 
   * @param buffer - File buffer
   * @param fileName - File name for error messages
   */
  private static validateDocxContent(buffer: Buffer, fileName?: string): void {
    // Check for ZIP local file header signature
    const zipSignature = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
    if (!buffer.subarray(0, 4).equals(zipSignature)) {
      throw new BadRequestException(
        `Invalid DOCX file: ${fileName || 'unknown'}. Not a valid ZIP archive.`,
      );
    }

    // Check for "word/document.xml" or "[Content_Types].xml" in the file
    // These are mandatory files in DOCX structure
    const contentStr = buffer.toString('latin1', 0, Math.min(buffer.length, 4096));
    
    const hasContentTypes = contentStr.includes('[Content_Types].xml');
    const hasDocumentXml = contentStr.includes('word/document.xml') || 
                          contentStr.includes('word/');
    
    if (!hasContentTypes && !hasDocumentXml) {
      throw new BadRequestException(
        `Invalid DOCX file: ${fileName || 'unknown'}. Missing required DOCX structure (not a Word document).`,
      );
    }
  }

  /**
   * Validates file from uploaded file buffer
   * Convenience method for Express/NestJS file uploads
   * 
   * @param file - Uploaded file object with buffer and size
   * @param expectedType - Expected file type
   */
  static validateUploadedFile(
    file: { buffer: Buffer; size: number; originalname?: string },
    expectedType: 'pdf' | 'docx' | 'jpg' | 'png',
  ): void {
    this.validateFileType(
      file.buffer,
      file.size,
      expectedType,
      file.originalname,
    );
  }

  /**
   * Gets maximum allowed file size for a file type
   * 
   * @param fileType - File type
   * @returns Maximum size in bytes
   */
  static getMaxFileSize(fileType: 'pdf' | 'docx' | 'jpg' | 'png'): number {
    return this.MAX_FILE_SIZES[fileType] || 0;
  }

  /**
   * Gets maximum allowed file size in human-readable format
   * 
   * @param fileType - File type
   * @returns Size string (e.g., "100 MB")
   */
  static getMaxFileSizeFormatted(fileType: 'pdf' | 'docx' | 'jpg' | 'png'): string {
    const bytes = this.getMaxFileSize(fileType);
    const mb = Math.round(bytes / (1024 * 1024));
    return `${mb} MB`;
  }

  /**
   * Checks if file size is within limits
   * 
   * @param fileSize - File size in bytes
   * @param fileType - File type
   * @returns true if within limits, false otherwise
   */
  static isFileSizeValid(
    fileSize: number,
    fileType: 'pdf' | 'docx' | 'jpg' | 'png',
  ): boolean {
    const maxSize = this.MAX_FILE_SIZES[fileType];
    return fileSize <= maxSize;
  }
}
