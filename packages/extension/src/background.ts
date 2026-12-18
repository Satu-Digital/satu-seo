// Open the side panel when the toolbar icon is clicked. Set on every service worker start
// (not only onInstalled) so the behavior is in place before the first click.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((error: unknown) => console.error(error));
