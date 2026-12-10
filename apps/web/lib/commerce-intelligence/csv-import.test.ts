import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autoMapCsvHeaders, parseCsv, validateCsvImport } from './csv-import.ts';

test('parses quoted CSV and validates mapped product fields', () => {
  const parsed = parseCsv(
    'Product name,SKU,Category,Cost price,Selling price,Currency,Supplier,Specifications\r\n' +
      '"Travel organiser, large",TRAVEL-1,Travel,100,250,ZAR,"Supplier A","{""material"":""cotton""}"',
  );
  const mapping = autoMapCsvHeaders(parsed.headers);
  const preview = validateCsvImport(parsed.rows, mapping);
  assert.equal(preview.validRows.length, 1);
  assert.equal(preview.invalidRows.length, 0);
  assert.equal(preview.validRows[0].name, 'Travel organiser, large');
  assert.equal(preview.validRows[0].specifications.material, 'cotton');
});

test('reports invalid required and typed fields', () => {
  const parsed = parseCsv('Product name,Cost price,Image URL\n,not-a-number,ftp://bad');
  const preview = validateCsvImport(parsed.rows, autoMapCsvHeaders(parsed.headers));
  assert.equal(preview.validRows.length, 0);
  assert.equal(preview.invalidRows.length, 1);
  assert.ok(preview.invalidRows[0].errors.some((error) => error.includes('name')));
  assert.ok(preview.invalidRows[0].errors.some((error) => error.includes('Cost price')));
});
