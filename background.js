chrome.runtime.onInstalled.addListener(async () => {
  const { enabled } = await chrome.storage.sync.get({ enabled: true });
  if (typeof enabled !== "boolean") {
    await chrome.storage.sync.set({ enabled: true });
  }
});
