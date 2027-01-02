'use strict';
/* addresses the way history, bookmarks and site icons compare them */
// (Node knows no origin for chrome:// and for extensions' pages: they would all be the same)
const normUrl = u => { try { const x = new URL(u); return (x.origin === 'null' ? x.protocol + '//' + x.host : x.origin) + x.pathname.replace(/\/$/, '') + x.search; } catch (e) { return u; } };
const hashOf = u => { try { return new URL(u).hash; } catch (e) { return ''; } };
const hostname = u => { try { return new URL(u).hostname; } catch (e) { return ''; } }, hostOf = u => hostname(u).replace(/^www\./, '');   // (whole for what decides about a site: www.gov.uk is one of its own)
const isWeb = u => /^https?:/i.test(u);
module.exports = { normUrl, hashOf, hostname, hostOf, isWeb };
