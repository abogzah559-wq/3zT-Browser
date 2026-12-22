'use strict';
/* addresses the way history, bookmarks and site icons compare them */
const normUrl = u => { try { const x = new URL(u); return x.origin + x.pathname.replace(/\/$/, '') + x.search; } catch (e) { return u; } };
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
module.exports = { normUrl, hostOf };
