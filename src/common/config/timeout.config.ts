/**
 * Timeout configuration for various operations
 * Play Store Requirement: Prevent hanging requests and resource leaks
 */
export class TimeoutConfig {
  // HTTP request timeouts
  static readonly HTTP_REQUEST_TIMEOUT = 30000; // 30 seconds
  static readonly HTTP_UPLOAD_TIMEOUT = 120000; // 2 minutes for large files
  static readonly HTTP_DOWNLOAD_TIMEOUT = 120000; // 2 minutes for large files

  // Database operation timeouts
  static readonly DB_QUERY_TIMEOUT = 10000; // 10 seconds
  static readonly DB_TRANSACTION_TIMEOUT = 30000; // 30 seconds
  static readonly DB_SLOW_QUERY_THRESHOLD = 1000; // 1 second (log as slow)

  // Supabase Storage operation timeouts
  static readonly STORAGE_UPLOAD_TIMEOUT = 120000; // 2 minutes
  static readonly STORAGE_DOWNLOAD_TIMEOUT = 120000; // 2 minutes
  static readonly STORAGE_DELETE_TIMEOUT = 30000; // 30 seconds

  // Background job timeouts
  static readonly JOB_EXECUTION_TIMEOUT = 300000; // 5 minutes
  static readonly CLEANUP_JOB_TIMEOUT = 600000; // 10 minutes

  // Circuit breaker settings
  static readonly CIRCUIT_BREAKER_THRESHOLD = 5; // Failures before opening
  static readonly CIRCUIT_BREAKER_TIMEOUT = 60000; // 1 minute before half-open
  static readonly CIRCUIT_BREAKER_RESET_TIMEOUT = 30000; // 30 seconds in half-open

  /**
   * Gets timeout for operation type
   */
  static getTimeout(operation: string): number {
    switch (operation) {
      case 'upload':
        return this.HTTP_UPLOAD_TIMEOUT;
      case 'download':
        return this.HTTP_DOWNLOAD_TIMEOUT;
      case 'storage-upload':
        return this.STORAGE_UPLOAD_TIMEOUT;
      case 'storage-delete':
        return this.STORAGE_DELETE_TIMEOUT;
      case 'db-query':
        return this.DB_QUERY_TIMEOUT;
      case 'db-transaction':
        return this.DB_TRANSACTION_TIMEOUT;
      default:
        return this.HTTP_REQUEST_TIMEOUT;
    }
  }
}
