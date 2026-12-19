export type ApplicantSnapshot = {
  id: number | string;
  applicant_name: string | null;
  app_type: string | null;
  father_name: string | null;
  cnic: string | null;
  trading_as: string | null;
  address: string | null;
  selection_menu: string | null;
  client_code: string | null;
  case_no: string | null;
};

export type ApplicantChoice = {
  id: number;
  name: string;
  fatherName: string;
  tradingAs: string;
  caseReference: string;
};

type ClientSearchFields = {
  client_code?: string | number;
  client_prefix?: string;
  client_name?: string;
  name?: string;
  city?: string;
  trading_as?: string;
};

const clean = (value: unknown) => String(value ?? '').trim().replace(/\s+/g, ' ');
const normalized = (value: unknown) => clean(value).toLowerCase();
const refPart = (value: unknown) => clean(value).padStart(3, '0');

export function matchesClientSearch(client: ClientSearchFields, query: string) {
  const code = clean(client.client_code);
  const prefix = clean(client.client_prefix);
  const haystack = [prefix + refPart(code), prefix + '-' + refPart(code), prefix + code, prefix + '-' + code, code, client.client_name, client.name, client.city, client.trading_as].map(normalized).join(' ');
  return normalized(query).split(' ').every(term => haystack.includes(term));
}

export function buildApplicantChoices(rows: ApplicantSnapshot[]): ApplicantChoice[] {
  const seen = new Set<string>();
  const choices: ApplicantChoice[] = [];
  for (const row of rows) {
    const name = clean(row.applicant_name);
    const id = Number(row.id);
    if (!name || !Number.isSafeInteger(id) || id < 1) continue;
    // Collapse identical snapshots, not people with similar names.
    const key = JSON.stringify([name, row.app_type, row.father_name, String(row.cnic ?? '').replace(/\D/g, ''), row.trading_as, row.address].map(normalized));
    if (seen.has(key)) continue;
    seen.add(key);
    const caseReference = row.selection_menu && row.client_code && row.case_no
      ? [clean(row.selection_menu).toUpperCase(), refPart(row.client_code), refPart(row.case_no)].join('-')
      : 'Case ' + id;
    choices.push({ id, name, fatherName: clean(row.father_name), tradingAs: clean(row.trading_as), caseReference });
  }
  return choices;
}

export function matchesApplicantSearch(candidate: ApplicantChoice, query: string) {
  const haystack = [candidate.name, candidate.fatherName, candidate.tradingAs, candidate.caseReference].map(normalized).join(' ');
  return normalized(query).split(' ').every(term => haystack.includes(term));
}
