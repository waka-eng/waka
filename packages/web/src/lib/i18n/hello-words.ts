/** The first screen's own words, in both languages, and no others: its language
 * can be changed there, at once. `hello.json` is copied out of the catalogues by
 * `scripts/cut-hello.py`; `test/first-hello.test.tsx` fails when a sentence was
 * changed there and not copied, and when the hello says one that is not here. */
import hello from "./messages/hello.json";
import { holdWords } from "./index";

holdWords("en-US", hello["en-US"]);
holdWords("ko-KR", hello["ko-KR"]);
