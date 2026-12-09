// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
export const METRIC_CHAIN_POLICY = 'metric-chain-v1';
export const METRIC_CATALOG_REVISION = 'kaisen-2026-10-12';
export const CHAIN_EPS = 0.0001;
export const CHAIN_LIMITS = Object.freeze({ components: 128, vertices: 12000, seats: 2048, proposals: 40000, operations: 5000000, constructionMs: 6000, auditMs: 2000 });
