import test from 'node:test';
import assert from 'node:assert/strict';
import {
    findClientsByCode,
    findUniqueClientByCode,
    requireClientProfiles,
    resolveCaseClient,
} from '../lib/client-read.ts';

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

test('multi-identity client resolution disambiguates shared client codes by explicit client id', () => {
    const clients = [
        { id: 101, client_code: '010', client_name: 'ASHAR' },
        { id: 102, client_code: '010', client_name: 'MUHAMMAD KAMRAN' },
    ];
    assert.equal(findClientsByCode(clients, '10').length, 2);

    const ambiguous = resolveCaseClient(clients, { clientCode: '010' });
    assert.equal(ambiguous.client, null);
    assert.equal(ambiguous.ambiguousMatches.length, 2);
    assert.match(ambiguous.error || '', /Multiple client identities share code 010/);

    const resolved = resolveCaseClient(clients, { selectedClientId: 102, clientCode: '010' });
    assert.deepEqual(resolved.client, clients[1]);
    assert.equal(resolved.error, undefined);

    const mismatched = resolveCaseClient(clients, { selectedClientId: 102, clientCode: '011' });
    assert.equal(mismatched.client, null);
    assert.match(mismatched.error || '', /do not match/);
});
