/**
 * File size configuration constants
 * Play Store Requirement: Enforce file size limits to prevent crashes
 */
export class FileSizeConfig {
  // Maximum file sizes (in bytes)
  static readonly MAX_PDF_SIZE = 100 * 1024 * 1024; // 100 MB
  static readonly MAX_DOCX_SIZE = 50 * 1024 * 1024; // 50 MB
  static readonly MAX_THUMBNAIL_SIZE = 10 * 1024 * 1024; // 10 MB

  // Minimum file sizes (sanity check)
  static readonly MIN_FILE_SIZE = 100; // 100 bytes

  /**
   * Gets maximum file size for a document format
   */
  static getMaxSize(format: 'pdf' | 'docx'): number {
    return format === 'pdf' ? this.MAX_PDF_SIZE : this.MAX_DOCX_SIZE;
  }

  /**
   * Gets maximum file size in MB (human-readable)
   */
  static getMaxSizeMB(format: 'pdf' | 'docx'): number {
    return Math.round(this.getMaxSize(format) / (1024 * 1024));
  }

  /**
   * Validates if file size is within acceptable range
   */
  static isValidSize(size: number, format: 'pdf' | 'docx'): boolean {
    return size >= this.MIN_FILE_SIZE && size <= this.getMaxSize(format);
  }
}
