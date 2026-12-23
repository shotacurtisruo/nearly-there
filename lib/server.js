'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');

const PUBLIC = path.join(__dirname, '..', 'public');
const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/icon.svg': ['icon.svg', 'image/svg+xml'],
};
// Only answer to our own name, so another website can't point its address here and read the page.
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

// Browsers slow background tabs down to about one check a minute.
const WATCHED_MS = 90e3;

function createServer(getState) {
  let lastSeen = -Infinity;
  return http.createServer((req, res) => {
    const send = (code, type, body) => {
      res.writeHead(code, {
        'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
      });
      res.end(body);
    };
    if (!LOCAL.test(req.headers.host || '')) return send(403, 'text/plain', 'Forbidden');
    if (req.method !== 'GET') return send(405, 'text/plain', 'Method not allowed');
    const url = req.url.split('?')[0];
    try {
      if (url === '/api/ping') return send(200, 'application/json', JSON.stringify({ app: 'nearly-there', pid: process.pid, watched: Date.now() - lastSeen < WATCHED_MS }));
      if (url === '/api/state') {
        lastSeen = Date.now();
        return send(200, 'application/json', JSON.stringify(getState()));
      }
      if (FILES[url]) return send(200, FILES[url][1], fs.readFileSync(path.join(PUBLIC, FILES[url][0])));
    } catch (e) {
      console.error(e);
      return send(500, 'text/plain', 'Something went wrong');
    }
    send(404, 'text/plain', 'Not found');
  });
}

module.exports = { createServer };
