const ORDER_CONFIG = {
  spreadsheetProperty: "SPREADSHEET_ID",
  responseOrigin: "https://arsalbbutt467-design.github.io",
  cardBaseUrl: "https://arsalbbutt467-design.github.io/merry-christmas-business/",
  sheetName: "Orders",
  maxPostLength: 30000,
  maxOrdersPerEmailPerWindow: 3,
  rateLimitSeconds: 600
};

const ORDER_HEADERS = [
  "Order ID",
  "Submitted At",
  "Customer Name",
  "Customer Email",
  "Recipient Name",
  "Occasion",
  "Greeting Message",
  "Sender Name",
  "Card Design / Theme",
  "Optional Money Gift (DEMO ONLY)",
  "Gift Note",
  "Payment Status",
  "Order Status",
  "Additional Instructions",
  "Final Card Delivery Link",
  "Submission Key"
];

const GIFT_AMOUNTS = {
  none: "None",
  "500": "$5 (DEMO ONLY)",
  "1000": "$10 (DEMO ONLY)",
  "2000": "$20 (DEMO ONLY)",
  "5000": "$50 (DEMO ONLY)",
  "10000": "$100 (DEMO ONLY)"
};

function doGet() {
  return HtmlService.createHtmlOutput(
    "<!doctype html><html><head><meta charset=\"utf-8\"><title>Evergreen order endpoint</title></head>" +
    "<body><p>Evergreen Greetings order endpoint is available. Submit orders through the website form.</p></body></html>"
  );
}

function setupOrderSheet() {
  const spreadsheet = getOrderSpreadsheet_();
  let sheet = spreadsheet.getSheetByName(ORDER_CONFIG.sheetName);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(ORDER_CONFIG.sheetName);
  }

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, ORDER_HEADERS.length).setValues([ORDER_HEADERS]);
    sheet.getRange(1, 1, 1, ORDER_HEADERS.length).setFontWeight("bold");
    sheet.setFrozenRows(1);
  } else {
    assertOrderHeaders_(sheet);
  }

  return "Orders sheet is ready.";
}

