// ============================================
// ML Full - Background Service Worker
// Handles messages from content script (FAB button)
// ============================================

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'openPrintPage') {
    chrome.tabs.create({
      url: chrome.runtime.getURL('print.html'),
    });
  }
});
