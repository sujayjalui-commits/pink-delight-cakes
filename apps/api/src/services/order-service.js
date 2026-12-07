import { seedCatalog } from "../../../../packages/shared/constants/seed-catalog.js";
import { normalizeDeliveryStatusForFulfillment } from "../../../../packages/shared/constants/order-statuses.js";
import { isValidPhoneNumber } from "../../../../packages/shared/helpers/validation.js";
import { validatePublicOrderRequestInput } from "../../../../packages/shared/schemas/order-request-schema.js";
import { createOrderRequest, getOrderBySubmissionKey, getAdminOrderById, getProductBySlug, hasDatabase } from "../db/d1-client.js";

const PUBLIC_STATUS_MESSAGES = {
  new: {
    tone: "active",
    stage: "request_received",
    label: "Request received",
    message: "Your inquiry is safely with the bakery. We will review the details and follow up shortly.",
    nextStepTitle: "Next step",
    nextStepMessage: "The bakery will review your design notes, date, and servings before sharing the next update.",
    customerActionTitle: "What you can do now",
    customerActionMessage: "Keep your reference number handy. If you need to add design notes or update the date, mention it when you message the bakery.",
    bakeryActionTitle: "What the bakery is doing",
    bakeryActionMessage: "Reviewing your cake details, checking the celebration date, and deciding whether any clarifications are needed.",
    followUpTitle: "When to follow up",
    followUpMessage: "If you have not heard back by tomorrow, send a WhatsApp message with your reference number for a quick update.",
    whatsAppCtaLabel: "Share extra details on WhatsApp"
  },
  reviewing: {
    tone: "active",
    stage: "reviewing",
    label: "Reviewing details",
    message: "We are checking design notes, date availability, and serving details before sharing the next step.",
    nextStepTitle: "Next step",
    nextStepMessage: "Expect a reply with design clarifications or your quote once the review is complete.",
    customerActionTitle: "What you can do now",
    customerActionMessage: "Stay available in case the bakery needs a quick clarification about flavor, design, or servings.",
    bakeryActionTitle: "What the bakery is doing",
    bakeryActionMessage: "Checking the design brief, confirming the event date, and preparing the most accurate next reply.",
    followUpTitle: "When to follow up",
    followUpMessage: "If your event is close or your details have changed, message the bakery now instead of waiting for the next automatic update.",
    whatsAppCtaLabel: "Ask about review progress"
  },
  quoted: {
    tone: "highlight",
    stage: "quote_shared",
    label: "Quote shared",
    message: "Your pricing has been prepared. Please confirm if you would like to go ahead with the order.",
    nextStepTitle: "What to do now",
    nextStepMessage: "Check the latest bakery message and confirm if you would like to lock in the order.",
    customerActionTitle: "What you can do now",
    customerActionMessage: "Review the quote and reply when you are ready to confirm. Mention any last design or serving changes before the order is locked in.",
    bakeryActionTitle: "What the bakery is doing",
    bakeryActionMessage: "Waiting for your go-ahead so the celebration date and production slot can move forward.",
    followUpTitle: "When to follow up",
    followUpMessage: "Reply as soon as you can if you want this order to move ahead. Earlier confirmation keeps the date planning smoother.",
    whatsAppCtaLabel: "Confirm or discuss this quote"
  },
  payment_pending: {
    tone: "highlight",
    stage: "confirmed",
    label: "Waiting for confirmation",
    message: "The order is almost locked in. A final confirmation step is still pending before the date is reserved.",
    nextStepTitle: "What to do now",
    nextStepMessage: "Complete the remaining confirmation step shared by the bakery so the celebration date can be reserved.",
    customerActionTitle: "What you can do now",
    customerActionMessage: "Complete the final confirmation step shared by the bakery so your order can move from tentative to locked in.",
    bakeryActionTitle: "What the bakery is doing",
    bakeryActionMessage: "Holding the order at the confirmation stage and waiting for the final step before the date is formally reserved.",
    followUpTitle: "When to follow up",
    followUpMessage: "If anything about the confirmation step is unclear, message the bakery now instead of waiting until the celebration date is closer.",
    whatsAppCtaLabel: "Complete confirmation on WhatsApp"
  },
  paid: {
    tone: "success",
    stage: "confirmed",
    label: "Confirmed",
    message: "Your order has been confirmed and the celebration date is now being prepared for.",
    nextStepTitle: "Next step",
    nextStepMessage: "The bakery will now move your cake into the preparation schedule for the event date.",
    customerActionTitle: "What you can do now",
    customerActionMessage: "You are in a confirmed state now. Only message the bakery if timing, delivery, or design details need to change.",
    bakeryActionTitle: "What the bakery is doing",
    bakeryActionMessage: "Moving your order into the bakery schedule and preparing for the event date you selected.",
    followUpTitle: "When to follow up",
    followUpMessage: "You usually do not need to follow up right away. Reach out only if there is a genuine change or if the event is very close.",
    whatsAppCtaLabel: "Share final order details"
  },
  scheduled: {
    tone: "success",
    stage: "scheduled",
    label: "Scheduled",
    message: "Your cake is on the production plan for the selected event date.",
    nextStepTitle: "Next step",
    nextStepMessage: "Pickup or delivery timing will be followed as planned for your celebration date.",
    customerActionTitle: "What you can do now",
    customerActionMessage: "Double-check your pickup or delivery details. If anything needs correction, mention it before the event date gets too close.",
    bakeryActionTitle: "What the bakery is doing",
    bakeryActionMessage: "Your cake is already on the production plan and the bakery is working toward the celebration date as scheduled.",
    followUpTitle: "When to follow up",
    followUpMessage: "Only follow up if timing, address, design, or serving details need a correction. Otherwise this status is a healthy sign.",
    whatsAppCtaLabel: "Confirm pickup or delivery"
  },
  completed: {
    tone: "success",
    stage: "completed",
    label: "Completed",
    message: "Your order has been completed. Thank you for choosing Pink Delight Cakes.",
    nextStepTitle: "Done",
    nextStepMessage: "This inquiry has been completed. If you need another cake, you can start a fresh request anytime.",
    customerActionTitle: "What you can do now",
    customerActionMessage: "This inquiry is finished. If you need another celebration cake, you can start a new request whenever you are ready.",
    bakeryActionTitle: "What the bakery is doing",
    bakeryActionMessage: "This order has already been completed, so there is no further action pending on the bakery side for this reference.",
    followUpTitle: "Need something else?",
    followUpMessage: "Use WhatsApp if you want to reorder, ask for another design, or share feedback from this completed celebration.",
    whatsAppCtaLabel: "Message about a new cake"
  },
  cancelled: {
    tone: "muted",
    stage: "cancelled",
    label: "Cancelled",
    message: "This inquiry is no longer active. Please contact the bakery directly if you need help.",
    nextStepTitle: "Need help?",
    nextStepMessage: "If this status looks unexpected, message the bakery directly and mention your reference number.",
    customerActionTitle: "What you can do now",
    customerActionMessage: "If you still need a cake, ask whether this inquiry can be restarted or whether a new request would be better.",
    bakeryActionTitle: "What the bakery is doing",
    bakeryActionMessage: "There is no active work happening on this reference right now because the inquiry is marked as cancelled.",
    followUpTitle: "When to follow up",
    followUpMessage: "Message the bakery directly if this looks unexpected or if you want help placing a fresh request.",
    whatsAppCtaLabel: "Ask about this inquiry"
  }
};

