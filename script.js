
(() => {
  "use strict";

  const defaults = {
    name: "Emma",
    message: "May your Christmas be filled with love, joy, and beautiful memories.",
    from: "Arsal",
    theme: "christmas"
  };
  const params = new URLSearchParams(window.location.search);
  const allowedThemes = ["christmas", "newyear"];
  const snowContainer = document.getElementById("snow");
  const card = document.getElementById("greeting-card");
  const editorPanel = document.getElementById("editor-panel");
  const form = document.getElementById("card-form");
  const nameInput = document.getElementById("name-input");
  const messageInput = document.getElementById("message-input");
  const fromInput = document.getElementById("from-input");
  const themeInput = document.getElementById("theme-input");
  const shareLink = document.getElementById("share-link");
  const copyStatus = document.getElementById("copy-status");
  const previewStatus = document.getElementById("preview-status");
  const giftEnabledInput = document.getElementById("gift-enabled");
  const giftFields = document.getElementById("gift-fields");
  const giftAmountSelect = document.getElementById("gift-amount-select");
  const customAmountField = document.getElementById("custom-amount-field");
  const customAmountInput = document.getElementById("custom-amount-input");
  const giftNoteInput = document.getElementById("gift-note-input");
  const demoPaymentStateInput = document.getElementById("demo-payment-state");
  const giftValidation = document.getElementById("gift-validation");
  const giftOffer = document.getElementById("gift-offer");
  const dialog = document.getElementById("gift-dialog");
  const claimButton = document.getElementById("claim-gift-button");
  const allowedAmounts = [500, 1000, 2000, 5000, 10000];
  const allowedDemoStates = ["pending", "paid", "failed", "claimed"];
  const demoGiftStoragePrefix = "evergreen-demo-gift-v1:";
  const editorMode = params.get("editor") === "1";
  let currentValues = null;
  let activeDemoGiftId = params.get("gift");

  function getParameter(key, fallback) {
    const value = params.get(key);
    return value && value.trim() ? value : fallback;
  }

  function getTheme(value) {
    const theme = (value || "").toLowerCase();
    return allowedThemes.includes(theme) ? theme : defaults.theme;
  }

  function formatMoney(cents) {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: "USD"
    }).format(cents / 100);
  }

  function createDemoGiftId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }

    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  }

  function readDemoGift(id) {
    if (!id) {
      return null;
    }

    try {
      const saved = window.localStorage.getItem(`${demoGiftStoragePrefix}${id}`);
      if (!saved) {
        return null;
      }

      const gift = JSON.parse(saved);
      if (
        !gift ||
        gift.id !== id ||
        gift.enabled !== true ||
        !Number.isInteger(gift.amountCents) ||
        gift.amountCents < 100 ||
        gift.amountCents > 50000 ||
        typeof gift.sender !== "string" ||
        gift.sender.length > 60 ||
        typeof gift.note !== "string" ||
        gift.note.length > 180 ||
        !allowedDemoStates.includes(gift.status)
      ) {
        return null;
      }

      return gift;
    } catch (error) {
      return null;
    }
  }

  function saveDemoGift(gift) {
    try {
      window.localStorage.setItem(`${demoGiftStoragePrefix}${gift.id}`, JSON.stringify(gift));
      return true;
    } catch (error) {
      giftValidation.textContent = "This browser could not save the demo gift. Check browser storage settings and try again.";
      return false;
    }
  }

  function getFormValues() {
    let amountCents = 2000;
    let amountError = "";
    if (giftAmountSelect.value === "custom") {
      const amountText = customAmountInput.value.trim();
      const amount = Number(amountText);
      if (!/^\d+(\.\d{1,2})?$/.test(amountText) || !Number.isFinite(amount) || amount < 1 || amount > 500) {
        amountError = "Custom gifts must be between $1.00 and $500.00, with up to two decimal places.";
      } else {
        amountCents = Math.round(amount * 100);
      }
    } else {
      amountCents = Number(giftAmountSelect.value);
      if (!allowedAmounts.includes(amountCents)) {
        amountError = "Choose one of the listed gift amounts or enter a valid custom amount.";
      }
    }
    if (giftEnabledInput.checked && giftNoteInput.value.trim().length > 180) {
      amountError = "Gift notes must be 180 characters or fewer.";
    }

    return {
      name: nameInput.value.trim() || defaults.name,
      message: messageInput.value.trim() || defaults.message,
      from: fromInput.value.trim() || defaults.from,
      theme: getTheme(themeInput.value),
      gift: {
        enabled: giftEnabledInput.checked,
        amountCents,
        amountError,
        note: giftNoteInput.value.trim(),
        status: ["pending", "paid", "failed"].includes(demoPaymentStateInput.value)
          ? demoPaymentStateInput.value
          : "pending"
      }
    };
  }

  function renderCard(values) {
    const newYear = values.theme === "newyear";
    document.getElementById("recipient").textContent = values.name;
    document.getElementById("message").textContent = values.message;
    document.getElementById("sender").textContent = values.from;
    document.getElementById("card-title").textContent = newYear ? "Happy New Year" : "Merry Christmas";
    document.getElementById("season-label").textContent = newYear
      ? "HERE'S TO A BRIGHTER YEAR AHEAD"
      : "THE MOST WONDERFUL TIME OF YEAR";
    card.dataset.theme = values.theme;
    document.body.classList.toggle("theme-newyear", newYear);
    document.title = newYear
      ? "A Happy New Year Greeting Made for You"
      : "A Christmas Greeting Made for You";

    const gift = values.gift;
    giftOffer.hidden = !gift || !gift.enabled;
    if (gift && gift.enabled) {
      document.getElementById("gift-offer-amount").textContent = gift.unavailable
        ? "Demo gift details unavailable"
        : formatMoney(gift.amountCents);
      document.getElementById("gift-offer-state").textContent = gift.unavailable
        ? "Open this demo link in the browser where its sender created it."
        : `${gift.status.toUpperCase()} · DEMO`;
    }
  }

  function createShareUrl(values) {
    const url = new URL(window.location.href);
    url.search = "";
    url.searchParams.set("name", values.name);
    url.searchParams.set("message", values.message);
    url.searchParams.set("from", values.from);
    url.searchParams.set("theme", values.theme);
    if (values.gift && values.gift.enabled && values.gift.id) {
      url.searchParams.set("gift", values.gift.id);
    }
    return url.href;
  }

  function updatePreview() {
    const values = getFormValues();

    giftFields.hidden = !values.gift.enabled;
    customAmountField.hidden = giftAmountSelect.value !== "custom";
    giftValidation.textContent = "";
    const copyButton = document.getElementById("copy-button");

    if (values.gift.enabled && values.gift.amountError) {
      giftValidation.textContent = values.gift.amountError;
      copyButton.disabled = true;
      values.gift.enabled = false;
      values.gift.amountError = "";
      renderCard(values);
      shareLink.value = createShareUrl(values);
      copyStatus.textContent = "";
      return false;
    }

    copyButton.disabled = false;
    let canPreview = true;
    if (values.gift.enabled) {
      if (!activeDemoGiftId || !readDemoGift(activeDemoGiftId)) {
        activeDemoGiftId = createDemoGiftId();
      }
      const previousGift = readDemoGift(activeDemoGiftId);
      values.gift.id = activeDemoGiftId;
      values.gift.sender = values.from;
      if (previousGift && previousGift.status === "claimed") {
        values.gift.status = "claimed";
      }
      if (!saveDemoGift({
        id: activeDemoGiftId,
        enabled: true,
        amountCents: values.gift.amountCents,
        sender: values.from,
        note: values.gift.note,
        status: values.gift.status
      })) {
        values.gift.unavailable = true;
        values.gift.id = "";
        copyButton.disabled = true;
        canPreview = false;
      }
    } else {
      if (activeDemoGiftId) {
        try {
          window.localStorage.removeItem(`${demoGiftStoragePrefix}${activeDemoGiftId}`);
        } catch (error) {
          giftValidation.textContent = "This browser could not clear the demo gift. Check browser storage settings.";
        }
      }
      activeDemoGiftId = null;
    }

    renderCard(values);
    shareLink.value = createShareUrl(values);
    copyStatus.textContent = "";
    currentValues = values;
    return canPreview;
  }

  function showGiftDialog(gift) {
    const unavailable = !gift || gift.enabled !== true;
    document.getElementById("dialog-gift-amount").textContent = unavailable
      ? "Demo gift details unavailable"
      : formatMoney(gift.amountCents);
    document.getElementById("dialog-sender").textContent = unavailable
      ? "This demo gift is stored only in its creator's browser."
      : `With love, ${gift.sender}`;
    document.getElementById("dialog-note").hidden = unavailable || !gift.note;
    document.getElementById("dialog-note-text").textContent = unavailable ? "" : gift.note;

    const stateMessages = {
      pending: "Pending (DEMO): this gift has not been simulated as paid.",
      paid: "Paid (DEMO simulation): no real payment was processed.",
      claimed: "Claimed (DEMO): this gift was already claimed in this browser.",
      failed: "Failed (DEMO simulation): no payment or transfer occurred."
    };
    document.getElementById("dialog-gift-state").textContent = unavailable
      ? "Demo details are available only in the browser where this card was created. Real shared gifts require the configured backend."
      : stateMessages[gift.status];
    claimButton.disabled = unavailable || gift.status !== "paid";
    claimButton.textContent = gift && gift.status === "claimed" ? "Already claimed (DEMO)" : "Claim demo gift";
    dialog.showModal();
  }

  function claimDemoGift() {
    const gift = readDemoGift(activeDemoGiftId);
    if (!gift) {
      showGiftDialog(null);
      return;
    }

    if (gift.status !== "paid") {
      showGiftDialog(gift);
      return;
    }

    gift.status = "claimed";
    if (!saveDemoGift(gift)) {
      document.getElementById("dialog-gift-state").textContent =
        "The demo claim could not be saved in this browser. No payout was made.";
      return;
    }

    currentValues = { ...currentValues, gift };
    renderCard(currentValues);
    showGiftDialog(gift);
  }

  async function copyShareLink() {
    copyStatus.textContent = "";
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(shareLink.value);
        copyStatus.textContent = "Link copied. Ready to share!";
        return;
      }
    } catch (error) {
      // Try the local-file-compatible copy method below.
    }

    shareLink.focus();
    shareLink.select();
    shareLink.setSelectionRange(0, shareLink.value.length);
    const copied = document.execCommand("copy");
    copyStatus.textContent = copied
      ? "Link copied. Ready to share!"
      : "Couldn't copy automatically. Select and copy the link above.";
  }

  const requestedDemoGiftId = activeDemoGiftId;
  const initialDemoGift = readDemoGift(requestedDemoGiftId);
  if (editorMode && !initialDemoGift) {
    activeDemoGiftId = null;
  }

  currentValues = {
    name: getParameter("name", defaults.name),
    message: getParameter("message", defaults.message),
    from: getParameter("from", defaults.from),
    theme: getTheme(params.get("theme")),
    gift: initialDemoGift || (!editorMode && requestedDemoGiftId
      ? { enabled: true, unavailable: true, status: "pending" }
      : null)
  };

  renderCard(currentValues);

  if (editorMode) {
    editorPanel.hidden = false;
    document.getElementById("editor-link").hidden = true;
    nameInput.value = currentValues.name;
    messageInput.value = currentValues.message;
    fromInput.value = currentValues.from;
    themeInput.value = currentValues.theme;
    if (initialDemoGift) {
      giftEnabledInput.checked = true;
      giftFields.hidden = false;
      giftNoteInput.value = initialDemoGift.note;
      if (allowedAmounts.includes(initialDemoGift.amountCents)) {
        giftAmountSelect.value = String(initialDemoGift.amountCents);
      } else {
        giftAmountSelect.value = "custom";
        customAmountInput.value = (initialDemoGift.amountCents / 100).toFixed(2);
        customAmountField.hidden = false;
      }
      demoPaymentStateInput.value = initialDemoGift.status === "claimed"
        ? "paid"
        : initialDemoGift.status;
    }
    shareLink.value = createShareUrl(currentValues);
  } else {
    const editorUrl = new URL(window.location.href);
    editorUrl.searchParams.set("editor", "1");
    document.getElementById("editor-link").href = editorUrl.href;
  }

  const backUrl = new URL(window.location.href);
  backUrl.searchParams.delete("editor");
  document.getElementById("back-link").href = backUrl.href;

  if (editorMode) {
    function handleLivePreview() {
      previewStatus.textContent = "";
      updatePreview();
    }

    form.addEventListener("input", handleLivePreview);
    form.addEventListener("change", handleLivePreview);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      previewStatus.textContent = updatePreview() ? "Greeting preview updated." : "";
    });
    form.addEventListener("reset", (event) => {
      event.preventDefault();
      nameInput.value = defaults.name;
      messageInput.value = defaults.message;
      fromInput.value = defaults.from;
      themeInput.value = defaults.theme;
      giftEnabledInput.checked = false;
      giftFields.hidden = true;
      giftAmountSelect.value = "2000";
      customAmountInput.value = "";
      customAmountField.hidden = true;
      giftNoteInput.value = "";
      demoPaymentStateInput.value = "pending";
      updatePreview();
      previewStatus.textContent = "";
    });
    document.getElementById("copy-button").addEventListener("click", copyShareLink);
  }

  document.getElementById("receive-gift-button").addEventListener("click", () => {
    showGiftDialog(readDemoGift(activeDemoGiftId));
  });
  document.getElementById("close-gift-dialog").addEventListener("click", () => {
    dialog.close();
  });
  claimButton.addEventListener("click", claimDemoGift);

  if (snowContainer && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    for (let index = 0; index < 42; index += 1) {
      const flake = document.createElement("span");
      flake.className = "flake";
      flake.textContent = "❄";
      flake.style.left = `${Math.random() * 100}%`;
      flake.style.animationDuration = `${Math.random() * 7 + 7}s`;
      flake.style.animationDelay = `${Math.random() * -12}s`;
      flake.style.fontSize = `${Math.random() * 8 + 7}px`;
      snowContainer.appendChild(flake);
    }
  }
})();
