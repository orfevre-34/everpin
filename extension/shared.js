// background.js と popup.js の両方で使う定義。
const DEFAULTS = { resetOnStartup: true, activateOnClose: true };
const tabUrl = (tab) => tab.pendingUrl || tab.url || '';
const canRegister = (url) =>
  /^(https?|file|chrome|chrome-extension):/.test(url) && !/^chrome:\/\/(newtab|new-tab-page)/.test(url);
const TONES = 6; // popup.css の data-tone の数