const PUBLIC_TIMELINE_STEPS = [
  {
    key: "request_received",
    title: "Request received",
    description: "Your inquiry has been saved."
  },
  {
    key: "reviewing",
    title: "Reviewing details",
    description: "The bakery is checking your request."
  },
  {
    key: "quote_shared",
    title: "Quote shared",
    description: "Pricing and design details are ready."
  },
  {
    key: "confirmed",
    title: "Confirmed",
    description: "The order has been accepted."
  },
  {
    key: "scheduled",
    title: "Scheduled",
    description: "Your cake is on the production plan."
  },
  {
    key: "completed",
    title: "Completed",
    description: "The order has been finished."
  }
];

const PUBLIC_DELIVERY_MESSAGES = {
  delivery_pending: {
    label: "Delivery details pending",
    message: "Your cake is still being prepared. The bakery will share the delivery timing once it is scheduled.",
    tone: "steady"
  },
  delivery_scheduled: {
    label: "Delivery scheduled",
    message: "The bakery has scheduled your delivery window. Keep your phone nearby in case any final coordination is needed.",
    tone: "highlight"
  },
  out_for_delivery: {
    label: "Out for delivery",
    message: "Your cake is on the way. The bakery may call if they need help reaching you.",
    tone: "active"
  },
  delivered: {
    label: "Delivered",
    message: "The bakery has marked this cake as delivered.",
    tone: "success"
  }
};

