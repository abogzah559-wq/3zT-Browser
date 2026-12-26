// What is typed in the address bar: an address, or words to search for (src/address.js).
//   node tests/addresses.mjs
import { createRequire } from 'node:module';
import { ok, report } from './lib/report.mjs';
const { addressOf, search } = createRequire(import.meta.url)('../src/address.js');

const same = (text, want) => { const got = addressOf(text); ok(`"${text}" ${want ? 'is ' + want : 'is searched for'}`, got === want, String(got)); };
for (const t of ['about: me', 'file: how to open', 'https: what is it', 'node.js', 'vue.js tutorial', '3.14', 'v1.2', '1.2.3', 'readme.txt', 'weather', 'قهوة', 'what is a.b', 'me@mail.com', '10:30', 'c++', 'and/or', 'a.b', '', 'error: file not found', 'site:example.com', '..', 'e.g.']) same(t, null);
same('example.com', 'https://example.com'); same(' www.bbc.co.uk/news ', 'https://www.bbc.co.uk/news'); same('example.com:8443/x', 'https://example.com:8443/x'); same('my-site.github.io', 'https://my-site.github.io');
same('example.com?q=1', 'https://example.com?q=1'); same('example.com#top', 'https://example.com#top'); same('node.js/', 'https://node.js/');
same('موقع.مصر', 'https://موقع.مصر'); same('münchen.de', 'https://münchen.de'); same('ar.wikipedia.org/wiki/قهوة', 'https://ar.wikipedia.org/wiki/قهوة');
same('localhost', 'http://localhost'); same('localhost:3000/a', 'http://localhost:3000/a'); same('server:8080', 'http://server:8080'); same('nas:5000/files', 'http://nas:5000/files'); same('router.lan', 'http://router.lan'); same('printer.local', 'http://printer.local');
same('192.168.1.1', 'http://192.168.1.1'); same('192.168.1.1:8080/x', 'http://192.168.1.1:8080/x'); same('[::1]:80', 'http://[::1]:80'); same('[fe80::1]/x', 'http://[fe80::1]/x');
same('C:\\Users\\me\\my page.html', 'file:///C:/Users/me/my%20page.html'); same('"D:/a.pdf"', 'file:///D:/a.pdf'); same('\\\\nas\\films\\a.mp4', 'file://nas/films/a.mp4');
for (const t of ['https://a.b/c', 'file:///C:/a.html', 'about:blank', 'view-source:https://a.b', 'chrome-extension://abc/p.html']) same(t, t);
ok('words are searched for as they are', search('node.js & co') === 'https://www.google.com/search?q=node.js%20%26%20co', search('node.js & co'));
process.exit(report('addresses'));
