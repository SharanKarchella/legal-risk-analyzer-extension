// MV3 service worker — kept minimal; all logic lives in popup.js.
chrome.runtime.onInstalled.addListener(() => {
  console.log("Legal Risk Analyser installed.");
});
