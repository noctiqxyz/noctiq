"use client";

import { useState } from "react";
import artifacts from "@/lib/contracts/artifacts.json";
import { CHAIN } from "@/config/brand";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { explain, waitForReceipt } from "@/lib/client";

/* Deploys NoctiqRetryBudget from the owner's wallet and prints what to paste into src/config/contracts.ts. */
export function DeployPanel() {
  const wallet = useWallet();
  const { open } = useWalletModal();
  const [out, setOut] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const a = artifacts.contracts.NoctiqRetryBudget;
  async function deploy() {
    setErr(null);
    setBusy(true);
    try {
      const hash = await wallet.sendTransaction({ data: a.creation });
      const r = await waitForReceipt(hash, 300_000);
      if (!r.ok || !r.contractAddress) throw new Error("The deployment reverted.");
      setOut(`ledger: "${r.contractAddress}",\nblock: ${r.blockNumber},\ntx: "${hash}",`);
    } catch (e) {
      setErr(explain(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="card pad grid max-w-[760px] gap-4" data-testid="deploy-panel">
      <p className="muted m-0 text-[14px]">
        Creation code {(a.creation.length - 2) / 2} bytes, sha256 {a.sha256.slice(0, 16)}…. Network: {CHAIN.name} ({CHAIN.id}).
      </p>
      {!wallet.address ? (
        <button type="button" className="nq-btn g w-fit" onClick={open}>
          Connect the owner wallet
        </button>
      ) : !wallet.onChain ? (
        <button type="button" className="nq-btn g w-fit" onClick={wallet.switchNetwork}>
          Switch to {CHAIN.name}
        </button>
      ) : (
        <button type="button" className="nq-btn g w-fit" onClick={deploy} disabled={busy} data-testid="deploy-go">
          {busy ? "Waiting for the receipt…" : "Deploy the ledger"}
        </button>
      )}
      {err ? <p className="note bad m-0">{err}</p> : null}
      {out ? (
        <pre className="pre" data-testid="deploy-out">
          {out}
        </pre>
      ) : null}
      <p className="faint m-0 text-[13px]">Then paste the three lines into DEPLOYED in src/config/contracts.ts, run npm run verify-deployment, and verify the source with the kit in referensi/explorer.</p>
    </div>
  );
}
