const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseDelimited, summarize, SAMPLE } = require('../docs/csv-viewer.js');

test('preserves leading zeroes, commas and escaped quotes in sample', () => {
  const rows = parseDelimited(SAMPLE, ',');
  assert.deepEqual(rows[1], ['00017', 'Mug, blue', '12']);
  assert.equal(rows[2][1], 'Poster "Sunrise"');
  assert.deepEqual(summarize(rows, true), { expected: 3, width: 3, uneven: 1, firstUneven: 4, start: 1, count: 3 });
});
test('accepts BOM, CRLF, quoted newlines and trailing empty cells', () => {
  assert.deepEqual(parseDelimited('\uFEFFid,note,extra\r\n001,"first\nsecond",\r\n', ','), [
    ['id', 'note', 'extra'], ['001', 'first\nsecond', '']
  ]);
});
test('supports tab and semicolon separators without coercion', () => {
  assert.deepEqual(parseDelimited('a\tb\r001\t=1+1', '\t'), [['a', 'b'], ['001', '=1+1']]);
  assert.deepEqual(parseDelimited('a;b\n1;"x;y"', ';'), [['a', 'b'], ['1', 'x;y']]);
});
test('identifies malformed quoting by record and field', () => {
  assert.throws(() => parseDelimited('a,b\n1,"open', ','), /Row 2, field 2:.*not closed/);
  assert.throws(() => parseDelimited('a,b\n1,"closed"x', ','), /Row 2, field 2:.*after the closing quote/);
  assert.throws(() => parseDelimited('a"b', ','), /Row 1, field 1:/);
});
test('retains empty fields and does not add a row after a final line break', () => {
  assert.deepEqual(parseDelimited(',', ','), [['', '']]);
  assert.deepEqual(parseDelimited('""\n', ','), [['']]);
  assert.deepEqual(parseDelimited('', ','), []);
});
test('detects extra columns with or without header', () => {
  const rows = parseDelimited('a,b\n0,1,2', ',');
  assert.deepEqual(summarize(rows, false), { expected: 2, width: 3, uneven: 1, firstUneven: 2, start: 0, count: 2 });
  assert.equal(summarize([['col']], true).count, 0);
});
test('rejects oversized payloads, rows and records', () => {
  assert.throws(() => parseDelimited('é'.repeat(500001), ','), /1 MB/);
  assert.throws(() => parseDelimited(','.repeat(100), ','), /100 fields/);
  assert.throws(() => parseDelimited('a\n'.repeat(20001), ','), /20,000 records/);
});