function doPost(event) {
  const parameters = event && event.parameter ? event.parameter : {};
  logOrderDiagnostic_("request-received", {
    hasSubmissionKey: typeof parameters.submission_key === "string" && Boolean(parameters.submission_key),
    hasPostData: Boolean(event && event.postData)
  });
  const response = {
    type: "evergreen-order-result",
    success: false,
    duplicate: false,
    orderId: "",
    deliveryUrl: "",
    submissionKey: typeof parameters.submission_key === "string"
      ? parameters.submission_key.slice(0, 80)
      : "",
    message: "The order could not be saved. Please try again later."
  };

  try {
    if (event && event.postData && Number(event.postData.length) > ORDER_CONFIG.maxPostLength) {
      throw userError_("This order is too long. Please shorten the message or instructions and try again.");
    }

    const order = validateOrder_(parameters);
    response.submissionKey = order.submissionKey;
    logOrderDiagnostic_("request-validated", { hasSubmissionKey: true });

    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const sheet = getOrdersSheet_();
      const existing = findSubmission_(sheet, order.submissionKey);
      if (existing) {
        if (!sameOrder_(existing.values, order)) {
          throw userError_("This submission key was already used with different details. Reload the form and submit again.");
        }
        const existingOrderId = String(existing.values[0] || "");
        if (!/^EG-\d{8}-[A-F0-9-]{36}$/.test(existingOrderId)) {
          throw new Error("The existing order ID could not be verified in the Orders sheet.");
        }

        const existingDeliveryUrl = getOrCreateDeliveryUrl_(sheet, existing, order);
        response.success = true;
        response.duplicate = true;
        response.orderId = existingOrderId;
        response.deliveryUrl = existingDeliveryUrl;
        response.message = "";
        logOrderDiagnostic_("duplicate-verified", {
          orderIdFormatValid: true,
          deliveryUrlValid: true,
          responseWillConfirm: true
        });
        return createResponsePage_(response);
      }

      enforceEmailLimit_(order.customerEmail);

      const now = new Date();
      const timezone = sheet.getParent().getSpreadsheetTimeZone() || Session.getScriptTimeZone();
      const orderId = `EG-${Utilities.formatDate(now, timezone, "yyyyMMdd")}-${Utilities.getUuid().toUpperCase()}`;
      const deliveryUrl = createPersonalizedDeliveryUrl_(order);
      const row = [
        orderId,
        now,
        safeCellValue_(order.customerName),
        safeCellValue_(order.customerEmail),
        safeCellValue_(order.recipientName),
        safeCellValue_(order.occasion),
        safeCellValue_(order.greetingMessage),
        safeCellValue_(order.senderName),
        safeCellValue_(order.cardDesign),
        safeCellValue_(order.giftAmount),
        safeCellValue_(order.giftNote),
        "Not configured / Unpaid",
        "New",
        safeCellValue_(order.additionalInstructions),
        deliveryUrl,
        order.submissionKey
      ];

      sheet.appendRow(row);
      SpreadsheetApp.flush();
      const savedOrder = findSubmission_(sheet, order.submissionKey);
      if (
        !savedOrder ||
        String(savedOrder.values[0]) !== orderId ||
        String(savedOrder.values[14]) !== deliveryUrl
      ) {
        throw new Error("The saved order could not be verified in the Orders sheet.");
      }
      incrementEmailCount_(order.customerEmail);

      response.success = true;
      response.orderId = String(savedOrder.values[0]);
      response.deliveryUrl = String(savedOrder.values[14]);
      response.message = "";
      logOrderDiagnostic_("sheet-save-verified", {
        orderIdFormatValid: /^EG-\d{8}-[A-F0-9-]{36}$/.test(response.orderId),
        deliveryUrlValid: isPersonalizedDeliveryUrl_(response.deliveryUrl, order),
        submissionKeyPresent: Boolean(response.submissionKey)
      });
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    if (error && error.isUserError) {
      response.message = error.message;
    } else {
      console.error("[Evergreen order] request-failed", {
        errorName: error && typeof error.name === "string" ? error.name : "unknown",
        userError: Boolean(error && error.isUserError)
      });
      response.message = "The order could not be saved or confirmed. Please try again later.";
    }
  }

  return createResponsePage_(response);
}

function validateOrder_(parameters) {
  if (typeof parameters.website === "string" && parameters.website.trim()) {
    throw userError_("This submission could not be accepted. Please reload the form and try again.");
  }

  const submissionKey = readText_(parameters, "submission_key", "Submission key", 80);
  if (!/^[A-Za-z0-9-]{20,80}$/.test(submissionKey)) {
    throw userError_("The form session expired. Reload the page and submit your order again.");
  }

  const order = {
    submissionKey: submissionKey,
    customerName: readText_(parameters, "customer_name", "Customer name", 80),
    customerEmail: readText_(parameters, "customer_email", "Email address", 254).toLowerCase(),
    recipientName: readText_(parameters, "recipient_name", "Recipient name", 80),
    occasion: readText_(parameters, "occasion", "Occasion", 20),
    greetingMessage: readText_(parameters, "greeting_message", "Greeting message", 500),
    senderName: readText_(parameters, "sender_name", "Sender name", 80),
    cardDesign: readText_(parameters, "card_design", "Card design", 40),
    giftNote: readOptionalText_(parameters, "gift_note", "Gift note", 180),
    additionalInstructions: readOptionalText_(parameters, "additional_instructions", "Additional instructions", 1000)
  };

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(order.customerEmail)) {
    throw userError_("Enter a valid email address.");
  }
  if (["christmas", "newyear"].indexOf(order.occasion) === -1) {
    throw userError_("Choose Christmas or New Year as the occasion.");
  }
  if ([
    "Evergreen Classic",
    "Golden New Year",
    "Royal Christmas",
    "Minimal Christmas",
    "Cute Christmas",
    "Romantic Christmas",
    "Winter Watercolor",
    "New Year Luxury"
  ].indexOf(order.cardDesign) === -1) {
    throw userError_("Choose one of the available card designs.");
  }

  const giftChoice = readText_(parameters, "gift_amount", "Money gift selection", 10);
  if (!Object.prototype.hasOwnProperty.call(GIFT_AMOUNTS, giftChoice)) {
    throw userError_("Choose a listed money-gift option.");
  }
  order.giftAmount = GIFT_AMOUNTS[giftChoice];

  return order;
}

