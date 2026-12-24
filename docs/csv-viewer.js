'use strict';

const LIMIT = { bytes: 1_000_000, records: 20_000, fields: 100, preview: 100 };
const SAMPLE = 'SKU,Name,Stock\n00017,"Mug, blue",12\n00018,"Poster ""Sunrise""",3\n00019,Notebook';

function parseDelimited(input, separator) {
  if (![',', ';', '\t'].includes(separator)) throw new Error('Choose a supported separator.');
  if (new TextEncoder().encode(input).byteLength > LIMIT.bytes) throw new Error('Use at most 1 MB of UTF-8 text.');
  const text = input.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], cell = '', state = 'start', pending = false;
  function problem(message) { return new Error('Row ' + (rows.length + 1) + ', field ' + (row.length + 1) + ': ' + message); }
  function field() {
    if (row.length >= LIMIT.fields) throw problem('at most 100 fields are supported.');
    row.push(cell);
    cell = '';
    state = 'start';
  }
  function record() {
    field();
    if (rows.length >= LIMIT.records) throw new Error('Use at most 20,000 records.');
    rows.push(row);
    row = [];
    pending = false;
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (state === 'quoted') {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else state = 'closed';
      continue;
    }
    if (c === separator) { field(); pending = true; continue; }
    if (c === '\r' || c === '\n') {
      record();
      if (c === '\r' && text[i + 1] === '\n') i++;
      continue;
    }
    pending = true;
    if (state === 'closed') throw problem('expected a separator or line break after the closing quote.');
    if (c === '"') {
      if (state !== 'start') throw problem('put double quotes around the whole field, or double them inside a quoted field.');
      state = 'quoted';
    } else {
      cell += c;
      state = 'text';
    }
  }
  if (state === 'quoted') throw problem('the quoted field is not closed.');
  if (pending) record();
  return rows;
}

function summarize(rows, hasHeader) {
  const expected = rows[0].length;
  const start = hasHeader ? 1 : 0;
  let width = expected, uneven = 0, firstUneven = 0;
  rows.forEach((row, i) => {
    width = Math.max(width, row.length);
    if (i >= start && row.length !== expected) { uneven++; if (!firstUneven) firstUneven = i + 1; }
  });
  return { expected, width, uneven, firstUneven, start, count: rows.length - start };
}

if (typeof module !== 'undefined') module.exports = { parseDelimited, summarize, LIMIT, SAMPLE };

if (typeof document !== 'undefined') {
  const byId = id => document.getElementById(id);
  const source = byId('csv-source'), fileInput = byId('csv-file'), separator = byId('csv-separator');
  const header = byId('csv-header'), status = byId('csv-status'), wrap = byId('csv-wrap');
  const table = byId('csv-table'), previewButton = byId('csv-preview');
  let generation = 0;
  function say(message, error = false) {
    status.textContent = message;
    status.dataset.error = String(error);
  }
  function reset() {
    generation++;
    previewButton.disabled = false;
    wrap.hidden = true;
    table.tHead.replaceChildren();
    table.tBodies[0].replaceChildren();
  }
  function add(row, tag, value, scope) {
    const cell = document.createElement(tag);
    cell.textContent = value;
    if (scope) cell.scope = scope;
    row.append(cell);
    return cell;
  }
  function preview() {
    reset();
    try {
      const rows = parseDelimited(source.value, separator.value === 'tab' ? '\t' : separator.value);
      if (!rows.length) throw new Error('Choose a file or paste some text first.');
      const { width, expected, uneven, firstUneven, start, count } = summarize(rows, header.checked);
      const heading = table.tHead.insertRow();
      add(heading, 'th', 'Row', 'col');
      for (let i = 0; i < width; i++) {
        const name = (header.checked ? rows[0][i] : null) || ('Column ' + (i + 1));
        add(heading, 'th', name, 'col');
      }
      rows.slice(start, start + LIMIT.preview).forEach((values, i) => {
        const row = table.tBodies[0].insertRow();
        add(row, 'th', String(i + start + 1), 'row');
        for (let j = 0; j < width; j++) {
          if (j < values.length) add(row, 'td', values[j]);
          else if (j < expected) add(row, 'td', 'Missing').className = 'csv-missing';
          else add(row, 'td', '');
        }
      });
      wrap.hidden = false;
      let message = 'Showing ' + Math.min(count, LIMIT.preview).toLocaleString('en') + ' of ' + count.toLocaleString('en') + ' data rows. Expected fields per row: ' + expected + '.';
      if (uneven) message += ' Rows with a different field count: ' + uneven + '. First: row ' + firstUneven + '.';
      if (count === 0) message += ' The file contains only the header.';
      say(message);
    } catch (error) { say(error.message, true); }
  }
  byId('csv-form').addEventListener('submit', event => { event.preventDefault(); preview(); });
  for (const control of [source, separator, header]) control.addEventListener('input', () => {
    if (control === source) fileInput.value = '';
    else if (previewButton.disabled) return;
    reset();
    say('Select Preview table to apply your changes.');
  });
  byId('csv-example').addEventListener('click', () => {
    fileInput.value = '';
    header.checked = true;
    separator.value = ',';
    source.value = SAMPLE;
    preview();
  });
  fileInput.addEventListener('change', async () => {
    reset();
    const token = generation;
    source.value = '';
    const file = fileInput.files[0];
    if (!file) { say('Choose a file or paste some text.'); return; }
    if (file.size > LIMIT.bytes) { say('Choose a UTF-8 file no larger than 1 MB.', true); fileInput.value = ''; return; }
    previewButton.disabled = true;
    say('Reading the file locally…');
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (token !== generation) return;
      source.value = text;
      if (/\.tsv$/i.test(file.name)) separator.value = 'tab';
      say('File ready. Check the separator, then select Preview table.');
    } catch {
      if (token !== generation) return;
      say('This file could not be read as UTF-8 text. Try exporting it as CSV UTF-8.', true);
      fileInput.value = '';
    } finally { if (token === generation) previewButton.disabled = false; }
  });
}
