'use strict';
// Reads the end of a growing log. Some logs are hundreds of megabytes, so we
// start near the end and only follow what is added afterwards.

const fs = require('fs');

const NL = 10;
const wanted = (line) =>
  line.includes('"type":"user"') || line.includes('"type":"assistant"') ||
  line.includes('"type":"custom-title"') || line.includes('"type":"ai-title"');

function* rows(buf) {
  let from = 0;
  while (from < buf.length) {
    let to = buf.indexOf(NL, from);
    if (to < 0) to = buf.length;
    const line = buf.toString('utf8', from, to);
    from = to + 1;
    if (!wanted(line)) continue;
    try { yield JSON.parse(line); } catch { /* a half-written or clipped line */ }
  }
}

function readRange(file, from, to) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.allocUnsafe(to - from);
    let got = 0;
    while (got < buf.length) {
      const n = fs.readSync(fd, buf, got, buf.length - got, from + got);
      if (!n) break;
      got += n;
    }
    return buf.subarray(0, got);
  } finally { fs.closeSync(fd); }
}

class LogFile {
  constructor(file, makeTracker) {
    this.file = file;
    this.makeTracker = makeTracker;
    this.offset = -1;
    this.tracker = makeTracker();
  }

  refresh() {
    const size = fs.statSync(this.file).size;
    if (this.offset < 0 || size < this.offset) return this.open(size);
    if (size === this.offset) return;
    const buf = readRange(this.file, this.offset, size);
    const end = buf.lastIndexOf(NL) + 1; // leave a half-written last line for next time
    for (const r of rows(buf.subarray(0, end))) this.tracker.feed(r);
    this.offset += end;
  }

  // Look further back until the start of the current task is in view.
  open(size) {
    for (const mb of [2, 8, 32, 96]) {
      const from = Math.max(0, size - mb * 1048576);
      const buf = readRange(this.file, from, size);
      const end = buf.lastIndexOf(NL) + 1;
      this.tracker = this.makeTracker();
      for (const r of rows(buf.subarray(0, end))) this.tracker.feed(r);
      this.offset = from + end;
      if (from === 0 || this.tracker.task) return;
    }
  }
}

module.exports = { LogFile, readRange, rows };
