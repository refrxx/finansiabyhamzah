import assert from 'node:assert/strict';
import test from 'node:test';
import { joinVariant, splitVariant } from '../src/lib/variant';

test('splitVariant memecah pada koma pertama', () => {
  assert.deepEqual(splitVariant("Ka'bah Silver,Tanpa Latin"), {
    raw: "Ka'bah Silver,Tanpa Latin",
    variant1: "Ka'bah Silver",
    variant2: 'Tanpa Latin',
  });
  assert.deepEqual(splitVariant('8MATTE Tanpa Latin,Pink Mahkota,Khusus'), {
    raw: '8MATTE Tanpa Latin,Pink Mahkota,Khusus',
    variant1: '8MATTE Tanpa Latin',
    variant2: 'Pink Mahkota,Khusus',
  });
});

test('splitVariant tangani satu varian, kosong, koma di tepi, dan spasi ganda', () => {
  assert.deepEqual(splitVariant('Simply Brown'), { raw: 'Simply Brown', variant1: 'Simply Brown', variant2: '' });
  assert.deepEqual(splitVariant('   '), { raw: '', variant1: '', variant2: '' });
  assert.deepEqual(splitVariant(',Tanpa Latin'), { raw: ',Tanpa Latin', variant1: '', variant2: 'Tanpa Latin' });
  assert.deepEqual(splitVariant('Simply Brown,'), { raw: 'Simply Brown,', variant1: 'Simply Brown', variant2: '' });
  assert.deepEqual(splitVariant('  Ka\'bah  Silver  ,  Tanpa   Latin  '), {
    raw: "Ka'bah  Silver  ,  Tanpa   Latin",
    variant1: "Ka'bah  Silver",
    variant2: 'Tanpa   Latin',
  });
});

test('joinVariant balik ke raw tanpa koma kosong', () => {
  assert.equal(joinVariant('Simply Brown', ''), 'Simply Brown');
  assert.equal(joinVariant("Ka'bah Silver", 'Tanpa Latin'), "Ka'bah Silver, Tanpa Latin");
});