function normalizePhoneDigits(value) {
  return String(value || "").replace(/\D/g, "");
}

function parseProductSnapshot(value) {
  if (!value) {
    return null;
  }

  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function parseCartSnapshot(value) {
  if (!value) {
    return null;
  }

  try {
    const snapshot = JSON.parse(value);
    return snapshot && Array.isArray(snapshot.items) ? snapshot : null;
  } catch {
    return null;
  }
}

function sanitizeCartText(value, maxLength = 120) {
  return String(value || "").trim().slice(0, maxLength);
}

function sanitizeCartAmount(value) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? Math.round(amount) : null;
}

function sanitizeCartItems(cartItems = []) {
  if (!Array.isArray(cartItems)) {
    return [];
  }

  return cartItems.slice(0, 12).map((item) => {
    const quantity = Math.min(20, Math.max(1, Math.trunc(Number(item?.quantity) || 1)));

    return {
      productId: sanitizeCartText(item?.productId),
      productName: sanitizeCartText(item?.productName),
      flavor: sanitizeCartText(item?.flavor, 80),
      sizeLabel: sanitizeCartText(item?.sizeLabel, 80),
      servings: sanitizeCartText(item?.servings, 40),
      addOn: sanitizeCartText(item?.addOn, 80),
      quantity,
      itemNotes: sanitizeCartText(item?.itemNotes, 240),
      startingPrice: sanitizeCartAmount(item?.startingPrice),
      estimatedLineTotal: sanitizeCartAmount(item?.estimatedLineTotal)
    };
  }).filter((item) => item.productId);
}

function createCartSnapshot(cartItems) {
  if (!cartItems.length) {
    return null;
  }

  const estimatedStartingTotal = cartItems.reduce((total, item) => {
    return total + (Number(item.estimatedLineTotal) || 0);
  }, 0);

  return JSON.stringify({
    version: 1,
    kind: "inquiry_cart",
    itemCount: cartItems.reduce((total, item) => total + item.quantity, 0),
    estimatedStartingTotal: estimatedStartingTotal || null,
    items: cartItems
  });
}

function getDaysUntilEvent(value) {
  if (!value) {
    return null;
  }

  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const eventUtc = Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
  return Math.round((eventUtc - todayUtc) / 86400000);
}

