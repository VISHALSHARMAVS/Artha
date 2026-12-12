import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCardPurchase, matchCard } from '../src/services/card-alert-parser.js';
test('Axis and ICICI purchase alerts identify exact amount, card and merchant', () => {
  const axis = parseCardPurchase('INR 1,250.50 spent on Axis Bank Credit Card XX4321 at AMAZON on 12-Dec-26. Avail limit INR 80,000.');
  assert.deepEqual(axis, { bank: 'AXIS', last4: '4321', amountPaise: 125050, merchant: 'AMAZON', date: '2026-12-12' });
  const icici = parseCardPurchase('INR 450.00 spent using ICICI Bank Credit Card ending 9876 at SWIGGY on 12/12/2026.');
  assert.equal(icici?.amountPaise, 45000);
  assert.equal(icici?.last4, '9876');
  assert.equal(icici?.bank, 'ICICI');
});
test('reject OTP, failed purchase, repayment, refund and ambiguous date', () => {
  for (const message of [
    'OTP 123456 for INR 450 on Axis Credit Card XX4321 at AMAZON on 12-Dec-26',
    'INR 450 declined on Axis Credit Card XX4321 at AMAZON on 12-Dec-26',
    'INR 450 payment received on Axis Credit Card XX4321 at AMAZON on 12-Dec-26',
    'INR 450 refunded on Axis Credit Card XX4321 at AMAZON on 12-Dec-26',
    'INR 450 spent on Axis Credit Card XX4321 at AMAZON on 31/02/2026',
    'INR 450 spent on Axis Credit Card XX4321 at AMAZON'
  ]) assert.equal(parseCardPurchase(message), null);
});
test('card matching never selects an ambiguous or wrong card', () => {
  const alert = {bank:'AXIS',last4:'4321'} as const;
  const a = {id:'a',account_type:'CREDIT_CARD', institution_name:'Axis Bank',name:'Axis',account_number_mask:'XX4321'};
  const b = {...a,id:'b',account_number_mask:'XX9999'};
  assert.equal(matchCard(alert,[a,b])?.id,'a');
  assert.equal(matchCard(alert,[a,{...a,id:'c'}]),null);
  assert.equal(matchCard(alert,[b]),null);
});
