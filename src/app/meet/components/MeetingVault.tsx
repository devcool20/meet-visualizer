import { Choice } from "@/app/components/Choice";
import { Archive } from "@/app/components/InkIcons";
import { VaultChartSelect } from '@/app/dashboard/VaultChartSelect';
import { useMeetingContext } from '../MeetingProvider';

export function MeetingVaultSelector() {
  const { vault } = useMeetingContext();
  const vaults = vault.listing?.items ?? [];
  const error = vault.listing?.error;
  const current = vault.changing ? vault.target : vault.selected?.id ?? vault.requested;
  if (!vault.enabled) return null;
  return <details name="call-popover" className="live-room-options vault-picker" onToggle={event => { if (event.currentTarget.open && error) vault.refresh(); }}>
    <summary aria-label="Vault" title={vault.selected?.name ?? 'Vault'}><Archive size={19} /><span>{vault.error && vault.requested ? "Retry vault" : "Vault"}</span>{vault.selected && <i />}</summary>
    <div><label>Answer source<Choice value={current ?? ""} disabled={!vault.listing || vault.changing}
      onValueChange={next => { void vault.select(next || null); }}>
      <option value="">Public answers</option>
      {current && !vaults.some(v=>v.id===current) && <option value={current}>{vault.selected?.name ?? "Selected vault"}</option>}
      {vaults.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </Choice></label>
    {vault.selected && vault.documents.some(doc => doc.status === 'ready') &&
      <label>Document<Choice value={vault.focusId} onValueChange={vault.focusDocument}>
        <option value="">All ready documents</option>
        {vault.documents.filter(doc => doc.status === 'ready').map(doc => <option key={doc.id} value={doc.id}>{doc.name}</option>)}
      </Choice></label>}
    {vault.error && vault.requested && <button type="button" onClick={()=>void vault.select(vault.requested)}>Retry vault</button>}
    {current && <VaultChartSelect value={vault.chartPreference} onChange={vault.setChartPreference} />}
    <p role="status">{vault.changing ? "Switching source…" : !vault.listing ? "Loading vaults…" : !vaults.length && !error ? "Add a vault in your dashboard first." : "Vault answers are shared with everyone. Greetings and clarifications stay private."}</p>
    {(error || vault.error) && <p role="alert">{error || vault.error}</p>}
    </div>
  </details>;
}

// Private answers now use NativeCardLayer and its shared interaction system.
export function MeetingPrivateAnswer() { return null; }
