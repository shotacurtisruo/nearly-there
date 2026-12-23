'use strict';
// Builders for made-up log rows.
const T0 = Date.parse('2026-01-05T09:00:00Z');
const iso = (s) => new Date(T0 + s * 1000).toISOString();
let n = 0;
const ask = (s, text) => ({ type: 'user', timestamp: iso(s), cwd: '/work/bakery', origin: { kind: 'human' }, message: { role: 'user', content: text } });
const call = (s, name, input, id = `t${n++}`) => ({ type: 'assistant', timestamp: iso(s), message: { stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name, input }] } });
const result = (s, id, content = 'ok') => ({ type: 'user', timestamp: iso(s), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] } });
const reply = (s, text = 'Done') => ({ type: 'assistant', timestamp: iso(s), message: { stop_reason: 'end_turn', content: [{ type: 'text', text }] } });
module.exports = { T0, ask, call, result, reply };
