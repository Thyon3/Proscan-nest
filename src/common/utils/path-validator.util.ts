/**
 * Utility for validating and sanitizing file paths
 * Prevents path traversal attacks and validates path format
 */
export class PathValidator {
  /**
   * Validates a file path to prevent path traversal attacks
   *
   * @param path - File path to validate
   * @returns true if path is valid, false otherwise
   */
  static isValidPath(path: string): boolean {
    if (!path || path.length === 0) {
      return false;
    }

    // Check for path traversal patterns
    const dangerousPatterns = [
      '../',
      '..\\',
      '..%2F',
      '..%5C',
      '%2E%2E%2F',
      '%2E%2E%5C',
      '....//',
      '....\\\\',
    ];

    const normalizedPath = path.toLowerCase();
    for (const pattern of dangerousPatterns) {
      if (normalizedPath.includes(pattern)) {
        return false;
      }
    }

    // Check for absolute paths (should be relative)
    if (path.startsWith('/') || path.match(/^[A-Za-z]:/)) {
      return false;
    }

    // Check for null bytes
    if (path.includes('\0')) {
      return false;
    }

    return true;
  }

  /**
   * Validates Supabase Storage path format
   * Expected format: {userId}/{documentId}.{ext} or {userId}/{documentId}_thumb.{ext}
   *
   * @param path - Storage path to validate
   * @param userId - Expected user ID (optional, for strict validation)
   * @returns true if path matches expected format
   */
  static isValidStoragePath(path: string, userId?: string): boolean {
    if (!this.isValidPath(path)) {
      return false;
    }

    // Basic format check: should contain at least one slash
    if (!path.includes('/')) {
      return false;
    }

    const parts = path.split('/');
    if (parts.length < 2) {
      return false;
    }

    // If userId provided, validate it matches
    if (userId && parts[0] !== userId) {
      return false;
    }

    // Validate file name format (documentId.ext or documentId_thumb.ext)
    const fileName = parts[parts.length - 1];
    if (!fileName || fileName.length === 0) {
      return false;
    }

    // Check for valid file extension
    const validExtensions = ['.pdf', '.docx', '.jpg', '.jpeg', '.png'];
    const hasValidExtension = validExtensions.some((ext) =>
      fileName.toLowerCase().endsWith(ext),
    );

    if (!hasValidExtension) {
      return false;
    }

    return true;
  }

  /**
   * Sanitizes a file path by removing dangerous characters
   * Note: This should be used as a secondary measure, not primary validation
   *
   * @param path - Path to sanitize
   * @returns Sanitized path
   */
  static sanitizePath(path: string): string {
    if (!path) {
      return '';
    }

    // Remove null bytes
    let sanitized = path.replace(/\0/g, '');

    // Remove path traversal patterns
    sanitized = sanitized.replace(/\.\./g, '');

    // Remove leading/trailing slashes and spaces
    sanitized = sanitized.trim().replace(/^\/+|\/+$/g, '');

    return sanitized;
  }

  /**
   * Extracts user ID from a storage path
   * Format: {userId}/{documentId}.{ext}
   *
   * @param path - Storage path
   * @returns User ID or null if extraction fails
   */
  static extractUserIdFromPath(path: string): string | null {
    if (!this.isValidPath(path)) {
      return null;
    }

    const parts = path.split('/');
    if (parts.length < 2) {
      return null;
    }

    // Validate UUID format (basic check)
    const userId = parts[0];
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(userId)) {
      return null;
    }

    return userId;
  }

  /**
   * Extracts document ID from a storage path
   * Format: {userId}/{documentId}.{ext} or {userId}/{documentId}_thumb.{ext}
   *
   * @param path - Storage path
   * @returns Document ID or null if extraction fails
   */
  static extractDocumentIdFromPath(path: string): string | null {
    if (!this.isValidPath(path)) {
      return null;
    }

    const parts = path.split('/');
    if (parts.length < 2) {
      return null;
    }

    const fileName = parts[parts.length - 1];
    if (!fileName) {
      return null;
    }

    // Remove extension and _thumb suffix if present
    const documentId = fileName
      .replace(/\.(pdf|docx|jpg|jpeg|png)$/i, '')
      .replace(/_thumb$/, '');

    // Validate UUID format
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(documentId)) {
      return null;
    }

    return documentId;
  }
}