function readText_(parameters, key, label, maxLength) {
  const value = typeof parameters[key] === "string"
    ? normalizeText_(parameters[key])
    : "";
  if (!value) {
    throw userError_(label + " is required.");
  }
  if (value.length > maxLength) {
    throw userError_(label + " must be " + maxLength + " characters or fewer.");
  }
  return value;
}

function readOptionalText_(parameters, key, label, maxLength) {
  const value = typeof parameters[key] === "string"
    ? normalizeText_(parameters[key])
    : "";
  if (value.length > maxLength) {
    throw userError_(label + " must be " + maxLength + " characters or fewer.");
  }
  return value;
}

function normalizeText_(value) {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
}

function safeCellValue_(value) {
  return /^[\s]*[=+\-@]/.test(value) ? "'" + value : value;
}

function sameOrder_(existingRow, order) {
  const savedFields = [
    existingRow[2],
    existingRow[3],
    existingRow[4],
    existingRow[5],
    existingRow[6],
    existingRow[7],
    existingRow[8],
    existingRow[9],
    existingRow[10],
    existingRow[13]
  ];
  const submittedFields = [
    order.customerName,
    order.customerEmail,
    order.recipientName,
    order.occasion,
    order.greetingMessage,
    order.senderName,
    order.cardDesign,
    order.giftAmount,
    order.giftNote,
    order.additionalInstructions
  ].map(safeCellValue_);

  return JSON.stringify(savedFields) === JSON.stringify(submittedFields);
}

function findSubmission_(sheet, submissionKey) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return null;
  }

  const match = sheet
    .getRange(2, ORDER_HEADERS.length, lastRow - 1, 1)
    .createTextFinder(submissionKey)
    .matchEntireCell(true)
    .findNext();
  return match
    ? { rowNumber: match.getRow(), values: sheet.getRange(match.getRow(), 1, 1, ORDER_HEADERS.length).getValues()[0] }
    : null;
}

function createPersonalizedDeliveryUrl_(order) {
  return personalizedDeliveryUrlPrefix_(order) + Utilities.getUuid();
}

function getOrCreateDeliveryUrl_(sheet, existing, order) {
  const savedUrl = String(existing.values[14] || "");
  if (savedUrl) {
    if (!isPersonalizedDeliveryUrl_(savedUrl, order)) {
      throw new Error("The existing personalized delivery link could not be verified.");
    }
    return savedUrl;
  }

  const deliveryUrl = createPersonalizedDeliveryUrl_(order);
  sheet.getRange(existing.rowNumber, 15).setValue(deliveryUrl);
  SpreadsheetApp.flush();
  const verifiedOrder = findSubmission_(sheet, order.submissionKey);
  if (
    !verifiedOrder ||
    String(verifiedOrder.values[0]) !== String(existing.values[0]) ||
    String(verifiedOrder.values[14]) !== deliveryUrl
  ) {
    throw new Error("The personalized delivery link could not be verified in the Orders sheet.");
  }
  return deliveryUrl;
}

