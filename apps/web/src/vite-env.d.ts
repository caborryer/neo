/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  /** "true" registra el service worker también en desarrollo (HU-37). */
  readonly VITE_ENABLE_SW?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
