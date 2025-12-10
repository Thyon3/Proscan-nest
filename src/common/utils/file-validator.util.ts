/**
 * File validation utility to ensure uploaded files are safe and valid.
 *
 * Validates:
 * - File extensions against allowed list
 * - MIME types
 * - File signatures (magic bytes) for PDF and DOCX
 * - File size limits
 */
import { BadRequestException } from '@nestjs/common';

export class FileValidator {
  // Allowed file extensions
  private static readonly ALLOWED_EXTENSIONS = ['.pdf', '.docx'];
  
  // Allowed MIME types
  private static readonly ALLOWED_MIME_TYPES = [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ];

  // File signatures (magic bytes) for validation
  private static readonly FILE_SIGNATURES: Record<string, number[][]> = {
    pdf: [
      [0x25, 0x50, 0x44, 0x46], // %PDF
    ],
    docx: [
      [0x50, 0x4b, 0x03, 0x04], // ZIP signature (DOCX is a ZIP file)
      [0x50, 0x4b, 0x05, 0x06], // ZIP empty archive
      [0x50, 0x4b, 0x07, 0x08], // ZIP spanned archive
    ],
  };

  // Maximum file size (50MB)
  private static readonly MAX_FILE_SIZE = 50 * 1024 * 1024;

  /**
   * Validates file extension against allowed list.
   *
   * @param filename - File name or path
   * @returns true if extension is allowed
   */
  static isValidExtension(filename: string): boolean {
    if (!filename) return false;

    const ext = filename.toLowerCase().substring(filename.lastIndexOf('.'));
    return this.ALLOWED_EXTENSIONS.includes(ext);
  }

  /**
   * Validates MIME type against allowed list.
   *
   * @param mimeType - MIME type string
   * @returns true if MIME type is allowed
   */
  static isValidMimeType(mimeType: string): boolean {
    if (!mimeType) return false;
    return this.ALLOWED_MIME_TYPES.includes(mimeType.toLowerCase());
  }

  /**
   * Validates file signature (magic bytes) for PDF or DOCX.
   *
   * @param buffer - File buffer (first 4-8 bytes)
   * @param expectedFormat - Expected format ('pdf' or 'docx')
   * @returns true if signature matches expected format
   */
  static validateFileSignature(
    buffer: Buffer,
    expectedFormat: 'pdf' | 'docx',
  ): boolean {
    if (!buffer || buffer.length < 4) return false;

    const signatures = this.FILE_SIGNATURES[expectedFormat];
    if (!signatures) return false;

    // Check if buffer starts with any of the expected signatures
    return signatures.some((signature) => {
      if (buffer.length < signature.length) return false;
      return signature.every((byte, index) => buffer[index] === byte);
    });
  }

  /**
   * Validates file size against maximum limit.
   *
   * @param size - File size in bytes
   * @returns true if size is within limit
   */
  static isValidSize(size: number): boolean {
    return size > 0 && size <= this.MAX_FILE_SIZE;
  }

  /**
   * Validates a file URL or path.
   * Checks extension and ensures it's a valid URL or path.
   *
   * @param fileUrl - File URL or path
   * @param expectedFormat - Expected format ('pdf' or 'docx')
   * @throws BadRequestException if validation fails
   */
  static validateFileUrl(
    fileUrl: string,
    expectedFormat?: 'pdf' | 'docx',
  ): void {
    if (!fileUrl) {
      throw new BadRequestException('File URL is required');
    }

    // Check extension
    if (!this.isValidExtension(fileUrl)) {
      throw new BadRequestException(
        `Invalid file extension. Allowed extensions: ${this.ALLOWED_EXTENSIONS.join(', ')}`,
      );
    }

    // If expected format is provided, verify extension matches
    if (expectedFormat) {
      const ext = fileUrl.toLowerCase().substring(fileUrl.lastIndexOf('.'));
      const expectedExt = expectedFormat === 'pdf' ? '.pdf' : '.docx';
      if (ext !== expectedExt) {
        throw new BadRequestException(
          `File extension does not match expected format: ${expectedFormat}`,
        );
      }
    }

    // Validate URL format if it's a URL
    if (fileUrl.startsWith('http://') || fileUrl.startsWith('https://')) {
      try {
        new URL(fileUrl);
      } catch {
        throw new BadRequestException('Invalid file URL format');
      }
    }
  }

  /**
   * Validates file buffer against expected format.
   * Checks file signature (magic bytes) to ensure file type matches declared type.
   *
   * @param buffer - File buffer
   * @param declaredFormat - Format declared by user ('pdf' or 'docx')
   * @throws BadRequestException if validation fails
   */
  static validateFileBuffer(
    buffer: Buffer,
    declaredFormat: 'pdf' | 'docx',
  ): void {
    if (!buffer || buffer.length === 0) {
      throw new BadRequestException('File buffer is empty');
    }

    // Check file size
    if (!this.isValidSize(buffer.length)) {
      throw new BadRequestException(
        `File size exceeds maximum limit of ${this.MAX_FILE_SIZE / 1024 / 1024}MB`,
      );
    }

    // Validate file signature
    if (!this.validateFileSignature(buffer, declaredFormat)) {
      throw new BadRequestException(
        `File signature does not match declared format: ${declaredFormat}. File may be corrupted or of wrong type.`,
      );
    }
  }

  /**
   * Comprehensive file validation.
   * Validates extension, size, and signature.
   *
   * @param filename - File name
   * @param buffer - File buffer (optional, for signature validation)
   * @param declaredFormat - Format declared by user ('pdf' or 'docx')
   * @throws BadRequestException if validation fails
   */
  static validateFile(
    filename: string,
    buffer?: Buffer,
    declaredFormat?: 'pdf' | 'docx',
  ): void {
    // Validate extension
    this.validateFileUrl(filename, declaredFormat);

    // If buffer is provided, validate signature
    if (buffer && declaredFormat) {
      this.validateFileBuffer(buffer, declaredFormat);
    }
  }

  /**
   * Gets maximum allowed file size in bytes.
   *
   * @returns Maximum file size in bytes
   */
  static getMaxFileSize(): number {
    return this.MAX_FILE_SIZE;
  }

  /**
   * Gets allowed file extensions.
   *
   * @returns Array of allowed extensions
   */
  static getAllowedExtensions(): string[] {
    return [...this.ALLOWED_EXTENSIONS];
  }
}

