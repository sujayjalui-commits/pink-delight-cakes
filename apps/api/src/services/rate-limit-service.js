import { tables } from "../db/tables.js";

import { reportMonitoringEvent } from "./monitoring-service.js";

function getClientIp(request) {
  const forwarded = request.headers.get("cf-connecting-ip")
    || request.headers.get("x-forwarded-for")
    || "";

  return forwarded.split(",")[0].trim() || "unknown";
}

async function enforceRateLimit(env, request, executionCtx, options) {
  const { bucket, windowSeconds, limit } = options;
  const identifier = getClientIp(request);
  const window = `-${windowSeconds} seconds`;

  try {
    const db = env.DB;
    const [, admission] = await db.batch([
      db.prepare(`DELETE FROM ${tables.rateLimitEvents}
        WHERE bucket = ? AND created_at < datetime('now', ?)`).bind(bucket, window),
      db.prepare(`INSERT INTO ${tables.rateLimitEvents} (bucket, identifier)
        SELECT ?, ? WHERE (SELECT COUNT(*) FROM ${tables.rateLimitEvents}
          WHERE bucket = ? AND identifier = ? AND created_at >= datetime('now', ?)) < ?`)
        .bind(bucket, identifier, bucket, identifier, window, limit)
    ]);
    if (admission.success && admission.meta?.changes === 1) return { ok: true };
    if (admission.success && admission.meta?.changes === 0) {
      return { ok: false, status: 429, error: options.error, retryAfterSeconds: windowSeconds };
    }
    throw new Error("Missing rate limit write confirmation");
  } catch {
    reportMonitoringEvent(env, {
      level: "error", event: "rate_limit.storage_unavailable",
      message: "Rate limit storage unavailable. Protected requests are paused.",
      details: { bucket }
    }, executionCtx);
    return { ok: false, status: 503, error: "Temporarily unavailable. Please try again in a minute.", retryAfterSeconds: 60 };
  }
}

export function createRateLimitHeaders(result) {
  return result?.retryAfterSeconds
    ? { "Retry-After": String(result.retryAfterSeconds) }
    : {};
}

export function enforcePublicOrderRateLimit(env, request, executionCtx) {
  return enforceRateLimit(env, request, executionCtx, {
    bucket: "public_order_requests",
    limit: 6,
    windowSeconds: 60 * 60,
    error: "Too many inquiry requests from this connection. Please try again later."
  });
}

export function enforcePublicLookupRateLimit(env, request, executionCtx) {
  return enforceRateLimit(env, request, executionCtx, {
    bucket: "public_order_request_lookups",
    limit: 12,
    windowSeconds: 15 * 60,
    error: "Too many inquiry tracking attempts from this connection. Please wait before trying again."
  });
}

export function enforceAdminLoginRateLimit(env, request, executionCtx) {
  return enforceRateLimit(env, request, executionCtx, {
    bucket: "admin_login_attempts",
    limit: 10,
    windowSeconds: 15 * 60,
    error: "Too many admin login attempts. Please wait before trying again."
  });
}

export function enforceAdminSetupRateLimit(env, request, executionCtx) {
  return enforceRateLimit(env, request, executionCtx, {
    bucket: "admin_setup_attempts",
    limit: 5,
    windowSeconds: 60 * 60,
    error: "Too many admin setup attempts. Please wait before trying again."
  });
}

export function enforceCustomerEmailRateLimit(env, request, executionCtx) {
  return enforceRateLimit(env, request, executionCtx, {
    bucket: "customer_email_links",
    limit: 5,
    windowSeconds: 900,
    error: "Please wait before requesting another sign-in link."
  });
}
