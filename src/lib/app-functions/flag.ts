// The platform function gateway (payments for published web apps) is off unless NEXT_PUBLIC_APP_FUNCTIONS=on. Nothing reads app_orders while it is off.
export const appFunctionsEnabled = (): boolean => process.env.NEXT_PUBLIC_APP_FUNCTIONS === 'on'
