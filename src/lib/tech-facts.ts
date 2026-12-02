// What a project is built with, and where it can go, for the Developer-view "Technology" card. Everything here is what the product
// does today: every web build is React with Vite, every mobile build is React Native with Expo. Choices that do not exist yet are
// listed as not available, not offered. (The build route ignores the project's framework field, so a "Plain JS" or "Vue" picker
// would not change what is built.)

export interface TechFacts {
  builtWith: string
  takeItElsewhere: string[]
  notAvailableYet: string[]
  /** What a developer will ask about first: servers, packages, tests. Each line is how the product behaves today. */
  goodToKnow: string[]
}

export function techFacts(projectType: string | null | undefined): TechFacts {
  if (projectType === 'mobile') {
    return {
      builtWith: 'React Native with Expo and TypeScript',
      takeItElsewhere: ['Download the project as a ZIP and open it in your own editor', 'Push it to your GitHub repository'],
      notAvailableYet: ['Flutter', 'Native Swift or Kotlin'],
      goodToKnow: [
        'The preview in the editor shows the app in your browser. To run it on a phone, use WyberAi Go or an APK build.',
        'There is no server code of its own: data stays on the phone until you connect a database.',
        'No automated tests or CI are set up. Download it or push it to GitHub to add your own.',
      ],
    }
  }
  return {
    builtWith: 'React 18 with Vite, TypeScript and Tailwind CSS',
    takeItElsewhere: [
      'Download the project as a ZIP and open it in your own editor',
      'Download it as a Next.js (TypeScript) project, below',
      'Push it to your GitHub repository',
    ],
    notAvailableYet: ['Plain HTML, CSS and JavaScript', 'Vue', 'WordPress (there is no WordPress theme export yet)'],
    goodToKnow: [
      'The app runs in the browser and has no server code of its own (no API routes or scheduled jobs). Data stays in the browser until you connect Supabase or WyberCloud, and payments or email need a connector.',
      'You can add npm packages: list them in package.json and import them. The live preview loads packages from a public CDN (esm.sh), so one that needs Node-only features may not run there but can still work after you download the project.',
      'No automated tests or CI are set up, and there is no terminal in the editor. Download the project or push it to GitHub to run your own.',
    ],
  }
}
