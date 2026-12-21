export interface OriginEnv {
  ALLOWED_ORIGINS?: string;
}

export const DEFAULT_ALLOWED_ORIGINS = [
  "https://renderdragon.org",
  "https://www.renderdragon.org",
];

const allowedOrigins = (env: OriginEnv): string[] =>
  (env.ALLOWED_ORIGINS ?? DEFAULT_ALLOWED_ORIGINS.join(","))
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

export const originAllowed = (origin: string, env: OriginEnv): boolean =>
  origin !== "null" && allowedOrigins(env).includes(origin);

export const buildCors = (request: Request, env: OriginEnv): Record<string, string> => {
  const origin = request.headers.get("Origin") ?? "";
  const headers: Record<string, string> = {
    Vary: "Origin",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
  };
  if (origin && originAllowed(origin, env)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Credentials"] = "true";
  }
  return headers;
};
