// Clicking the toolbar button shows/hides the jog wheel in the current tab.
chrome.action.onClicked.addListener((tab) => {
  // Fails harmlessly on tabs without the content script (non-YouTube pages).
  chrome.tabs.sendMessage(tab.id, 'toggle').catch(() => {});
});

// The content script reports whether the panel is showing; reflect it as a badge on the
// toolbar button for that tab. Other tabs keep the default (no badge).
chrome.runtime.onMessage.addListener((msg, sender) => {
  const tabId = sender.tab?.id;
  if (tabId == null || typeof msg?.visible !== 'boolean') return;
  chrome.action.setBadgeText({ tabId, text: msg.visible ? 'ON' : 'OFF' });
  chrome.action.setBadgeBackgroundColor({ tabId, color: msg.visible ? '#1e8e3e' : '#5f6368' });
  chrome.action.setBadgeTextColor?.({ tabId, color: '#ffffff' });
  chrome.action.setTitle({
    tabId,
    title: `Jog wheel is ${msg.visible ? 'on' : 'off'}: click to ${msg.visible ? 'hide' : 'show'} (Option+J)`,
  });
});
