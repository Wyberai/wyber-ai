// What a project is built with, and where it can go, for the Developer-view "Technology" card. Everything here is what the product
// does today: every web build is React with Vite, every mobile build is React Native with Expo. Choices that do not exist yet are
// listed as not available, not offered. (The build route ignores the project's framework field, so a "Plain JS" or "Vue" picker
// would not change what is built.)

/** One sentence about tests, CI and the terminal, used by the Technology card, the docs, the blog and the handover post so they cannot disagree. */
export const TESTS_AND_TERMINAL = 'No automated tests or CI are set up on their own: the Write tests and CI action adds a test file and a CI workflow. In Developer mode the editor has a terminal for npm and a fixed list of tools, one command at a time. For anything else, download the project or push it to GitHub.'

export interface TechFacts {
  builtWith: string
  takeItElsewhere: string[]
  notAvailableYet: string[]
  /** What a developer will ask about first: servers, packages, tests. Each line is how the product behaves today. */
  goodToKnow: string[]
}

export function techFacts(projectType: string | null | undefined, flutter = process.env.NEXT_PUBLIC_FLUTTER_EXPORT === 'on'): TechFacts {
  if (projectType === 'mobile') {
    return {
      builtWith: 'React Native with Expo and TypeScript',
      takeItElsewhere: [
        'Download the project as a ZIP and open it in your own editor',
        ...(flutter ? ['Download it as a Flutter project, below (apps built from our templates)'] : []),
        'Push it to your GitHub repository',
      ],
      notAvailableYet: [...(flutter ? [] : ['Flutter']), 'Native Swift or Kotlin'],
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
      'Download it as one HTML file that opens in any browser (React and Tailwind load from a CDN)',
      'Download it as a Vue project, below (websites, and apps built from our templates)',
      ...(projectType === 'website' ? ['Download it as a WordPress theme, below'] : []),
      'Push it to your GitHub repository',
    ],
    notAvailableYet: ['A project written in plain HTML, CSS and JavaScript'],
    goodToKnow: [
      'A standard build runs in the browser and has no server code of its own. Data stays in the browser until you connect Supabase or WyberCloud. A build that needs an outside service (email, SMS, payments, an AI model) also gets serverless functions in the api/ folder. They use your own keys, which you enter in the Go-live checklist, and they only run once the project is deployed to your own Vercel account, not in the editor preview.',
      'You can add npm packages: list them in package.json and import them. The live preview loads packages from a public CDN (esm.sh), so one that needs Node-only features may not run there but can still work after you download the project.',
      TESTS_AND_TERMINAL,
    ],
  }
}
