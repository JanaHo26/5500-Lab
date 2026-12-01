/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Dev access token from `npm run token` (root). Lives in client/.env.local, never committed. */
  readonly VITE_API_TOKEN?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
