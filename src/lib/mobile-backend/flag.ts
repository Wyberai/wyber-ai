/** Server-only switch for the phone-app backend (default OFF): MOBILE_BACKEND=on. It turns on /api/mobile-backend and, for new phone apps, sign-in, cloud-saved data, push, links and integrations. Off: phone apps are built exactly as before. */
export const mobileBackendEnabled = (): boolean => process.env.MOBILE_BACKEND === 'on'
