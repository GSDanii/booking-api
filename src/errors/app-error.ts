export interface FieldError {
  field: string;
  message: string;
}

export class AppError extends Error {
  readonly errors: FieldError[] | undefined;

  constructor(
    readonly status: number,
    readonly code: string,
    readonly title: string,
    options?: ErrorOptions & { errors?: FieldError[] },
  ) {
    super(title, options);
    this.name = 'AppError';
    this.errors = options?.errors;
  }
}

export function validationFailed(errors: FieldError[]): AppError {
  return new AppError(400, 'validation_failed', 'Invalid request', { errors });
}

export function unauthenticated(): AppError {
  return new AppError(401, 'unauthenticated', 'Authentication required');
}

export function serviceUnavailable(cause: unknown): AppError {
  return new AppError(503, 'service_unavailable', 'Service unavailable', { cause });
}
