// Small things the browser side and the server side both need. Kept free of anything heavy so a page can import it.
export const FORMS_ENDPOINT = 'https://wyberai.com/api/app-forms'
export const agentEndpoint = (projectId: string) => `https://wyberai.com/api/site-agent/${projectId}`
