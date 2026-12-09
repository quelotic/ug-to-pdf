importScripts('extract.js');

const UG_TAB_URL = /^https:\/\/tabs\.ultimate-guitar\.com\/tab\//;

// The toolbar button is greyed out everywhere except Ultimate Guitar song pages.
function setUpButtonRules() {
  chrome.action.disable();
  chrome.declarativeContent.onPageChanged.removeRules(undefined, () => {
    chrome.declarativeContent.onPageChanged.addRules([{
      conditions: [new chrome.declarativeContent.PageStateMatcher({
        pageUrl: { schemes: ['https'], hostEquals: 'tabs.ultimate-guitar.com', pathPrefix: '/tab/' }
      })],
      actions: [new chrome.declarativeContent.ShowAction()]
    }]);
  });
}
chrome.runtime.onInstalled.addListener(setUpButtonRules);
chrome.runtime.onStartup.addListener(setUpButtonRules);

async function openPreview(payload) {
  const key = 'song_' + Date.now();
  await chrome.storage.session.set({ [key]: payload });
  await chrome.tabs.create({ url: chrome.runtime.getURL('preview.html?key=' + key) });
}

chrome.action.onClicked.addListener(async (tab) => {
  // Not a song page (another site, or the preview itself): do nothing.
  if (!tab.url || !UG_TAB_URL.test(tab.url)) return;
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: ugExtract
    });
    await openPreview(res && res.result ? res.result : { error: 'The page did not return any song data.' });
  } catch (e) {
    await openPreview({ error: 'Could not read the page: ' + e.message });
  }
});