function getEventUrgency(order) {
  const daysUntilEvent = getDaysUntilEvent(order.event_date);

  if (daysUntilEvent === null) {
    return {
      daysUntilEvent: null,
      timingLabel: "Date to be confirmed",
      timingTone: "steady",
      timingMessage: "The event date is not confirmed yet, so it is worth keeping the bakery updated if your celebration timeline changes."
    };
  }

  if (daysUntilEvent < 0) {
    return {
      daysUntilEvent,
      timingLabel: "Event date has passed",
      timingTone: "muted",
      timingMessage: "This reference is already past its event date, so only follow up if you need help with a completed or missed celebration."
    };
  }

  if (daysUntilEvent === 0) {
    return {
      daysUntilEvent,
      timingLabel: "Event is today",
      timingTone: "urgent",
      timingMessage: "Because the celebration is today, use WhatsApp right away if anything still needs confirmation."
    };
  }

  if (daysUntilEvent === 1) {
    return {
      daysUntilEvent,
      timingLabel: "Event is tomorrow",
      timingTone: "urgent",
      timingMessage: "The celebration is very close now, so urgent changes or clarifications should be shared on WhatsApp as soon as possible."
    };
  }

  if (daysUntilEvent <= 3) {
    return {
      daysUntilEvent,
      timingLabel: `Event is in ${daysUntilEvent} days`,
      timingTone: "soon",
      timingMessage: "Your celebration is coming up soon. It is a good idea to avoid waiting if any detail still needs confirmation."
    };
  }

  if (daysUntilEvent <= 7) {
    return {
      daysUntilEvent,
      timingLabel: `Event is in ${daysUntilEvent} days`,
      timingTone: "steady",
      timingMessage: "The event is approaching, but there is still some room to clarify details without last-minute pressure."
    };
  }

  return {
    daysUntilEvent,
    timingLabel: `Event is in ${daysUntilEvent} days`,
    timingTone: "calm",
    timingMessage: "There is still comfortable time before the celebration date, so you usually only need to follow up if details change."
  };
}

function buildConfidenceSignal(status, urgency) {
  if (status === "cancelled") {
    return {
      confidenceLabel: "Needs attention",
      confidenceTone: "warning",
      confidenceMessage: "This inquiry is no longer active, so the safest next step is to message the bakery directly if you still need help."
    };
  }

  if (urgency.daysUntilEvent !== null && urgency.daysUntilEvent < 0) {
    return {
      confidenceLabel: "Needs a manual check",
      confidenceTone: "warning",
      confidenceMessage: "The event date has already passed, so it is best to message the bakery directly if this inquiry still needs action."
    };
  }

  if (status === "completed") {
    return {
      confidenceLabel: "Completed",
      confidenceTone: "success",
      confidenceMessage: "This inquiry has already reached its final step."
    };
  }

  if (urgency.daysUntilEvent !== null && urgency.daysUntilEvent <= 1 && ["new", "reviewing", "quoted", "payment_pending"].includes(status)) {
    return {
      confidenceLabel: "Action needed soon",
      confidenceTone: "warning",
      confidenceMessage: "The event is very close and the inquiry is still not fully settled, so quick follow-up is the safest path."
    };
  }

  if (["paid", "scheduled"].includes(status)) {
    return {
      confidenceLabel: "On track",
      confidenceTone: "success",
      confidenceMessage: "The inquiry is in a healthy state and usually only needs follow-up if details have changed."
    };
  }

  return {
    confidenceLabel: "In progress",
    confidenceTone: "active",
    confidenceMessage: "The bakery is actively working through this inquiry."
  };
}

function buildTrackingGuidance(order, statusMeta) {
  const urgency = getEventUrgency(order);
  const confidence = buildConfidenceSignal(order.status, urgency);
  const customerMessages = [statusMeta.customerActionMessage].filter(Boolean);
  const followUpMessages = [statusMeta.followUpMessage].filter(Boolean);

  if (urgency.daysUntilEvent !== null && urgency.daysUntilEvent <= 3 && ["new", "reviewing"].includes(order.status)) {
    customerMessages.unshift("Because the event is close, share any missing design or timing details now instead of waiting for a later reply.");
    followUpMessages.unshift("Do not wait for the next automatic update if this celebration is urgent.");
  }

  if (urgency.daysUntilEvent !== null && urgency.daysUntilEvent <= 3 && ["quoted", "payment_pending"].includes(order.status)) {
    customerMessages.unshift("If you want this cake to move ahead, confirm as soon as you can so the bakery can plan around the event date.");
  }

  if (urgency.daysUntilEvent !== null && urgency.daysUntilEvent > 7 && ["paid", "scheduled"].includes(order.status)) {
    followUpMessages.unshift("There is still comfortable time before the celebration, so you usually only need to message the bakery if something changes.");
  }

  const supportIntent = order.status === "quoted"
    ? "I want to confirm or discuss this quote"
    : order.status === "payment_pending"
      ? "I need help completing the final confirmation"
      : ["paid", "scheduled"].includes(order.status)
        ? "I need to confirm or update my event details"
        : order.status === "completed"
          ? "I need help with a completed order or want to place a new one"
          : "I need help with this inquiry";

  return {
    ...urgency,
    ...confidence,
    customerActionMessage: customerMessages.join(" "),
    followUpMessage: followUpMessages.join(" "),
    bakeryActionMessage: [statusMeta.bakeryActionMessage, urgency.timingMessage].filter(Boolean).join(" "),
    supportIntent
  };
}

