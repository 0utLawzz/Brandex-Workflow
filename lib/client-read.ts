export function requireClientProfiles<T>(result: { clients: T[]; error?: string }): T[] {
    if (result.error) throw new Error(`Client profiles could not be loaded: ${result.error}`);
    if (!Array.isArray(result.clients)) throw new Error('Supabase returned an invalid client-profile response.');
    return result.clients;
}

type ClientCodeRecord = { id?: string | number; client_code?: string | number | null };

export function findUniqueClientByCode<T extends ClientCodeRecord>(clients: T[], value: string): T | null {
    const code = value.trim();
    if (!/^\d{1,3}$/.test(code) || Number(code) === 0) return null;
    const normalized = code.padStart(3, '0');
    const matches = clients.filter(client => {
        const candidate = String(client.client_code ?? '').trim();
        return /^\d{1,3}$/.test(candidate) && candidate.padStart(3, '0') === normalized;
    });
    return matches.length === 1 ? matches[0] : null;
}
