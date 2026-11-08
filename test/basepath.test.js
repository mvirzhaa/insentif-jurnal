const test = require('node:test');
const assert = require('node:assert/strict');

test('basePath resolution in config with subpath', () => {
  process.env.BASE_URL = 'https://sc.uika-bogor.ac.id/insentif-jurnal';
  delete require.cache[require.resolve('../src/config')];
  const config = require('../src/config');
  assert.equal(config.baseUrl, 'https://sc.uika-bogor.ac.id/insentif-jurnal');
  assert.equal(config.basePath, '/insentif-jurnal');
});

test('basePath resolution for root domain', () => {
  process.env.BASE_URL = 'http://localhost:3000';
  delete require.cache[require.resolve('../src/config')];
  const config = require('../src/config');
  assert.equal(config.baseUrl, 'http://localhost:3000');
  assert.equal(config.basePath, '');
});

