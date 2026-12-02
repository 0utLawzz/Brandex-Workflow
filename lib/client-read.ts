export function requireClientProfiles<T>(result: { clients: T[]; error?: string }): T[] {
    if (result.error) throw new Error(`Client profiles could not be loaded: ${result.error}`);
    if (!Array.isArray(result.clients)) throw new Error('Supabase returned an invalid client-profile response.');
    return result.clients;
}