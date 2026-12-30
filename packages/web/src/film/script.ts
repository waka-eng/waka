/** THE WORDS OF A FILM, in the order they are seen: whose it is, the lines that go by, and the one still to come, said large at the end. */
export interface FilmRow { heading: string | null; words: string }
export interface FilmScript { opens: string; label: string; rows: readonly FilmRow[]; scene: string }

/** The same film in words, for whoever hears it. */
export const filmInWords = (script: FilmScript): string[] => [script.opens, ...script.rows.flatMap(({ heading, words }) => heading ? [heading, words] : [words]), ...(script.label !== script.opens ? [script.label] : []), script.scene];
