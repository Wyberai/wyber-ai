// The platform function gateway (payments for published web apps) is off unless APP_FUNCTIONS=on. Nothing reads app_orders while it is off.
export const appFunctionsEnabled = (): boolean => process.env.APP_FUNCTIONS === 'on'
