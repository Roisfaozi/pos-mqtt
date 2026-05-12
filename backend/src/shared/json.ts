import { AppError, isAppError } from "./errors.ts";

export function jsonResponse(data: unknown, status = 200): Response {
  return Response.json({ data }, { status });
}

export function errorResponse(error: AppError): Response {
  return Response.json(
    {
      error: {
        code: error.code,
        message: error.message,
      },
    },
    { status: error.status },
  );
}

export async function readJsonBody<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new AppError(400, "INVALID_JSON", "Request body must be valid JSON");
  }
}

export function handleUnknownError(error: unknown): Response {
  if (isAppError(error)) {
    return errorResponse(error);
  }

  console.error("Unhandled error", error);
  return Response.json(
    {
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal server error",
      },
    },
    { status: 500 },
  );
}
