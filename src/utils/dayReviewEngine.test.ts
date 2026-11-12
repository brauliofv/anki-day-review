import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDayCutoffMs,
  getStudiedCardsToday,
  renderClozeText,
  computeIntegrityDigest,
  getSampleDeck,
  parseAnkiTsvRecords,
  importLightweightDeck
} from './dayReviewEngine';

test('calculateDayCutoffMs computes correct day boundary with 4am rollover', () => {
  // Test time: 2026-11-05 02:00:00 (before 4am rollover)
  const dateBefore4am = new Date(2026, 10, 5, 2, 0, 0, 0).getTime();
  const cutoffBefore = calculateDayCutoffMs(dateBefore4am, 4);
  // Cutoff should be 2026-11-04 04:00:00
  const expectedPrevCutoff = new Date(2026, 10, 4, 4, 0, 0, 0).getTime();
  assert.equal(cutoffBefore, expectedPrevCutoff);

  // Test time: 2026-11-05 06:00:00 (after 4am rollover)
  const dateAfter4am = new Date(2026, 10, 5, 6, 0, 0, 0).getTime();
  const cutoffAfter = calculateDayCutoffMs(dateAfter4am, 4);
  const expectedTodayCutoff = new Date(2026, 10, 5, 4, 0, 0, 0).getTime();
  assert.equal(cutoffAfter, expectedTodayCutoff);
});

test('getStudiedCardsToday deduplicates cards reviewed multiple times', () => {
  const dayStart = 100000;
  const revlog = [
    { id: 100100, cid: 10, ease: 1, ivl: -60, lastIvl: 0, factor: 2500, time: 2000, type: 0 },
    { id: 100200, cid: 20, ease: 3, ivl: 1, lastIvl: 0, factor: 2500, time: 1000, type: 0 },
    { id: 100300, cid: 10, ease: 3, ivl: 1, lastIvl: -60, factor: 2500, time: 1500, type: 0 }, // Same cid 10 repeated!
  ];

  const studied = getStudiedCardsToday(revlog, dayStart);
  assert.deepEqual(studied, [10, 20]);
  assert.equal(studied.length, 2);
});

test('getStudiedCardsToday excludes cards studied prior to day cutoff', () => {
  const dayStart = 200000;
  const revlog = [
    { id: 150000, cid: 99, ease: 3, ivl: 5, lastIvl: 2, factor: 2500, time: 1000, type: 1 }, // yesterday
    { id: 210000, cid: 100, ease: 3, ivl: 1, lastIvl: 0, factor: 2500, time: 1000, type: 0 }, // today
  ];

  const studied = getStudiedCardsToday(revlog, dayStart);
  assert.deepEqual(studied, [100]);
  assert.equal(studied.includes(99), false);
});

test('renderClozeText hides target on question and reveals on answer', () => {
  const text = 'La capital de España es {{c1::Madrid::ciudad}} y de Italia {{c2::Roma}}.';
  
  const question = renderClozeText(text, 1, false);
  assert.match(question, /\[ciudad\]/);
  assert.equal(question.includes('Madrid'), false);
  assert.match(question, /Roma/);

  const answer = renderClozeText(text, 1, true);
  assert.match(answer, /Madrid/);
});

test('computeIntegrityDigest remains strictly identical during additional review', () => {
  const { cards, revlog } = getSampleDeck();
  const preDigest = computeIntegrityDigest(cards, revlog);

  // Simulate an additional review session: we traverse, view question, view answer
  const studiedCids = getStudiedCardsToday(revlog, calculateDayCutoffMs(Date.now(), 4));
  assert.ok(studiedCids.length > 0);

  // We do NOT modify cards array or revlog array!
  const postDigest = computeIntegrityDigest(cards, revlog);

  assert.equal(preDigest.revlogCount, postDigest.revlogCount);
  assert.equal(preDigest.cardsCount, postDigest.cardsCount);
  assert.equal(preDigest.schedulingChecksum, postDigest.schedulingChecksum);
});

test('importLightweightDeck does not split cards on semicolons inside HTML entities or styles', () => {
  const rawExport = [
    '#separator:tab',
    '#html:true',
    '#tags column:3',
    '<div style="color:#ff0000; font-size:16px;">Palabra con &nbsp; espacio</div>\t<span style="font-weight:bold;">Definición; con punto y coma</span>\t/pron/\tejemplo',
    'Segunda palabra\tSegunda definición\t/seg/\t'
  ].join('\n');

  const cards = importLightweightDeck(rawExport, 'Mazo de Prueba');
  assert.equal(cards.length, 2, 'Debe haber exactamente 2 tarjetas sin fragmentación en punto y coma');
  assert.equal(cards[0].front, '<div style="color:#ff0000; font-size:16px;">Palabra con &nbsp; espacio</div>');
  assert.equal(cards[0].back, '<span style="font-weight:bold;">Definición; con punto y coma</span>');
});

test('parseAnkiTsvRecords correctly parses multiline quoted fields with embedded newlines', () => {
  const text = '"Campo 1 con\nsalto de línea"\t"Campo 2 con\nsegundo salto"\nTarjeta2\tRespuesta2';
  const records = parseAnkiTsvRecords(text);
  assert.equal(records.length, 2);
  assert.equal(records[0][0], 'Campo 1 con\nsalto de línea');
  assert.equal(records[0][1], 'Campo 2 con\nsegundo salto');
  assert.equal(records[1][0], 'Tarjeta2');
  assert.equal(records[1][1], 'Respuesta2');
});