function personalizedDeliveryUrlPrefix_(order) {
  return ORDER_CONFIG.cardBaseUrl +
    "?name=" + encodeURIComponent(order.recipientName) +
    "&message=" + encodeURIComponent(order.greetingMessage) +
    "&from=" + encodeURIComponent(order.senderName) +
    "&theme=" + encodeURIComponent(order.occasion) +
    "&design=" + encodeURIComponent(order.cardDesign) +
    "&card=";
}

function isPersonalizedDeliveryUrl_(url, order) {
  if (typeof url !== "string") {
    return false;
  }
  const prefix = personalizedDeliveryUrlPrefix_(order);
  return url.indexOf(prefix) === 0 &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(url.slice(prefix.length));
}

function enforceEmailLimit_(email) {
  const key = emailCacheKey_(email);
  const cache = CacheService.getScriptCache();
  const currentCount = Number(cache.get(key) || 0);
  if (currentCount >= ORDER_CONFIG.maxOrdersPerEmailPerWindow) {
    throw userError_("Too many recent orders were submitted from this email address. Please wait 10 minutes and try again.");
  }
}

function incrementEmailCount_(email) {
  const key = emailCacheKey_(email);
  const cache = CacheService.getScriptCache();
  const currentCount = Number(cache.get(key) || 0);
  cache.put(key, String(currentCount + 1), ORDER_CONFIG.rateLimitSeconds);
}

function emailCacheKey_(email) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    email.toLowerCase(),
    Utilities.Charset.UTF_8
  );
  return "order-email-" + Utilities.base64EncodeWebSafe(digest).replace(/=+$/, "");
}

function getOrderSpreadsheet_() {
  const spreadsheetId = PropertiesService.getScriptProperties().getProperty(ORDER_CONFIG.spreadsheetProperty);
  if (!spreadsheetId) {
    throw new Error("Set the SPREADSHEET_ID script property before using the order endpoint.");
  }
  return SpreadsheetApp.openById(spreadsheetId);
}

function getOrdersSheet_() {
  const spreadsheet = getOrderSpreadsheet_();
  const sheet = spreadsheet.getSheetByName(ORDER_CONFIG.sheetName);
  if (!sheet) {
    throw new Error("Orders sheet is missing. Run setupOrderSheet() before deployment.");
  }
  assertOrderHeaders_(sheet);
  return sheet;
}

function assertOrderHeaders_(sheet) {
  const headers = sheet.getRange(1, 1, 1, ORDER_HEADERS.length).getValues()[0];
  if (JSON.stringify(headers) !== JSON.stringify(ORDER_HEADERS)) {
    throw new Error("Orders sheet headers do not match the expected schema. Do not rename or reorder them.");
  }
}

function userError_(message) {
  const error = new Error(message);
  error.isUserError = true;
  return error;
}

function createResponsePage_(response) {
  logOrderDiagnostic_("response-page-created", {
    success: response.success === true,
    duplicate: response.duplicate === true,
    submissionKeyPresent: typeof response.submissionKey === "string" && Boolean(response.submissionKey),
    orderIdFormatValid: typeof response.orderId === "string" && /^EG-\d{8}-[A-F0-9-]{36}$/.test(response.orderId),
    deliveryUrlPresent: typeof response.deliveryUrl === "string" && Boolean(response.deliveryUrl),
    deliveryUrlOnCardSite: typeof response.deliveryUrl === "string" &&
      response.deliveryUrl.indexOf(ORDER_CONFIG.cardBaseUrl) === 0
  });
  const json = JSON.stringify(response)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  const html = "<!doctype html><html><head><meta charset=\"utf-8\"><title>Order response</title></head>" +
    "<body><script type=\"application/json\" id=\"order-response\">" + json + "</script>" +
    "<script>window.top.postMessage(JSON.parse(document.getElementById(\"order-response\").textContent), " +
    JSON.stringify(ORDER_CONFIG.responseOrigin) + ");</script></body></html>";
  return HtmlService.createHtmlOutput(html)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function logOrderDiagnostic_(stage, details) {
  console.info("[Evergreen order] " + stage + " " + JSON.stringify(details));
}
