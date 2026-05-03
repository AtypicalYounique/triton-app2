import { useMemo, useState, useRef } from "react";
import "./styles.css";
import { BRAND } from "./brand";

const TITLE = "Bandwidth & API-Mix Cost Calculator";
const SUB =
  "An independent sizing calculator built around Triton One's published bandwidth-based pricing. Move the sliders to model your monthly call volume, payload size, API mix across Standard RPC, Metaplex, Photon, and Metis, plus Yellowstone gRPC streaming, and see your real monthly cost, no Compute Units, no rigid tiers, no overage tables.";

// Triton One published rates (source: triton.one/pricing)
const RATE_BANDWIDTH_GB = 0.08;          // $0.08 / GB on every product
const RATE_STANDARD_PER_M = 10;          // Standard RPC, indexed accounts, ledger queries
const RATE_METAPLEX_PHOTON_PER_M = 50;   // Metaplex + Photon APIs
const RATE_METIS_PER_M = 80;             // Metis API
const SIMPLE_PAYG_DEPOSIT = 125;         // $125 USD prepaid deposit, valid 12 months

type Addon = "Yellowstone Geyser custom plugin" | "Dedicated Node" | "Titan Prime API" | "Multi-region failover";

function App() {
  const [callsM, setCallsM] = useState(50);                    // monthly RPC calls in millions, 1..2000
  const [payloadKB, setPayloadKB] = useState(8);               // avg KB per response, 1..40
  const [standardShare, setStandardShare] = useState(70);      // % standard RPC
  const [metaplexShare, setMetaplexShare] = useState(15);      // % Metaplex
  const [photonShare, setPhotonShare] = useState(10);          // % Photon
  const [metisShare, setMetisShare] = useState(5);             // % Metis
  const [streamingGB, setStreamingGB] = useState(0);           // Yellowstone gRPC streaming GB/month, 0..5000
  const [chains, setChains] = useState(1);                     // Solana / Sui / Monad / Pythnet count, 1..4
  const [addons, setAddons] = useState<Addon[]>([]);
  const [showResult, setShowResult] = useState(false);
  const [toast, setToast] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  const toggleAddon = (a: Addon) => {
    setAddons((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  // Normalize shares to sum to 100
  const normalized = useMemo(() => {
    const sum = standardShare + metaplexShare + photonShare + metisShare;
    const scale = sum > 0 ? 100 / sum : 1;
    return {
      standard: standardShare * scale,
      metaplex: metaplexShare * scale,
      photon: photonShare * scale,
      metis: metisShare * scale,
    };
  }, [standardShare, metaplexShare, photonShare, metisShare]);

  // Cost calc using Triton's published rates
  const cost = useMemo(() => {
    const totalCalls = callsM * 1_000_000;
    const standardCalls = totalCalls * (normalized.standard / 100);
    const metaplexCalls = totalCalls * (normalized.metaplex / 100);
    const photonCalls = totalCalls * (normalized.photon / 100);
    const metisCalls = totalCalls * (normalized.metis / 100);

    // Bandwidth: payload KB per call, total GB
    const bandwidthGB = (totalCalls * payloadKB * 1024) / (1024 * 1024 * 1024); // bytes -> GB
    const bandwidthCost = (bandwidthGB + streamingGB) * RATE_BANDWIDTH_GB;

    // Per-million tier costs
    const standardCost = (standardCalls / 1_000_000) * RATE_STANDARD_PER_M;
    const metaplexCost = (metaplexCalls / 1_000_000) * RATE_METAPLEX_PHOTON_PER_M;
    const photonCost = (photonCalls / 1_000_000) * RATE_METAPLEX_PHOTON_PER_M;
    const metisCost = (metisCalls / 1_000_000) * RATE_METIS_PER_M;

    const total = bandwidthCost + standardCost + metaplexCost + photonCost + metisCost;
    return {
      total,
      bandwidthGB,
      bandwidthCost,
      standardCost,
      metaplexCost,
      photonCost,
      metisCost,
      standardCalls,
      metaplexCalls,
      photonCalls,
      metisCalls,
    };
  }, [callsM, payloadKB, streamingGB, normalized]);

  // Plan recommendation
  const planRec = useMemo(() => {
    if (cost.total < 200 && callsM < 25 && streamingGB < 50) {
      return { tier: "Simple PAYG", note: `Pay $125 USD upfront, run for up to 12 months. Your modeled cost is ~$${cost.total.toFixed(0)} per month, the deposit covers the first month and rolls over.` };
    }
    if (cost.total < 1500 || streamingGB < 500) {
      return { tier: "Simple PAYG (high-usage)", note: `Stay on Simple PAYG; bandwidth pricing scales linearly. Watch your monthly true-up versus the $125 deposit and refresh as needed.` };
    }
    if (cost.total < 8000 || streamingGB < 2000) {
      return { tier: "Custom PAYG", note: `At $${cost.total.toFixed(0)} per month, ask Triton for Custom PAYG terms, tighter bandwidth pricing and dedicated routing typically unlock better unit economics at this volume.` };
    }
    return { tier: "Dedicated Nodes", note: `At $${cost.total.toFixed(0)} per month and your workload shape, Dedicated Nodes (validator-proximate hardware, isolated capacity, custom Geyser plugins) usually pay back fast versus shared PAYG.` };
  }, [cost.total, callsM, streamingGB]);

  // Add-on fitness scoring
  const addonFitness = useMemo(() => {
    const out: Record<Addon, { score: number; why: string }> = {
      "Yellowstone Geyser custom plugin": {
        score: streamingGB > 200 ? 90 : streamingGB > 50 ? 70 : 35,
        why: streamingGB > 200
          ? "Heavy streaming volume justifies a dedicated Geyser node with your own plugin, tighter latency and no shared-tenant noise."
          : streamingGB > 50
          ? "Some streaming volume, a Geyser plugin earns its keep if you need account write filtering specific to your app."
          : "Low streaming volume, Yellowstone Dragon's Mouth gRPC on shared PAYG is likely enough.",
      },
      "Dedicated Node": {
        score: cost.total > 5000 ? 92 : cost.total > 1500 ? 70 : 30,
        why: cost.total > 5000
          ? "Your modeled spend justifies isolated hardware co-located with validator clusters, predictable latency and no neighbor effects."
          : cost.total > 1500
          ? "Spend is approaching the line where Dedicated starts to pay back, worth quoting against Custom PAYG."
          : "Spend too low to justify Dedicated; Simple PAYG bandwidth pricing is more efficient at this scale.",
      },
      "Titan Prime API": {
        score: cost.metisCost > 200 || streamingGB > 100 ? 85 : 45,
        why:
          cost.metisCost > 200 || streamingGB > 100
            ? "Routing-heavy or streaming-heavy workloads benefit from Titan Prime's gRPC-grade access, included in Simple PAYG with $0.08/GB bandwidth."
            : "Lighter Metis or streaming usage, Titan Prime is still included in PAYG but adds less headline value.",
      },
      "Multi-region failover": {
        score: chains > 1 || cost.total > 1000 ? 80 : 50,
        why:
          chains > 1 || cost.total > 1000
            ? "Multi-chain or production-spend workloads benefit from GeoDNS routing across Triton's 20+ data centres in 15+ cities, with auto-failover included."
            : "Single-chain low-volume workloads can rely on default GeoDNS routing, failover is built in.",
      },
    };
    return out;
  }, [streamingGB, cost.total, cost.metisCost, chains]);

  const onGenerate = () => {
    setShowResult(true);
    setTimeout(() => ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  const onCopy = async () => {
    const lines: string[] = [];
    lines.push(`Triton One Bandwidth & API-Mix Cost Forecast`);
    lines.push(`Modeled monthly cost: $${cost.total.toFixed(0)}`);
    lines.push(`Recommended plan: ${planRec.tier}`);
    lines.push(``);
    lines.push(`Inputs:`);
    lines.push(`  • Monthly RPC calls: ${callsM}M`);
    lines.push(`  • Avg payload: ${payloadKB} KB / call`);
    lines.push(`  • API mix: Standard ${normalized.standard.toFixed(0)}% / Metaplex ${normalized.metaplex.toFixed(0)}% / Photon ${normalized.photon.toFixed(0)}% / Metis ${normalized.metis.toFixed(0)}%`);
    lines.push(`  • Yellowstone gRPC streaming: ${streamingGB} GB/month`);
    lines.push(`  • Chains: ${chains}`);
    lines.push(``);
    lines.push(`Cost breakdown (Triton published rates):`);
    lines.push(`  • Bandwidth (${(cost.bandwidthGB + streamingGB).toFixed(1)} GB @ $0.08/GB): $${cost.bandwidthCost.toFixed(0)}`);
    lines.push(`  • Standard RPC ($10 / 1M): $${cost.standardCost.toFixed(0)}`);
    lines.push(`  • Metaplex ($50 / 1M): $${cost.metaplexCost.toFixed(0)}`);
    lines.push(`  • Photon ($50 / 1M): $${cost.photonCost.toFixed(0)}`);
    lines.push(`  • Metis ($80 / 1M): $${cost.metisCost.toFixed(0)}`);
    lines.push(``);
    lines.push(`Plan note: ${planRec.note}`);
    lines.push(`Simple PAYG requires a $${SIMPLE_PAYG_DEPOSIT} prepaid deposit, valid 12 months.`);
    const text = lines.join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setToast(true);
      setTimeout(() => setToast(false), 1600);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setToast(true);
      setTimeout(() => setToast(false), 1600);
    }
  };

  const reset = () => {
    setCallsM(50);
    setPayloadKB(8);
    setStandardShare(70);
    setMetaplexShare(15);
    setPhotonShare(10);
    setMetisShare(5);
    setStreamingGB(0);
    setChains(1);
    setAddons([]);
    setShowResult(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="wrap">
      <header className="brand-bar">
        <a
          href={BRAND.homepage}
          target="_blank"
          rel="noopener noreferrer"
          className="brand-logo"
          aria-label={BRAND.company}
        >
          <span dangerouslySetInnerHTML={{ __html: BRAND.logoSvg }} />
        </a>
        <span className="brand-chip">Independent calculator</span>
      </header>
      <div className="eyebrow">For Solana operators sizing Triton One · Bandwidth-based</div>
      <h1>{TITLE}</h1>
      <p className="lede">{SUB}</p>

      <div className="card form-card">
        <div className="row">
          <div>
            <label>Monthly RPC calls: <span className="num">{callsM}M</span></label>
            <input type="range" min={1} max={2000} step={1} value={callsM} onChange={(e) => setCallsM(parseInt(e.target.value))} />
          </div>
          <div>
            <label>Avg payload size: <span className="num">{payloadKB} KB</span> / call</label>
            <input type="range" min={1} max={40} step={1} value={payloadKB} onChange={(e) => setPayloadKB(parseInt(e.target.value))} />
          </div>
        </div>

        <div style={{ marginTop: 18 }}>
          <h2 style={{ marginBottom: 10 }}>API mix (must sum to 100)</h2>
          <div className="row">
            <div>
              <label>Standard RPC ($10 / 1M): <span className="num">{standardShare}%</span></label>
              <input type="range" min={0} max={100} step={5} value={standardShare} onChange={(e) => setStandardShare(parseInt(e.target.value))} />
            </div>
            <div>
              <label>Metaplex ($50 / 1M): <span className="num">{metaplexShare}%</span></label>
              <input type="range" min={0} max={100} step={5} value={metaplexShare} onChange={(e) => setMetaplexShare(parseInt(e.target.value))} />
            </div>
          </div>
          <div className="row">
            <div>
              <label>Photon cNFT ($50 / 1M): <span className="num">{photonShare}%</span></label>
              <input type="range" min={0} max={100} step={5} value={photonShare} onChange={(e) => setPhotonShare(parseInt(e.target.value))} />
            </div>
            <div>
              <label>Metis routing ($80 / 1M): <span className="num">{metisShare}%</span></label>
              <input type="range" min={0} max={100} step={5} value={metisShare} onChange={(e) => setMetisShare(parseInt(e.target.value))} />
            </div>
          </div>
          <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 6 }}>
            Normalized: Standard <span className="num">{normalized.standard.toFixed(0)}%</span> · Metaplex <span className="num">{normalized.metaplex.toFixed(0)}%</span> · Photon <span className="num">{normalized.photon.toFixed(0)}%</span> · Metis <span className="num">{normalized.metis.toFixed(0)}%</span>
          </div>
        </div>

        <div className="row" style={{ marginTop: 18 }}>
          <div>
            <label>Yellowstone gRPC streaming: <span className="num">{streamingGB} GB</span> / month</label>
            <input type="range" min={0} max={5000} step={50} value={streamingGB} onChange={(e) => setStreamingGB(parseInt(e.target.value))} />
          </div>
          <div>
            <label>Chains served: <span className="num">{chains}</span> (Solana / Sui / Monad / Pythnet)</label>
            <input type="range" min={1} max={4} step={1} value={chains} onChange={(e) => setChains(parseInt(e.target.value))} />
          </div>
        </div>

        <div style={{ marginTop: 18 }}>
          <label>Add-ons under consideration</label>
          <div className="pillgroup">
            {(["Yellowstone Geyser custom plugin", "Dedicated Node", "Titan Prime API", "Multi-region failover"] as Addon[]).map((a) => (
              <button key={a} className={"pill " + (addons.includes(a) ? "active" : "")} onClick={() => toggleAddon(a)} type="button">
                {a}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, marginTop: 18, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn" onClick={onGenerate}>Generate forecast</button>
          <button className="btn secondary" onClick={reset}>Reset</button>
        </div>
      </div>

      {showResult && (
        <div ref={ref}>
          <div className="card">
            <div className="score-block">
              <div style={{ minWidth: 96 }}>
                <div style={{ fontSize: 32, fontWeight: 700, fontFamily: "var(--font-display)", color: "var(--accent)", lineHeight: 1 }}>
                  ${cost.total.toFixed(0)}
                </div>
                <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 4 }}>per month</div>
              </div>
              <div>
                <div className="tag">{planRec.tier}</div>
                <h2 style={{ marginTop: 8 }}>Modeled monthly cost on Triton One</h2>
                <div style={{ color: "var(--muted)", fontSize: 13, lineHeight: 1.55 }}>{planRec.note}</div>
              </div>
            </div>
          </div>

          <div className="card">
            <h2>Cost breakdown (Triton published rates)</h2>
            <div className="topic-row">
              <span>Bandwidth: {(cost.bandwidthGB + streamingGB).toFixed(1)} GB @ $0.08 / GB</span>
              <span className="num">${cost.bandwidthCost.toFixed(0)}</span>
            </div>
            <div className="topic-row">
              <span>Standard RPC: {(cost.standardCalls / 1_000_000).toFixed(1)}M calls @ $10 / 1M</span>
              <span className="num">${cost.standardCost.toFixed(0)}</span>
            </div>
            <div className="topic-row">
              <span>Metaplex: {(cost.metaplexCalls / 1_000_000).toFixed(1)}M calls @ $50 / 1M</span>
              <span className="num">${cost.metaplexCost.toFixed(0)}</span>
            </div>
            <div className="topic-row">
              <span>Photon: {(cost.photonCalls / 1_000_000).toFixed(1)}M calls @ $50 / 1M</span>
              <span className="num">${cost.photonCost.toFixed(0)}</span>
            </div>
            <div className="topic-row">
              <span>Metis: {(cost.metisCalls / 1_000_000).toFixed(1)}M calls @ $80 / 1M</span>
              <span className="num">${cost.metisCost.toFixed(0)}</span>
            </div>
            <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 12, lineHeight: 1.55 }}>
              Triton's pricing model: bandwidth-based at $0.08 per GB on every product, plus per-million tiers by API. No Compute Units, no rigid request caps, no overage tables. Simple PAYG requires a ${SIMPLE_PAYG_DEPOSIT} prepaid deposit, valid 12 months. Custom PAYG and Dedicated Nodes are quote-based.
            </div>
          </div>

          <div className="card">
            <h2>Comparison vs Compute Unit (CU) model providers</h2>
            <div style={{ color: "var(--muted)", fontSize: 14, lineHeight: 1.6 }}>
              CU-model providers charge by weighted method cost (e.g. eth_call 26 CUs, eth_getLogs 75 CUs, debug_traceTransaction 309 CUs) at roughly $0.40 per 1M CUs. Translating your call volume to that model:
              {(() => {
                // Rough approximation: avg 35 CUs per Solana RPC call (mix of getAccountInfo, getTransaction, getProgramAccounts)
                const avgCu = 35;
                const totalCuM = (callsM * avgCu); // in millions of CUs
                const cuCost = totalCuM * 0.4;
                const diff = cost.total - cuCost;
                const cheaper = diff < 0;
                return (
                  <div style={{ marginTop: 8 }}>
                    Estimated equivalent CU cost: <span className="num">${cuCost.toFixed(0)}</span> per month (~{totalCuM.toFixed(0)}M CUs at $0.40 / 1M).
                    <br />
                    <strong>{cheaper ? "Triton is cheaper by" : "Triton is more expensive by"} ${Math.abs(diff).toFixed(0)} / month</strong> at this volume and mix. Actual outcome depends on your real payload size, Triton wins on small-payload, high-call workloads and on streaming, while CU providers can win on heavy trace and debug workloads where CU weights happen to map well to your call shape.
                  </div>
                );
              })()}
            </div>
          </div>

          <div className="card">
            <h2>Add-on fitness</h2>
            <ul className="ticks">
              {(Object.keys(addonFitness) as Addon[]).map((a) => (
                <li key={a}>
                  <strong>{a} ({addonFitness[a].score}/100).</strong> {addonFitness[a].why}
                </li>
              ))}
            </ul>
          </div>

          <div className="row">
            <div className="card tight">
              <h2>What this suggests</h2>
              <div style={{ color: "var(--muted)", fontSize: 14, lineHeight: 1.6 }}>
                Where Triton's bandwidth-based pricing maps onto your actual workload. The model uses Triton's published numbers ($0.08/GB, $10/$50/$80 per million by API tier), no estimated multipliers, no hidden bundles.
              </div>
            </div>
            <div className="card tight">
              <h2>What this does not prove</h2>
              <div style={{ color: "var(--muted)", fontSize: 14, lineHeight: 1.6 }}>
                That Triton hits your specific p99 in your specific region, or that your real call mix matches the slider settings above. Measure your actual GB and per-API call counts on your current provider for a week before comparing.
              </div>
            </div>
          </div>

          <div className="card actions-card">
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button className="btn" onClick={onCopy}>Copy this forecast</button>
              <button className="btn secondary" onClick={() => window.print()}>Download PDF</button>
              <button className="btn secondary" onClick={reset}>Reset and try again</button>
            </div>
          </div>
        </div>
      )}

      <div className="footer-note">
        This is a directional, pattern-based calculator built around Triton One's publicly documented pricing (Simple PAYG, Custom PAYG, Dedicated Nodes; $0.08/GB bandwidth; $10 per million Standard RPC calls; $50 per million Metaplex and Photon calls; $80 per million Metis calls; $125 prepaid deposit valid 12 months). It does not measure your real bill. Treat it as a sizing aid, not a quote.
        <div className="branding">Built as a value-first artifact. No accounts, no data collected, runs locally in your browser.</div>
      </div>

      <footer className="attribution">{BRAND.attribution}</footer>

      <div className={"toast " + (toast ? "show" : "")}>Forecast copied to clipboard</div>
    </div>
  );
}

export default App;
