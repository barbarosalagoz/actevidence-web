// The verify page's settings, from the build. Testnet only until the owner approves mainnet.
import type { VerifyConfig } from './checks';

export const TESTNET_PASSPHRASE = 'Test SDF Network ; September 2015';
export const TESTNET_HORIZON = 'https://horizon-testnet.stellar.org';

type VerifyEnv = {
  [K in 'PUBLIC_ENV__API_BASE' | 'PUBLIC_ENV__STELLAR_NETWORK' | 'PUBLIC_ENV__HORIZON_URL']?: string | undefined;
};

/** The build's settings. Each is read by name: the build replaces only named reads, never the whole object. */
export function buildEnv(): VerifyEnv {
  return {
    PUBLIC_ENV__API_BASE: import.meta.env.PUBLIC_ENV__API_BASE,
    PUBLIC_ENV__STELLAR_NETWORK: import.meta.env.PUBLIC_ENV__STELLAR_NETWORK,
    PUBLIC_ENV__HORIZON_URL: import.meta.env.PUBLIC_ENV__HORIZON_URL,
  };
}

export function verifyConfig(env: VerifyEnv): VerifyConfig {
  const network = env.PUBLIC_ENV__STELLAR_NETWORK ?? 'testnet';
  if (network !== 'testnet') throw new Error('The verify page is built for testnet only.');
  return {
    network: 'testnet',
    apiBase: (env.PUBLIC_ENV__API_BASE ?? '').replace(/\/$/, ''),
    horizonUrl: (env.PUBLIC_ENV__HORIZON_URL ?? TESTNET_HORIZON).replace(/\/$/, ''),
    networkPassphrase: TESTNET_PASSPHRASE,
    explorerTxBase: 'https://stellar.expert/explorer/testnet/tx/',
    tomlUrl: '/.well-known/stellar.toml',
  };
}
