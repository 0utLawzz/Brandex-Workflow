import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeCaseNumberInventory,
  formatCaseReference,
  getNextCaseNumber,
  formatPakistaniCnic,
  isValidPakistaniCnic,
  normalizeCaseSeries
} from '../lib/case-reference.ts';

test('case reference keeps series, client code, and case number as separate segments', () => {
  assert.equal(formatCaseReference('A', '5', '10'), 'A-005-010');
  assert.equal(formatCaseReference('N', '333', '1'), 'N-333-001');
  assert.equal(formatCaseReference('X', '842', '1'), 'X-842-001');
});

test('case reference display tolerates incomplete legacy series without weakening input validation', () => {
  assert.equal(formatCaseReference('', '5', '10'), '');
  assert.equal(formatCaseReference('bad-code', '5', '10'), '');
  assert.throws(() => normalizeCaseSeries('bad-code'));
});

test('custom series is normalized and validated', () => {
  assert.equal(normalizeCaseSeries('brand2'), 'BRAND2');
  assert.throws(() => normalizeCaseSeries('2BRAND'));
  assert.throws(() => normalizeCaseSeries('TOO-LONG-PREFIX'));
});

test('case numbering is independent for each client and series', () => {
  const records = [
    { clientCode: '005', selectionMenu: 'A', caseNo: '010' },
    { clientCode: '005', selectionMenu: 'A', caseNo: '012' },
    { clientCode: '005', selectionMenu: 'X', caseNo: '099' },
    { clientCode: '008', selectionMenu: 'A', caseNo: '080' }
  ];
  assert.equal(getNextCaseNumber(records, '005', 'A'), '013');
  assert.equal(getNextCaseNumber(records, '005', 'X'), '100');
  assert.equal(getNextCaseNumber(records, '008', 'A'), '081');
  assert.equal(getNextCaseNumber(records, '009', 'A'), '001');
});

test('case numbering normalizes formatted legacy case numbers and ignores blank client codes', () => {
  const records = [
    { clientCode: '', selectionMenu: 'A', caseNo: '050' },
    { clientCode: '10', selectionMenu: 'A', caseNo: '#010' },
    { clientCode: '010', selectionMenu: 'A', caseNo: 'A-009' },
    { clientCode: 'A-010', selectionMenu: 'A', caseNo: '008 ' },
  ];
  assert.equal(getNextCaseNumber(records, '010', 'A'), '011');
  assert.equal(getNextCaseNumber(records, '10', 'A'), '011');
  assert.throws(() => getNextCaseNumber(records, '', 'A'), /at least one digit/);
});

test('Pakistani CNIC is formatted and requires exactly 13 digits', () => {
  assert.equal(formatPakistaniCnic('3520212345671'), '35202-1234567-1');
  assert.equal(isValidPakistaniCnic('35202-1234567-1'), true);
  assert.equal(isValidPakistaniCnic('35202-123456-1'), false);
});

test('database and Drive case numbering share a verified sequence', () => {
  assert.deepEqual(mergeCaseNumberInventory(['001'], ['001','002']), {occupied:['001','002'], nextCaseNo:'003'});
  assert.deepEqual(mergeCaseNumberInventory(['35','036'], ['035','036','37']), {occupied:['035','036','037'], nextCaseNo:'038'});
  assert.deepEqual(mergeCaseNumberInventory([], []), {occupied:[], nextCaseNo:'001'});
  assert.throws(() => mergeCaseNumberInventory(['998'], ['999']), /limit reached/);
});
