import { VaultRequestError, type Vault, type VaultDocument } from './vaults';

const vaults: Vault[] = [
  { id: 'company-reports', name: 'Company reports' },
  { id: 'research-notes', name: 'Research notes' },
];

const documents: Record<string, VaultDocument[]> = {
  'company-reports': [
    { id: 'quarterly-report', name: 'Q3 financial report.pdf', status: 'ready', error: null },
    { id: 'board-notes', name: 'Quarterly board notes.txt', status: 'ready', error: null },
  ],
  'research-notes': [
    { id: 'research-brief', name: 'Research brief.pdf', status: 'ready', error: null },
  ],
};

export function dashboardPreviewRequest<T>(path: string, init: RequestInit): T {
  init.signal?.throwIfAborted();
  if (init.method && init.method !== 'GET') {
    throw new VaultRequestError(403, 'This preview uses read-only sample documents.');
  }
  if (path === '') return vaults as T;
  if (path === '/archives') return [] as T;
  if (path === '/imports/status') return { drive: false, notion: false } as T;
  const collection = path.match(/^\/([^/]+)\/documents$/)?.[1];
  if (collection && Object.hasOwn(documents, collection)) return documents[collection] as T;
  throw new VaultRequestError(404, 'This item is unavailable in the sample workspace.');
}
