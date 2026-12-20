import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApplicantChoices, matchesApplicantSearch, matchesClientSearch } from '../lib/client-applicants.ts';

const owner = { client_code: '5', client_prefix: 'A', client_name: 'Atlas Group', city: 'Islamabad' };
const previous = { id: 4, applicant_name: 'Sample Applicant', app_type: 'SOLE PROPRIETOR',
  father_name: 'Sample Parent', cnic: '12345-1234567-1', trading_as: 'Atlas Retail',
  address: 'Sample address', client_code: '5', selection_menu: 'A', case_no: '12' };

test('client picker accepts prefixed and padded codes or a name and city', () => {
  for (const q of ['A005', 'a-005', '5', 'Atlas Islamabad']) assert.ok(matchesClientSearch(owner, q));
  assert.equal(matchesClientSearch(owner, 'X005'), false);
  assert.equal(matchesClientSearch(owner, 'Lahore'), false);
});

test('repeat cases collapse, but same names with different identities do not', () => {
  const choices = buildApplicantChoices([
    previous,
    { ...previous, id: 3, case_no: '10', cnic: '1234512345671' },
    { ...previous, id: 2, case_no: '8', cnic: '1234512345672' },
    { ...previous, id: 1, applicant_name: ' ' },
  ]);
  assert.deepEqual(choices.map(row => row.id), [4, 2]);
  assert.equal(choices[0].caseReference, 'A-005-012');
  assert.ok(matchesApplicantSearch(choices[0], 'Atlas A-005-012'));
  assert.ok(!matchesApplicantSearch(choices[0], previous.cnic));
  assert.ok(!JSON.stringify(choices).includes(previous.address));
  assert.ok(!('cnic' in choices[0]));
});
