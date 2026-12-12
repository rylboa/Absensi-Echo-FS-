/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_TARGET?: 'employee' | 'web';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
