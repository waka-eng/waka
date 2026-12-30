/** Every word in both languages, for everything after the first screen
 * (`lib/locales` brings it with it). See `messageCatalogs` in `./index`. */
import { holdWords, type MessageKey } from "./index";
import enUsMessages from "./messages/en-US.json";
import koKrMessages from "./messages/ko-KR.json";

/** Neither language may lack a word, or have one the other does not. */
type ExactCatalog<T extends Record<MessageKey, string>> = T & Record<Exclude<keyof T, MessageKey>, never>;
function exactCatalog<T extends Record<MessageKey, string>>(catalog: ExactCatalog<T>): T {
  return catalog;
}

holdWords("en-US", exactCatalog(enUsMessages));
holdWords("ko-KR", exactCatalog(koKrMessages));
