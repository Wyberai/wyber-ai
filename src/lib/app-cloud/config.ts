// The built-in database for customers' apps: a separate Supabase project that holds app data only, never WyberAi's own.
// Off unless NEXT_PUBLIC_APP_CLOUD=on and the three server settings are present.

/** Stands where a Supabase public key would, in the generated app. It opens nothing: every request is checked by the server. */
export const APP_CLOUD_KEY = 'sb_publishable_wyberappcloud'

export const appCloudOffered = () => process.env.NEXT_PUBLIC_APP_CLOUD === 'on'

export const appCloudReady = () =>
  appCloudOffered() && !!process.env.APP_CLOUD_SUPABASE_URL && !!process.env.APP_CLOUD_SERVICE_KEY && (process.env.APP_CLOUD_SECRET?.length ?? 0) >= 32

export const appCloudPath = (projectId: string) => `/api/app-cloud/${projectId}`

type Files = Record<string, { content?: string } | string | undefined>

/** True when this project's own sign-in kit points at the built-in database. */
export const usesAppCloud = (files: Files, projectId: string) =>
  ['src/wyber-login/config.ts', 'wyber-login/config.ts'].some(p => {
    const v = files?.[p]
    return (typeof v === 'string' ? v : v?.content ?? '').includes(appCloudPath(projectId))
  })
