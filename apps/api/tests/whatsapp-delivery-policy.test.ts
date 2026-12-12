import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveBusinessPhoneId, retryableMetaFailure } from '../src/services/whatsapp-delivery-policy.js';

test('a reply uses the approved business phone ID from incoming metadata', () => {
  assert.equal(resolveBusinessPhoneId('222', '111', '222'), '222');
  assert.equal(resolveBusinessPhoneId('333', '111', '222'), null);
  assert.equal(resolveBusinessPhoneId('111', '111', ''), '111');
  assert.equal(resolveBusinessPhoneId(undefined, '111', '222'), '111');
});
test('temporary errors retry but invalid recipients and credentials do not', () => {
  assert.equal(retryableMetaFailure(429), true);
  assert.equal(retryableMetaFailure(503), true);
  assert.equal(retryableMetaFailure(undefined), true);
  assert.equal(retryableMetaFailure(400, 131030), false);
  assert.equal(retryableMetaFailure(401, 190), false);
  assert.equal(retryableMetaFailure(400, 130429), true);
});
