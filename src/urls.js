'use strict';
/* addresses the way history, bookmarks and site icons compare them */
// (Node knows no origin for chrome:// and for extensions' pages: they would all be the same)
const normUrl = u => { try { const x = new URL(u); return (x.origin === 'null' ? x.protocol + '//' + x.host : x.origin) + x.pathname.replace(/\/$/, '') + x.search; } catch (e) { return u; } };
const hashOf = u => { try { return new URL(u).hash; } catch (e) { return ''; } };
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
module.exports = { normUrl, hashOf, hostOf };
