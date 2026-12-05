// /uae-consult replicates /consult exactly: a second URL for the same page so the UAE Meta campaign has its own path to
// track, and so ad reviewers and link checkers always see the same page wherever they load it from. Not a second page to
// maintain. See src/app/us-consulting/page.tsx and src/app/india-consult/page.tsx for the identical pattern.
export { metadata } from '../consult/page'
export { default } from '../consult/page'
