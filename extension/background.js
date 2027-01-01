// Background service worker. No network calls, no cookie access, no password
// handling. The popup and content script do the assisted draft work after a
// user click, and the user stops before publish.
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({ flipscoutHelperVersion: '0.1.0' });
});