function buildTimeline(stage, tone) {
  if (stage === "cancelled") {
    return PUBLIC_TIMELINE_STEPS.map((step) => ({
      ...step,
      state: "cancelled"
    }));
  }

  const currentIndex = PUBLIC_TIMELINE_STEPS.findIndex((step) => step.key === stage);

  return PUBLIC_TIMELINE_STEPS.map((step, index) => ({
    ...step,
    state: index < currentIndex
      ? "completed"
      : index === currentIndex
        ? (tone === "success" && step.key === "completed" ? "completed" : "current")
        : "upcoming"
  }));
}

function formatDeliveryWindow(start, end) {
  if (!start && !end) {
    return "";
  }

  const formatter = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit"
  });

  const formatValue = (value) => {
    if (!value) {
      return "";
    }

    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? "" : formatter.format(parsed);
  };

  const startLabel = formatValue(start);
  const endLabel = formatValue(end);

  if (startLabel && endLabel) {
    return `${startLabel} to ${endLabel}`;
  }

  return startLabel || endLabel;
}

function buildDeliveryTracking(order) {
  if (order.fulfillment_type !== "local_delivery") {
    return null;
  }

  const deliveryStatus = normalizeDeliveryStatusForFulfillment(order.fulfillment_type, order.delivery_status);
  const statusMeta = PUBLIC_DELIVERY_MESSAGES[deliveryStatus] || PUBLIC_DELIVERY_MESSAGES.delivery_pending;

  return {
    status: deliveryStatus,
    statusLabel: statusMeta.label,
    statusMessage: statusMeta.message,
    tone: statusMeta.tone,
    etaWindowLabel: formatDeliveryWindow(order.delivery_eta_start, order.delivery_eta_end),
    note: order.delivery_note || "",
    updatedAt: order.delivery_updated_at || order.updated_at || order.created_at || null
  };
}

