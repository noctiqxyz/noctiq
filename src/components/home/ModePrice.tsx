"use client";

import { useChain } from "@/components/site/useChain";

/* ETH amount with its USD value from Chainlink ETH/USD on Robinhood Chain (feed time shown), or the ETH amount alone. */
export function EthUsd({ wei }: { wei: bigint }) {
  const { data } = useChain();
  const eth = Number(wei) / 1e18;
  if (!data?.ethUsd) return <span className="faint">USD value: reading Chainlink ETH/USD…</span>;
  const usd = eth * data.ethUsd.price;
  const at = new Date(data.ethUsd.updatedAt * 1000).toISOString().slice(0, 16).replace("T", " ");
  return (
    <span className="faint">
      ≈ ${usd < 0.01 ? usd.toFixed(4) : usd.toFixed(2)} at ETH/USD {data.ethUsd.price.toLocaleString("en-US", { maximumFractionDigits: 2 })} (Chainlink, {at} UTC)
    </span>
  );
}
