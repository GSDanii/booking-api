export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly title: string,
    options?: ErrorOptions,
  ) {
    super(title, options);
    this.name = 'AppError';
  }
}

export function serviceUnavailable(cause: unknown): AppError {
  return new AppError(503, 'service_unavailable', 'Service unavailable', { cause });
}
