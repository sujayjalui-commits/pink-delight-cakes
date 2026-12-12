import { getPublicCatalog, getPublicCatalogItem, getPublicSettingsView } from "../services/catalog-service.js";
import { getPublicTestimonialsView } from "../services/testimonial-service.js";
import {
  createInquiryMonitoringContext,
  createRequestMonitoringContext,
  reportMonitoringEvent
} from "../services/monitoring-service.js";
import { captureMonitoringException } from "../services/sentry-service.js";
import { createPublicOrderRequest, lookupPublicOrderRequest } from "../services/order-service.js";
import { isTelegramNotificationConfigured, sendOwnerInquiryTelegram } from "../services/telegram-service.js";
import {
  createRateLimitHeaders,
  enforcePublicLookupRateLimit,
  enforcePublicOrderRateLimit
} from "../services/rate-limit-service.js";
import { createJsonResponse } from "../utils/http.js";
import { readJsonBody } from "../validators/request-body.js";

export async function handleGetProducts(env) {
  const products = await getPublicCatalog(env);
  return createJsonResponse({ ok: true, products });
}

export async function handleGetProductBySlug(env, slug) {
  const product = await getPublicCatalogItem(env, slug);

  if (!product) {
    return createJsonResponse({ ok: false, error: "Product not found" }, 404);
  }

  return createJsonResponse({ ok: true, product });
}

export async function handleGetSettings(env) {
  const settings = await getPublicSettingsView(env);
  return createJsonResponse({ ok: true, settings });
}

export async function handleGetTestimonials(env) {
  const testimonials = await getPublicTestimonialsView(env);
  return createJsonResponse({ ok: true, testimonials });
}

export async function handleLookupOrderRequest(request, env, executionCtx) {
  const rateLimit = await enforcePublicLookupRateLimit(env, request, executionCtx);

  if (!rateLimit.ok) {
    reportMonitoringEvent(env, {
      level: "warn",
      event: "order_request_lookup.rate_limited",
      message: "Public inquiry tracking request was rate limited.",
      request: createRequestMonitoringContext(request),
      details: {
        retryAfterSeconds: rateLimit.retryAfterSeconds || null
      }
    }, executionCtx);

    return createJsonResponse(rateLimit, rateLimit.status || 429, createRateLimitHeaders(rateLimit));
  }

  const url = new URL(request.url);
  const referenceId = url.searchParams.get("referenceId");
  const phone = url.searchParams.get("phone");
  const result = await lookupPublicOrderRequest(env, referenceId, phone);
  return createJsonResponse(result, result.ok ? 200 : result.status || 400);
}

export async function handleCreateOrderRequest(request, env, executionCtx, subject = null) {
  const rateLimit = await enforcePublicOrderRateLimit(env, request, executionCtx);

  if (!rateLimit.ok) {
    reportMonitoringEvent(env, {
      level: "warn",
      event: "order_request.rate_limited",
      message: "Public inquiry request was rate limited.",
      request: createRequestMonitoringContext(request),
      details: {
        retryAfterSeconds: rateLimit.retryAfterSeconds || null
      }
    }, executionCtx);

    return createJsonResponse(rateLimit, rateLimit.status || 429, createRateLimitHeaders(rateLimit));
  }

  const body = await readJsonBody(request);

  if (!body) {
    reportMonitoringEvent(env, {
      level: "warn",
      event: "order_request.invalid_json",
      message: "Public inquiry request was rejected because the JSON body was invalid.",
      request: createRequestMonitoringContext(request)
    }, executionCtx);

    return createJsonResponse({ ok: false, error: "Invalid JSON body" }, 400);
  }

  const result = await createPublicOrderRequest(env, body, subject);

  if (!result.ok) {
    const status = result.status || 400;

    reportMonitoringEvent(env, {
      level: status >= 500 ? "error" : "warn",
      event: "order_request.failed",
      message: result.error || "Public inquiry request failed.",
      request: createRequestMonitoringContext(request),
      inquiry: createInquiryMonitoringContext(body),
      details: Array.isArray(result.details) ? result.details : undefined,
      forceAlert: status >= 500
    }, executionCtx);

    return createJsonResponse(result, result.status || 400);
  }

  if (!result.replayed && executionCtx?.waitUntil && isTelegramNotificationConfigured(env)) {
    executionCtx.waitUntil(
      sendOwnerInquiryTelegram(env, result.orderRequest).catch((error) => {
        const monitoringPayload = {
          level: "warning",
          event: "order_request.telegram_notification_failed",
          message: "Owner Telegram notification failed after an inquiry was saved.",
          request: createRequestMonitoringContext(request),
          inquiry: createInquiryMonitoringContext(body),
          details: [error instanceof Error ? error.message : String(error)]
        };

        captureMonitoringException(env, error, monitoringPayload, executionCtx);
        reportMonitoringEvent(env, {
          level: "warn",
          event: monitoringPayload.event,
          message: monitoringPayload.message,
          request: monitoringPayload.request,
          inquiry: monitoringPayload.inquiry,
          details: monitoringPayload.details
        }, executionCtx);
      })
    );
  }

  return createJsonResponse(result, result.replayed ? 200 : 201, { "Cache-Control": "no-store" });
}
