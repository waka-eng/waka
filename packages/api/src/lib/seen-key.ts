/** Where the JPEG of a HEIF photo stands in the file store: beside its photo,
 * under the photo's own key. Nothing a person sends can name such a key. */
const SEEN='.seen.jpg';
export const seenKey=(photo:string)=>photo+SEEN;
/** The photo a key belongs to; any other key is its own. */
export const photoOf=(key:string)=>key.endsWith(SEEN)?key.slice(0,-SEEN.length):key;
