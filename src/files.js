'use strict';
const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream/promises');

/* a big file, copied piece by piece: Node has one thread for files (boot.js), and what else is read and saved meanwhile goes in between */
const copy = (from, to) => pipeline(fs.createReadStream(from, { highWaterMark: 1 << 20 }), fs.createWriteStream(to));
/* a program of Windows, by its full name: a bare one is looked for in other folders first */
const ofWindows = f => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', f);

module.exports = { copy, ofWindows };
