import assert from 'node:assert/strict';
import test from 'node:test';
import { formatVariation } from '../src/lib/ui';

test('formatVariation menambah spasi setelah koma tanpa mengubah isi', () => {
  assert.equal(formatVariation('Unicorn,Hard Cover Free Box'), 'Unicorn, Hard Cover Free Box');
  assert.equal(formatVariation('8 BLOK TAHFIZ,Floral Navy'), '8 BLOK TAHFIZ, Floral Navy');
  assert.equal(formatVariation('A ,  B ,C'), 'A, B, C');
  assert.equal(formatVariation('  Hard   Cover  '), 'Hard Cover');
  assert.equal(formatVariation(null), '');
});
