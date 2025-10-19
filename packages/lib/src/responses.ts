/**
 * Standard API response helpers
 */

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
}

export interface ApiResponse<T = unknown> {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

/**
 * Create a success response
 */
export function successResponse<T>(data: T, statusCode: number = 200): ApiResponse<T> {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'X-Content-Type-Options': 'nosniff',
    },
    body: JSON.stringify(data),
  };
}

/**
 * Create an error response with Problem Details format
 */
export function errorResponse(
  status: number,
  title: string,
  detail?: string,
  type?: string
): ApiResponse {
  const problem: ProblemDetails = {
    type: type || `https://httpstatus.es/${status}`,
    title,
    status,
    detail,
  };

  return {
    statusCode: status,
    headers: {
      'Content-Type': 'application/problem+json',
      'X-Content-Type-Options': 'nosniff',
    },
    body: JSON.stringify(problem),
  };
}

/**
 * Create a redirect response
 */
export function redirectResponse(location: string, permanent: boolean = true): ApiResponse {
  return {
    statusCode: permanent ? 301 : 302,
    headers: {
      Location: location,
      'Cache-Control': 'no-store',
    },
    body: '',
  };
}

/**
 * Common error responses
 */
export const Errors = {
  badRequest: (detail: string) => errorResponse(400, 'Bad Request', detail),
  unauthorized: (detail?: string) => errorResponse(401, 'Unauthorized', detail),
  notFound: (detail: string = 'Resource not found') => errorResponse(404, 'Not Found', detail),
  conflict: (detail: string) => errorResponse(409, 'Conflict', detail),
  tooManyRequests: (detail?: string) => errorResponse(429, 'Too Many Requests', detail),
  internalError: (detail?: string) => errorResponse(500, 'Internal Server Error', detail),
};



