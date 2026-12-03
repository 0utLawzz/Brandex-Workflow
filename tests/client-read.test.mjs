import test from 'node:test';
import assert from 'node:assert/strict';
import { findUniqueClientByCode, requireClientProfiles } from '../lib/client-read.ts';

test('client reads distinguish a valid empty result from a failed result', () => {
    assert.deepEqual(requireClientProfiles({ clients: [] }), []);
    assert.deepEqual(requireClientProfiles({ clients: [{ id: 1 }] }), [{ id: 1 }]);
    assert.throws(
        () => requireClientProfiles({ clients: [], error: 'Supabase request timed out' }),
        /Client profiles could not be loaded: Supabase request timed out/
    );
});

test('client reads reject an invalid response instead of showing an empty directory', () => {
    assert.throws(
        () => requireClientProfiles({ clients: null }),
        /invalid client-profile response/
    );
});

test('case creation resolves only one saved client for a client code', () => {
    const clients = [{ id: 1, client_code: '9' }, { id: 2, client_code: '010' }];
    assert.deepEqual(findUniqueClientByCode(clients, '009'), clients[0]);
    assert.equal(findUniqueClientByCode(clients, ''), null);
    assert.equal(findUniqueClientByCode(clients, '646'), null);
    assert.equal(findUniqueClientByCode([...clients, { id: 3, client_code: '009' }], '9'), null);
});
