export function requireClientProfiles<T>(result: { clients: T[]; error?: string }): T[] {
    if (result.error) throw new Error(`Client profiles could not be loaded: ${result.error}`);
    if (!Array.isArray(result.clients)) throw new Error('Supabase returned an invalid client-profile response.');
    return result.clients;
}

type ClientCodeRecord = { id?: string | number; client_code?: string | number | null };

export function findClientsByCode<T extends ClientCodeRecord>(clients: T[], value: string): T[] {
    const code = value.trim();
    if (!/^\d{1,3}$/.test(code) || Number(code) === 0) return [];
    const normalized = code.padStart(3, '0');
    return clients.filter(client => {
        const candidate = String(client.client_code ?? '').trim();
        return /^\d{1,3}$/.test(candidate) && candidate.padStart(3, '0') === normalized;
    });
}

export function findUniqueClientByCode<T extends ClientCodeRecord>(clients: T[], value: string): T | null {
    const matches = findClientsByCode(clients, value);
    return matches.length === 1 ? matches[0] : null;
}

export function resolveCaseClient<T extends ClientCodeRecord>(
    clients: T[],
    options: { selectedClientId?: string | number | null; clientCode: string },
): { client: T | null; ambiguousMatches: T[]; error?: string } {
    const rawCode = String(options.clientCode || '').trim();
    const hasCode = /^\d{1,3}$/.test(rawCode) && Number(rawCode) > 0;
    const normalizedCode = hasCode ? rawCode.padStart(3, '0') : '';
    const matches = hasCode ? findClientsByCode(clients, rawCode) : [];

    const selectedIdStr = options.selectedClientId !== undefined && options.selectedClientId !== null
        ? String(options.selectedClientId).trim()
        : '';

    if (selectedIdStr) {
        const chosen = clients.find(client => String(client.id) === selectedIdStr);
        if (!chosen) {
            return {
                client: null,
                ambiguousMatches: matches,
                error: 'The selected client profile could not be found. Select the client again before creating the case.',
            };
        }
        const chosenCode = String(chosen.client_code ?? '').trim();
        const chosenNormalized = /^\d{1,3}$/.test(chosenCode) ? chosenCode.padStart(3, '0') : '';
        if (!hasCode || chosenNormalized !== normalizedCode) {
            return {
                client: null,
                ambiguousMatches: matches,
                error: 'The selected client and client code do not match. Select the client again before creating the case.',
            };
        }
        return { client: chosen, ambiguousMatches: [] };
    }

    if (matches.length === 1) {
        return { client: matches[0], ambiguousMatches: [] };
    }
    if (matches.length > 1) {
        return {
            client: null,
            ambiguousMatches: matches,
            error: `Multiple client identities share code ${normalizedCode}. Choose the specific identity before creating the case.`,
        };
    }
    return {
        client: null,
        ambiguousMatches: [],
        error: 'Select a saved client or enter a client code that matches a saved profile.',
    };
}
