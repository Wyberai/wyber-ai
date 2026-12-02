// What a project is built with, and where it can go, for the Developer-view "Technology" card. Everything here is what the product
// does today: every web build is React with Vite, every mobile build is React Native with Expo. Choices that do not exist yet are
// listed as not available, not offered. (The build route ignores the project's framework field, so a "Plain JS" or "Vue" picker
// would not change what is built.)

export interface TechFacts {
  builtWith: string
  takeItElsewhere: string[]
  notAvailableYet: string[]
}

export function techFacts(projectType: string | null | undefined): TechFacts {
  if (projectType === 'mobile') {
    return {
      builtWith: 'React Native with Expo and TypeScript',
      takeItElsewhere: ['Download the project as a ZIP and open it in your own editor', 'Push it to your GitHub repository'],
      notAvailableYet: ['Flutter', 'Native Swift or Kotlin'],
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
  }
}
