/**
 * Input sanitization utility to prevent XSS attacks and ensure data integrity.
 *
 * Sanitizes user inputs by:
 * - Removing HTML tags
 * - Escaping special characters
 * - Trimming whitespace
 * - Validating against XSS patterns
 */
export class InputSanitizer {
  /**
   * Sanitizes a string input by removing HTML tags, escaping special characters,
   * and trimming whitespace.
   *
   * @param input - Raw string input from user
   * @param allowNewlines - Whether to allow newline characters (default: false)
   * @returns Sanitized string safe for database storage
   */
  static sanitizeString(
    input: string | null | undefined,
    allowNewlines = false,
  ): string {
    if (!input) return '';

    let sanitized = input.trim();

    // Remove HTML tags
    sanitized = sanitized.replace(/<[^>]*>/g, '');

    // Escape special characters that could be used for XSS
    sanitized = sanitized
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#x27;')
      .replace(/\//g, '&#x2F;');

    // Remove newlines unless explicitly allowed
    if (!allowNewlines) {
      sanitized = sanitized.replace(/[\r\n]+/g, ' ');
    }

    // Remove control characters
    sanitized = sanitized.replace(/[\x00-\x1F\x7F]/g, '');

    // Normalize whitespace
    sanitized = sanitized.replace(/\s+/g, ' ').trim();

    return sanitized;
  }

  /**
   * Sanitizes a file name or path to prevent directory traversal attacks.
   *
   * @param filename - File name or path
   * @returns Sanitized file name safe for file system operations
   */
  static sanitizeFilename(filename: string | null | undefined): string {
    if (!filename) return '';

    let sanitized = filename.trim();

    // Remove path traversal attempts
    sanitized = sanitized.replace(/\.\./g, '');
    sanitized = sanitized.replace(/[\/\\]/g, '_');

    // Remove special characters that could be problematic
    sanitized = sanitized.replace(/[<>:"|?*\x00-\x1F]/g, '');

    // Limit length
    if (sanitized.length > 255) {
      sanitized = sanitized.substring(0, 255);
    }

    return sanitized;
  }

  /**
   * Sanitizes an array of strings (e.g., tags).
   *
   * @param inputs - Array of strings to sanitize
   * @returns Array of sanitized strings
   */
  static sanitizeStringArray(inputs: string[] | null | undefined): string[] {
    if (!inputs || !Array.isArray(inputs)) return [];

    return inputs
      .map((input) => this.sanitizeString(input))
      .filter((input) => input.length > 0);
  }

  /**
   * Sanitizes an object with string values (e.g., metadata).
   *
   * @param obj - Object with string values
   * @returns Object with sanitized string values
   */
  static sanitizeObject(
    obj: Record<string, any> | null | undefined,
  ): Record<string, string> {
    if (!obj || typeof obj !== 'object') return {};

    const sanitized: Record<string, string> = {};

    for (const [key, value] of Object.entries(obj)) {
      const sanitizedKey = this.sanitizeString(key);
      if (sanitizedKey && typeof value === 'string') {
        sanitized[sanitizedKey] = this.sanitizeString(value);
      } else if (sanitizedKey && value != null) {
        // Convert non-string values to strings and sanitize
        sanitized[sanitizedKey] = this.sanitizeString(String(value));
      }
    }

    return sanitized;
  }

  /**
   * Validates input against common XSS patterns.
   *
   * @param input - String to validate
   * @returns true if input appears safe, false if potentially malicious
   */
  static isSafe(input: string | null | undefined): boolean {
    if (!input) return true;

    // Common XSS patterns to detect
    const xssPatterns = [
      /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
      /javascript:/gi,
      /on\w+\s*=/gi, // Event handlers like onclick=
      /<iframe/gi,
      /<object/gi,
      /<embed/gi,
      /expression\s*\(/gi, // CSS expressions
      /vbscript:/gi,
    ];

    return !xssPatterns.some((pattern) => pattern.test(input));
  }

  /**
   * Sanitizes and validates input, throwing an error if unsafe.
   *
   * @param input - Raw string input
   * @param fieldName - Name of the field for error messages
   * @throws Error if input contains potentially malicious content
   * @returns Sanitized string
   */
  static sanitizeAndValidate(
    input: string | null | undefined,
    fieldName = 'input',
  ): string {
    const sanitized = this.sanitizeString(input);

    if (!this.isSafe(sanitized)) {
      throw new Error(`Potentially unsafe content detected in ${fieldName}`);
    }

    return sanitized;
  }
}
