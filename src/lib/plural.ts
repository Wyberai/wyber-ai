// "1 search" but "2 searches". Anything the person reads that puts a number in front of a word goes through here, so a count of one never
// reads as "1 searches".

/** Just the word for this count: word(1, 'click') is "click", word(2, 'click') is "clicks". */
export const word = (n: number, one: string, many: string = `${one}s`): string => (n === 1 ? one : many)

/** The count and the word together: plural(1, 'search', 'searches') is "1 search". */
export const plural = (n: number, one: string, many: string = `${one}s`): string => `${n} ${word(n, one, many)}`
