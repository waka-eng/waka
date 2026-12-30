/** Both languages at once, as a test's first line has them. The app brings them one
 * at a time (`src/lib/i18n/words.ts`). */
import { holdLanguage } from "../../src/lib/i18n/index";
import en from "../../src/lib/i18n/messages/en-US.json";
import ko from "../../src/lib/i18n/messages/ko-KR.json";

holdLanguage("en-US", en);
holdLanguage("ko-KR", ko);
