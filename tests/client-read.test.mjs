import test from 'node:test';
import assert from 'node:assert/strict';
import { requireClientProfiles } from '../lib/client-read.ts';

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