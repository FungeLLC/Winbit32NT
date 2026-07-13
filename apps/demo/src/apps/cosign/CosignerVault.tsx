/**
 * @fileoverview Cosigner vault surface — summary of a loaded `.wult` share
 * and password unlock when the share is encrypted. Load itself is triggered
 * by the shell (smiley / Game → Load Vault… → file input → cosign_vault_load).
 */

import type { VaultShareSummary } from '@winbit32/cosign-core';

export interface VaultLoadResult {
	vaultId: string;
	summary: VaultShareSummary;
}

interface CosignerVaultProps {
	windowId: string;
	vault: VaultLoadResult | null;
	status: string;
	pendingContent: string | null;
	onUnlock: (password: string) => void;
	onBack: () => void;
}

export const CosignerVault = ({
	windowId,
	vault,
	status,
	pendingContent,
	onUnlock,
	onBack,
}: CosignerVaultProps) => (
	<div className="cosign__panel">
		<div className="cosign__label">Load vault share (.wult)</div>
		<div className="cosign__hint">
			Click the smiley or Game → Load Vault… to pick a WINBIT32 <code>.wult</code> share. Native{' '}
			<code>.vult</code> needs the Vultisig SDK (not yet in NT).
		</div>

		{pendingContent ? (
			<div className="cosign__row">
				<label htmlFor={`${windowId}-vault-pw`}>Password</label>
				<input
					id={`${windowId}-vault-pw`}
					type="password"
					className="cosign__area"
					style={{ width: 'auto', flex: 1 }}
					onKeyDown={(event) => {
						if (event.key === 'Enter') onUnlock((event.target as HTMLInputElement).value);
					}}
					autoFocus
				/>
				<button
					type="button"
					className="button-3d"
					onClick={() => {
						const el = document.getElementById(`${windowId}-vault-pw`) as HTMLInputElement | null;
						onUnlock(el?.value ?? '');
					}}
				>
					Unlock
				</button>
			</div>
		) : null}

		{vault ? (
			<pre className="cosign__out">
				{[
					`vaultId:  ${vault.vaultId}`,
					`orchard:  ${vault.summary.hasOrchardFrost ? 'yes' : 'no'}`,
					`sapling:  ${vault.summary.hasSaplingFrost ? 'yes' : 'no'}`,
					`identity: ${vault.summary.identityHint ?? '(none)'}`,
					`encrypted:${vault.summary.encrypted ? ' yes' : ' no'}`,
				].join('\n')}
			</pre>
		) : null}

		<div className="cosign__row">
			<button type="button" className="button-3d" onClick={onBack}>
				Back to game
			</button>
		</div>
		<div className="cosign__status" aria-live="polite">
			{status}
		</div>
	</div>
);

/** Read a File as text for cosign_vault_load. */
export const readVaultFile = (file: File): Promise<string> =>
	new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result ?? ''));
		reader.onerror = () => reject(new Error(`Failed to read "${file.name}".`));
		reader.readAsText(file);
	});
