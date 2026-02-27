"use strict";

const checkbox = document.getElementById("enabled");
const status = document.getElementById("status");

function setStatus(message) {
  status.textContent = message;
  setTimeout(() => {
    if (status.textContent === message) {
      status.textContent = "";
    }
  }, 1200);
}

async function load() {
  const { enabled } = await chrome.storage.sync.get({ enabled: true });
  checkbox.checked = Boolean(enabled);
}

checkbox.addEventListener("change", async () => {
  await chrome.storage.sync.set({ enabled: checkbox.checked });
  setStatus("保存しました");
});

load();