function mapPublicLookupOrder(order) {
  const snapshot = parseProductSnapshot(order.product_snapshot);
  const cartSnapshot = parseCartSnapshot(order.cart_snapshot);
  const statusMeta = PUBLIC_STATUS_MESSAGES[order.status] || {
    tone: "active",
    stage: "reviewing",
    label: "In progress",
    message: "The bakery is still working through this request.",
    nextStepTitle: "Next step",
    nextStepMessage: "Please check back later or message the bakery directly if you need help.",
    customerActionTitle: "What you can do now",
    customerActionMessage: "Keep your reference number handy in case you need to follow up.",
    bakeryActionTitle: "What the bakery is doing",
    bakeryActionMessage: "The bakery is still working through this inquiry.",
    followUpTitle: "When to follow up",
    followUpMessage: "If the timing feels urgent, message the bakery directly and mention your reference number.",
    whatsAppCtaLabel: "Ask about this inquiry"
  };
  const guidance = buildTrackingGuidance(order, statusMeta);
  const deliveryTracking = buildDeliveryTracking(order);

  return {
    id: order.id,
    productName: cartSnapshot?.items?.length
      ? `Cart inquiry (${cartSnapshot.itemCount || cartSnapshot.items.length} item${(cartSnapshot.itemCount || cartSnapshot.items.length) === 1 ? "" : "s"})`
      : snapshot?.name || "Custom cake request",
    cartItems: cartSnapshot?.items || [],
    cartItemCount: cartSnapshot?.itemCount || cartSnapshot?.items?.length || 0,
    eventDate: order.event_date || null,
    flavor: order.flavor || "",
    sizeLabel: order.size_label || "",
    servings: order.servings || "",
    addOn: order.add_on || "",
    fulfillmentType: order.fulfillment_type,
    status: order.status,
    statusTone: statusMeta.tone,
    statusLabel: statusMeta.label,
    statusMessage: statusMeta.message,
    nextStepTitle: statusMeta.nextStepTitle,
    nextStepMessage: statusMeta.nextStepMessage,
    customerActionTitle: statusMeta.customerActionTitle,
    customerActionMessage: guidance.customerActionMessage,
    bakeryActionTitle: statusMeta.bakeryActionTitle,
    bakeryActionMessage: guidance.bakeryActionMessage,
    followUpTitle: statusMeta.followUpTitle,
    followUpMessage: guidance.followUpMessage,
    whatsAppCtaLabel: statusMeta.whatsAppCtaLabel,
    supportIntent: guidance.supportIntent,
    timingLabel: guidance.timingLabel,
    timingTone: guidance.timingTone,
    confidenceLabel: guidance.confidenceLabel,
    confidenceTone: guidance.confidenceTone,
    confidenceMessage: guidance.confidenceMessage,
    deliveryTracking,
    quotedAmount: order.quoted_amount ?? null,
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    timeline: buildTimeline(statusMeta.stage, statusMeta.tone)
  };
}

function findSeedProduct(productIdOrSlug) {
  return seedCatalog.products.find(
    (product) => product.slug === productIdOrSlug || String(product.id) === String(productIdOrSlug)
  );
}

function createSeedProductSnapshot(product) {
  return JSON.stringify({
    slug: product.slug,
    name: product.name,
    category: product.category,
    startingPrice: product.startingPrice
  });
}

function createDatabaseProductSnapshot(product) {
  return JSON.stringify({
    id: product.id,
    slug: product.slug,
    name: product.name,
    category: product.category,
    startingPrice: product.starting_price
  });
}

function publicInquiryResult(order, replayed) {
  // Never expose internal notes, version, retry key/hash or later admin edits on replay.
  const fields = ["id", "customer_name", "customer_phone", "customer_email", "product_id",
    "product_snapshot", "flavor", "size_label", "servings", "event_date", "fulfillment_type",
    "add_on", "notes", "cart_snapshot", "source_channel", "created_at"];
  return { ok: true, persistence: "database", replayed,
    orderRequest: { ...Object.fromEntries(fields.map((field) => [field, order[field]])), status: "new" } };
}

