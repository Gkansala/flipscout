// Clean room assisted helper. It fills obvious fields after a user click in
// the popup, shows a checklist, and stops before publish. It never reads or
// stores a password, cookie, token, or payment detail.
(function () {
  function firstField(selectors) {
    for (const selector of selectors) {
      const el = document.querySelector(selector);
      if (el && el.offsetParent !== null) return el;
    }
    return null;
  }
  function setValue(el, value) {
    if (!el || value == null || value === '') return false;
    el.focus();
    if ('value' in el) el.value = String(value);
    else el.textContent = String(value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  function showChecklist(packet, filled) {
    document.getElementById('flipscout-helper')?.remove();
    const box = document.createElement('section');
    box.id = 'flipscout-helper';
    box.setAttribute('aria-label', 'FlipScout draft checklist');
    box.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;background:#111;color:#fff;padding:14px;border-radius:14px;max-width:320px;font:14px system-ui,sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.35)';
    const item = packet.item || {};
    box.innerHTML = '<strong>FlipScout draft checklist</strong><ul style="margin:8px 0;padding-left:18px">' +
      '<li>Filled: ' + filled.join(', ') + '</li>' +
      '<li>Photos: add up to the channel limit from the packet</li>' +
      '<li>Category, condition, shipping: verify by hand</li>' +
      '<li>Duplicate check: search your listings first</li>' +
      '<li>Stop before publish and review</li></ul>' +
      '<div>' + String(item.name || 'FlipScout item').replace(/[<>&]/g, '') + '</div>' +
      '<button type="button" id="flipscout-helper-close" style="margin-top:10px">Close</button>';
    document.body.appendChild(box);
    document.getElementById('flipscout-helper-close').addEventListener('click', () => box.remove());
  }
  chrome.runtime.onMessage.addListener((message) => {
    if (!message || message.type !== 'flipscout-fill-draft') return;
    const packet = message.packet || {};
    const item = packet.item || {};
    const listing = packet.platformListings ? Object.values(packet.platformListings)[0] || {} : {};
    const filled = [];
    if (setValue(firstField(['input[name*="title" i]','input[placeholder*="title" i]','input[aria-label*="title" i]']), item.name)) filled.push('title');
    if (setValue(firstField(['textarea[name*="description" i]','textarea[placeholder*="description" i]','textarea[aria-label*="description" i]']), listing.copy || item.description)) filled.push('description');
    if (setValue(firstField(['input[name*="price" i]','input[placeholder*="price" i]','input[aria-label*="price" i]']), listing.price || item.askPrice)) filled.push('price');
    showChecklist(packet, filled.length ? filled : ['nothing obvious']);
  });
})();
