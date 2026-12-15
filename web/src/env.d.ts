/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly NEXT_PUBLIC_SUPABASE_URL?: string;
  readonly NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
  readonly NEXT_PUBLIC_DASH_URL?: string;
  readonly NEXT_PUBLIC_LXC_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Carbon icon descriptors (`@carbon/icons/es/<name>/<size>.js`). */
declare module '@carbon/icons/es/*' {
  const icon: import('./carbon/Icon').CarbonIconDescriptor;
  export default icon;
}
