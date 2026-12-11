export const RENDERED_TEXT_MAX_CHARS = 60_000;
export const RENDERED_LINKS_MAX = 300;
export const RENDERED_CONTROLS_MAX = 40;
const CONTROL_LABEL_MAX_CHARS = 60;
export const PRESS_SETTLE_DELAY_MS = 600;
const SETTLE_POLL_MS = 400;
const SETTLE_STABLE_POLLS = 3;
const SETTLE_MAX_MS = 7000;

export const buildPageExtractorJs = (nonce: number): string => `
(function () {
  if (window.__pmExtractorRan === ${nonce}) return;
  window.__pmExtractorRan = ${nonce};
  var started = Date.now();
  var lastLength = -1;
  var stable = 0;
  function rootNode() {
    return document.querySelector('main, [role="main"], article') || document.body;
  }
  function textOf(node) {
    return (node && (node.innerText || node.textContent) || '').replace(/\\n{3,}/g, '\\n\\n').trim();
  }
  function linkText(a) {
    var label = textOf(a) || a.getAttribute('aria-label') || a.getAttribute('title') || '';
    return label.replace(/\\s+/g, ' ').trim().slice(0, 120);
  }
  function collect() {
    var seen = {};
    var links = [];
    var anchors = document.querySelectorAll('a[href]');
    for (var i = 0; i < anchors.length && links.length < ${RENDERED_LINKS_MAX}; i++) {
      var href = anchors[i].href;
      if (!/^https?:/i.test(href) || seen[href]) continue;
      var text = linkText(anchors[i]);
      if (!text) continue;
      seen[href] = true;
      links.push({ url: href, text: text });
    }
    var controls = [];
    var pressable = document.querySelectorAll('button, [role="button"], [role="tab"], summary, [aria-expanded], a[href^="#"], a:not([href])');
    for (var j = 0; j < pressable.length && controls.length < ${RENDERED_CONTROLS_MAX}; j++) {
      var control = pressable[j];
      var box = control.getBoundingClientRect();
      if (box.width < 1 || box.height < 1 || control.disabled) continue;
      var label = (control.innerText || control.getAttribute('aria-label') || control.getAttribute('title') || '').replace(/\s+/g, ' ').trim();
      if (label.length < 2) continue;
      control.setAttribute('data-pm-press', String(controls.length + 1));
      controls.push({ index: controls.length + 1, label: label.slice(0, ${CONTROL_LABEL_MAX_CHARS}) });
    }
    var main = textOf(rootNode());
    var body = textOf(document.body);
    var text = main.length * 3 < body.length ? body : main;
    window.ReactNativeWebView.postMessage(JSON.stringify({
      type: 'page-render',
      nonce: ${nonce},
      url: location.href,
      title: document.title || '',
      text: text.slice(0, ${RENDERED_TEXT_MAX_CHARS}),
      links: links,
      controls: controls
    }));
  }
  function poll() {
    var length = textOf(document.body).length;
    stable = length === lastLength && length > 0 ? stable + 1 : 0;
    lastLength = length;
    if (stable >= ${SETTLE_STABLE_POLLS} || Date.now() - started > ${SETTLE_MAX_MS}) {
      collect();
      return;
    }
    setTimeout(poll, ${SETTLE_POLL_MS});
  }
  poll();
})();
true;
`;

export const buildPressJs = (index: number, nonce: number): string => `
(function () {
  var target = document.querySelector('[data-pm-press="${index}"]');
  if (target) {
    try { target.scrollIntoView({ block: 'center' }); } catch (e) {}
    target.click();
  }
  setTimeout(function () {
    window.__pmExtractorRan = 0;
    ${buildPageExtractorJs(nonce).replace(/\ntrue;\n$/, '')}
  }, ${PRESS_SETTLE_DELAY_MS});
})();
true;
`;
