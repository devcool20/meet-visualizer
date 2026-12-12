import { useEffect, useState } from 'react';
import { Archive } from "@/app/components/InkIcons";
import { VaultChartSelect } from '@/app/dashboard/VaultChartSelect';
import { vaultRequest, type Vault } from '@/lib/vaults';
import { useMeetingContext } from '../MeetingProvider';

export function MeetingVaultSelector() {
  const { vault } = useMeetingContext();
  const { token } = vault;
  const [vaults, setVaults] = useState<Vault[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!vault.enabled || !open) return;
    const request = new AbortController();
    setLoading(true);
    setVaults([]);
    setError('');
    void vaultRequest<Vault[]>(token, '', { signal: request.signal })
      .then(setVaults).catch(err => { if (!request.signal.aborted) setError(err.message); })
      .finally(() => { if (!request.signal.aborted) setLoading(false); });
    return () => request.abort();
  }, [open, token, vault.enabled]);

  if (!vault.enabled) return null;
  return <details name="call-popover" className="live-room-options vault-picker" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary aria-label="Vault" title={vault.selected?.name ?? 'Vault'}><Archive size={19} /><span>Vault</span>{vault.selected && <i />}</summary>
    <div><label>Answer source<select value={vault.selected?.id ?? ''} disabled={loading || vault.changing}
      onChange={event => { void vault.select(event.target.value || null); }}>
      <option value="">Public answers</option>
      {vaults.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select></label>
    {vault.selected && <VaultChartSelect value={vault.chartPreference} onChange={vault.setChartPreference} />}
    <p>Vault answers are visible only to you.</p>
    {(error || vault.error) && <p role="alert">{error || vault.error}</p>}
    </div>
  </details>;
}

// Private answers now use NativeCardLayer and its shared interaction system.
export function MeetingPrivateAnswer() { return null; }