async function submissionFingerprint(input) {
  // Fixed field order makes JSON property order irrelevant. Exclude live catalogue
  // snapshots so retrying after a catalogue edit still recovers the original inquiry.
  const fields = ["customerName", "customerPhone", "customerEmail", "productId", "fulfillmentType",
    "flavor", "sizeLabel", "servings", "eventDate", "addOn", "notes"];
  const value = { ...Object.fromEntries(fields.map((field) => [field, input[field] || ""])),
    cartItems: sanitizeCartItems(input.cartItems) };
  if (input.fulfillmentType === "local_delivery" && input.deliveryAddress) value.deliveryAddress = input.deliveryAddress;
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function createPublicOrderRequest(env, input, subject = null) {
  if (!hasDatabase(env)) {
    return {
      ok: false,
      status: 503,
      error: "Order requests are temporarily unavailable"
    };
  }

  const cartItems = sanitizeCartItems(input.cartItems);
  const primaryProductId = input.productId || cartItems[0]?.productId || "";
  const draft = {
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    customerEmail: input.customerEmail || "",
    productId: primaryProductId,
    fulfillmentType: input.fulfillmentType,
    status: "new"
  };

  if (input.fulfillmentType === "local_delivery" && input.deliveryAddress !== undefined &&
      (typeof input.deliveryAddress !== "string" || input.deliveryAddress.length > 340 || !/, [1-9][0-9]{5}$/.test(input.deliveryAddress))) return {ok:false,status:400,error:"Complete the delivery address and six-digit pincode."};
  const validation = validatePublicOrderRequestInput({
    ...input,
    ...draft
  });

  if (!validation.valid) {
    return {
      ok: false,
      error: "Validation failed",
      details: validation.errors
    };
  }

  if (input.submissionKey !== undefined && (typeof input.submissionKey !== "string"
      || !/^[a-zA-Z0-9_-]{16,128}$/.test(input.submissionKey))) {
    return { ok: false, status: 400, error: "Invalid inquiry retry key" };
  }
  // Legacy clients without a key retain atomic saves but cannot deduplicate retries.
  const submissionKey = input.submissionKey || crypto.randomUUID();
  const submissionHash = await submissionFingerprint(input);
  const conflict = { ok: false, status: 409, error: "This inquiry retry key was already used for different details. Reload the form before sending a new inquiry." };
  const existing = await getOrderBySubmissionKey(env, submissionKey);
  if (existing) return existing.submission_hash === submissionHash ? publicInquiryResult(existing, true) : conflict;

  const databaseProduct = await getProductBySlug(env, primaryProductId);
  const seedProduct = databaseProduct ? null : findSeedProduct(primaryProductId);
  const selectedProduct = databaseProduct || seedProduct;

  if (!selectedProduct) {
    return {
      ok: false,
      error: "Selected product is invalid"
    };
  }

  const payload = {
    ...draft,
    subject,
    submissionKey,
    submissionHash,
    productId: databaseProduct ? databaseProduct.id : null,
    productSnapshot: databaseProduct ? createDatabaseProductSnapshot(databaseProduct) : createSeedProductSnapshot(seedProduct),
    flavor: input.flavor || "",
    sizeLabel: input.sizeLabel || "",
    servings: input.servings || "",
    eventDate: input.eventDate || "",
    addOn: input.addOn || "",
    deliveryAddress: input.fulfillmentType === "local_delivery" ? input.deliveryAddress : null,
    notes: input.notes || "",
    cartSnapshot: createCartSnapshot(cartItems),
    sourceChannel: "website",
    deliveryStatus: input.fulfillmentType === "local_delivery" ? "delivery_pending" : "not_applicable",
    deliveryEtaStart: null,
    deliveryEtaEnd: null,
    deliveryNote: "",
    deliveryUpdatedAt: null
  };

  const persisted = await createOrderRequest(env, payload);

  if (!persisted?.order) {
    return {
      ok: false,
      status: 503,
      error: "Order requests could not be saved right now"
    };
  }

  if (persisted.order.submission_hash !== submissionHash) return conflict;
  return publicInquiryResult(persisted.order, persisted.replayed);
}

export async function lookupPublicOrderRequest(env, referenceId, phone) {
  if (!hasDatabase(env)) {
    return {
      ok: false,
      status: 503,
      error: "Inquiry lookup is temporarily unavailable"
    };
  }

  const normalizedReferenceId = String(referenceId || "").trim();
  const normalizedPhone = String(phone || "").trim();

  if (!/^\d+$/.test(normalizedReferenceId)) {
    return {
      ok: false,
      status: 400,
      error: "Reference ID must be a valid number"
    };
  }

  if (!isValidPhoneNumber(normalizedPhone)) {
    return {
      ok: false,
      status: 400,
      error: "Phone number must be valid"
    };
  }

  const order = await getAdminOrderById(env, Number(normalizedReferenceId));

  if (!order || normalizePhoneDigits(order.customer_phone) !== normalizePhoneDigits(normalizedPhone)) {
    return {
      ok: false,
      status: 404,
      error: "We could not match that inquiry reference with the phone number provided"
    };
  }

  return {
    ok: true,
    orderRequest: mapPublicLookupOrder(order)
  };
}
