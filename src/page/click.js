/* a download link made and clicked by a script (never added to the page): its name is told to the preload script beside it */
(function () {
  const orig = HTMLAnchorElement.prototype.click;
  Object.defineProperty(HTMLAnchorElement.prototype, 'click', { configurable: true, writable: true, value: function click() {
    try { if (this.hasAttribute('download')) document.dispatchEvent(new CustomEvent('__3zt_dl', { detail: JSON.stringify({ href: this.href, name: this.getAttribute('download') }) })); } catch (e) {}
    return orig.apply(this, arguments);
  } });
})
