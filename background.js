// ============================================
// ML Full - Background Service Worker
// Handles messages from content script (FAB button)
// and fetches data from external APIs.
// ============================================

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'openPrintPage') {
    chrome.tabs.create({
      url: chrome.runtime.getURL('print.html'),
    });
  }

  // Fetch master account nickname from ML public API.
  // This runs in the background service worker to avoid
  // CORS issues that content scripts face.
  if (message.action === 'fetchUserNickname' && message.userId) {
    fetch(`https://api.mercadolibre.com/users/${message.userId}`)
      .then(res => {
        if (!res.ok) throw new Error('API status ' + res.status);
        return res.json();
      })
      .then(data => {
        sendResponse({ nickname: data.nickname || '' });
      })
      .catch(err => {
        console.error('[ML Full BG] Failed to fetch nickname:', err);
        sendResponse({ nickname: '' });
      });
    return true; // Keep channel open for async response
  }
});
