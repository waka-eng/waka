# Navigation and interaction model: what praised apps do, and a model for Waka

*2026-12-06. Extends [`navigation-best-practices.md`](navigation-best-practices.md) (the back glyph) to the whole model.*

**Sourcing.** HIG quotes are verbatim from Apple's page data. App facts are linked; help.openai.com, linear.app, m3.material.io and phonearena.com were unreachable, so those come from search extracts. **(GK)** = general knowledge, not re-checked screen by screen.

---

## 1. App by app

| App | Top level | Drill-in | Create | Settings |
|---|---|---|---|---|
| **Threads** | Five icon-only bar items ([WABetaInfo](https://wabetainfo.com/whatsapp-is-rolling-out-a-minimal-design-for-the-tab-bar-on-ios/)). Since July 2025 an envelope (DMs) is in the bar and Search sits top-right ([Yahoo](https://tech.yahoo.com/social-media/articles/threads-finally-getting-very-basic-175800897.html), [TechCrunch](https://techcrunch.com/2025/07/01/threads-launches-its-own-dm-inbox-as-app-moves-further-away-from-instagram/)). The + is mid-bar and opens a sheet **(GK)**. | Push from the right. ‹ top-left plus edge swipe **(GK)** | Full-height sheet. **Cancel** top-left, **Post** bottom-right on the keyboard **(GK)**. Swipe-down or Cancel → *Save draft / Discard*. Drafts reopen from the compose button ([PhoneArena](https://www.phonearena.com/news/threads-officially-rolls-out-saved-drafts-and-taking-photos-from-inside-the-app_id156108), [SMT](https://www.socialmediatoday.com/news/threads-expands-drafts-on-mobile/732705/)) | Profile → menu top-right → pushed list **(GK)** |
| **Instagram** | Since late 2025: Home, Reels, **DMs centre**, Search, Profile. You can swipe between tabs ([Meta](https://about.fb.com/news/2025/09/in-india-instagram-debuts-a-reels-first-experience-for-its-mobile-app/), [Minter](https://minter.io/blog/instagram-launches-new-app-navigation-system-update/)). Create moved top-left (one source, [Inrō](https://www.inro.social/blog/instagram-tabs-new-layout-2025)) and was called "more hidden" ([Creative Bloq](https://www.creativebloq.com/design/social-media/instagrams-latest-design-change-exposes-a-much-bigger-issue)) | Push, ‹ top-left **(GK)** | Full-screen camera: X top-left, Next top-right **(GK)** | Profile → ≡ → pushed **(GK)** |
| **Apple Notes (iOS 26)** | Folders → list. No tab bar. **Search is always visible at the bottom**, compose beside it. It used to be pull-down ([MacRumors](https://www.macrumors.com/guide/ios-26-notes-app-reminders-app/)) | Push, back top-left. The search bar *morphs* into the format toolbar ([MacStories](https://www.macstories.net/stories/ios-and-ipados-26-the-macstories-review/3)) | Bottom-right button | In the system Settings app |
| **Apple Journal** | One timeline, no tab bar, + bottom-centre **(GK)** | Sheet **(GK)** | Sheet, Cancel/Done **(GK)** | Moved to the system Settings app ([heise](https://heise.de/-10453477)) |
| **Things 3** | No tab bar. **Magic Plus** FAB bottom-right, *dragged* to where the item goes ([Cultured Code](https://culturedcode.com/things/support/articles/2803582/), [MacStories](https://www.macstories.net/reviews/things-3-beauty-and-delight-in-a-task-manager/)) | List pushes. A to-do expands in place **(GK)** | Inline at the drop point | Row at the foot of the home list **(GK)** |
| **Day One** | Tabs Journals / Prompts / More, plus a tinted **+** that opens an entry directly. Long-press for options ([release](https://dayoneapp.com/releases/major-navigation-update-with-journals-more-tab/), [notes](https://dayoneapp.com/guides/release-notes/ios-release-notes/)) | Push **(GK)** | Full-screen editor, Done **(GK)** | More tab |
| **Arc Search** | Three bottom buttons. Swipe along the bar to change tabs. The bar collapses on scroll | Swipe right is back, but on the first page it **archives the tab**, the reviewers' main complaint ([TidBITS](https://tidbits.com/2024/02/15/arc-gains-instant-links-tab-grouping-and-arc-search-iphone-app/), [MacStories](https://www.macstories.net/reviews/arc-search-for-iphone/)) | Search field | Menu |
| **Pinterest** | Labelled tabs Home / Search / Create / Inbox / Saved **(GK)** | Closeup pushes, floating ‹ top-left **(GK)** | **Save** at the bottom of the closeup → board picker. Long-press is a shortcut ([help](https://help.pinterest.com/en/article/save-pins-on-pinterest)) | Profile → gear **(GK)** |
| **Are.na** | Five *unlabelled* icons, criticised because three are circled and two are not ([Pratt IxD](https://ixd.prattsi.org/2026/02/design-critique-are-na-ios-app-2/)) | Push | + → connect | Avatar |
| **Airbnb** | Labelled tabs Explore / Wishlists / Trips / Messages / Profile **(GK)**. Since 2025, a Homes / Experiences / Services switch at the top ([Airbnb](https://news.airbnb.com/product-releases/airbnb-2025-summer-release/)) | Push. **Floating circular ‹** over the photo. Price bottom-left, **Reserve** bottom-right **(GK)** | Filters sheet: X top-left, "Show N homes" bottom-right **(GK)** | Profile → pushed |
| **Linear** | Custom bottom toolbar since October 2025, with "Create Issue at the top of every screen". It is custom because the iOS 26 tab bar's shape cannot be changed ([changelog](https://linear.app/changelog/2025-10-16-mobile-app-redesign), [Linear](https://linear.app/now/linear-liquid-glass)) | Push **(GK)** | Sheet | Profile |

**Chat apps.**
- **Classic layouts.** Both apps open the sidebar from a top-left icon or by swiping right. ChatGPT's new chat is a top-right compose icon **(GK)**. Claude's New Chat sits inside the sidebar ([iPhone Life](https://iphonelife.com/content/how-to-start-new-conversation-ai)).
- **Both moved to bottom bars in November 2026:**
  - **ChatGPT:** Home + More/Explore with pinnable tools. "Start a new chat from Home". Settings via sidebar → profile ([OpenAI help](https://help.openai.com/en/articles/20001723)).
  - **Claude:** a custom bar with Chat / Projects / Code / Artifacts. You can swipe across the bar, and long-pressing a tab lists recents above it. Search sits at the *bottom* of the sidebar. The team rejected the system tab bar "to draw more attention to the message input field" ([Design Compass](https://designcompass.org/en/2026/11/23/claude-mobile-app-tab-bar-redesign/)).
- **Neither has a back button inside a conversation.** Chats are swapped, not stacked, and the input is the one anchor.

**Search.** "In the Notes app, a search field is in the bottom toolbar … In apps that use tab bars, like Photos and Apple TV, search is a dedicated tab" ([HIG Searching](https://developer.apple.com/design/human-interface-guidelines/searching)). Lists return home through a tab or the back control. Re-tapping a tab scrolls to the top **(GK)**.

**Sign-in (mostly GK).**
- **ChatGPT:** stacked full-width Apple, Google and email buttons, plus Log in ([guide](https://windowsreport.com/chatgpt-login-guide-for-app-desktop-browser/)).
- **Claude:** Google and Apple, then an email field with a **full-width "Continue with email"**.
- **Airbnb:** one "Log in or sign up" screen. A phone field and a filled Continue come first, then "or", then outlined full-width Email, Apple, Google and Facebook.
- **Threads:** "Log in with Instagram" is filled. Email or phone sign-up is rolling out ([Open Terms Archive](https://opentermsarchive.org/en/memos/threads-expands-profile-creation-beyond-instagram-users/)).
- **Apple:** "Make a Sign in with Apple button no smaller than other sign-in buttons, and avoid making people scroll to see the button" ([HIG](https://developer.apple.com/design/human-interface-guidelines/sign-in-with-apple)).

---

## 2. Shared rules

1. **Peers are tabs or one home, never a back-stack.** "Use a tab bar to support navigation, not to provide actions" ([HIG](https://developer.apple.com/design/human-interface-guidelines/tab-bars)). Apps built around one object (Notes, Journal, Things) have **no tab bar**.
2. **Drilling in pushes sideways.** Back reverses it, and the edge swipe is a free synonym.
3. **Creation is a sheet that rises.** On iOS 26 it "morph[s] out of" its button ([WWDC25 323](https://developer.apple.com/videos/play/wwdc2025/323/)). It is dismissed by swiping down or Cancel, with a save option if content would be lost ([HIG Modality](https://developer.apple.com/design/human-interface-guidelines/modality)).
4. **There is one persistent create action within thumb reach.** It is a centre item, a bottom-right FAB, or the input itself. Instagram's top-left Create is the counter-example.
5. **In a chat, the conversation is home.** History is a list, new chat is a button, and there is no back.
6. **Search sits at the bottom or as a tab.**
7. **Sign-in uses equal stacked buttons, with exactly one filled.** Email is a button, and one "Continue" door covers both sign-up and log-in.
8. **Settings is a pushed list or a sheet.** It is never a destination of its own.
9. **One exit per surface, and one sheet at a time.** "Avoid showing all three buttons — Cancel, Done, and Back — together"; "Display only one sheet at a time" ([HIG Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets)).
10. **Motion encodes hierarchy.** Sideways means deeper, and vertical means temporary. Unlabelled novel icons (Are.na) and gestures with hidden side effects (Arc) are the failures.

**Collisions with the founder's laws.**

| Rule | Conflict | Resolution |
|---|---|---|
| 2, 3: back and Cancel top-left | *"most actions are usually in the center or towards the bottom"*; the top-left X was rejected in 2026-11 | Every exit goes in the **bottom-left slot of the bar line**. Precedents: Safari, Threads' Post, Notes' search. Edge swipe catches top-left habits. |
| 1: tab bar | Calm, single-creature home | Use the Notes, Journal and Things model with no tab bar. |
| 3: morph from the button | "Motion explains" | Agrees: the morph shows the sheet's origin. Keep it short. |
| Bars minimise on scroll | "The world never moves unless the user moved it" | Refuse. |
| Swiping between tabs (Instagram) | Same law | Refuse. A horizontal swipe means back, nothing else. |
| Draft prompt (Threads) | "Fading never deletes" | **Keep drafts silently.** Nothing is lost, so there is nothing to confirm. |

---

## 3. Proposed model for Waka

### (a) Structure: hub and spoke, no tab bar

**Home** (the creature) is the only root.
- **Bottom bar:** the **Save an inspiration** pill sits centre and is the only create action. **Chat** is on the right.
- **Above the bar:** the **handle**.
- **Corners and star:** Connect and Settings are rare actions, so they keep the corners. The star opens Principles.

Every other surface is a **room** or a **sheet**, and its kind fixes both its motion and its exit.

### (b) Entry and exit

| Destination | Kind | Enter | Leave |
|---|---|---|---|
| **Saves** | Drawer (vertical) | Pull or tap the handle | **⌄** bottom-left, or pull down at the top of the scroll |
| **Saved note** | Room | Tap a save | **‹** bottom-left, or edge swipe → Saves |
| **Days** | Room | A "Days" control in Saves' bar line | **‹** → Saves |
| **Compose** | Sheet, morphs out of the pill | Tap the pill | **⌄**, or swipe down. The draft is kept |
| **Chat** | Room | Chat button | **‹** → Home |
| **Past chats** | Room | From inside Chat (see d) | **‹** → Chat |
| **Principles / Connect / Settings** | Sheet | Star / corner icon | **⌄**, swipe down, or tap the scrim |

- **Saves** is the only drawer that holds rooms. Notes push sideways inside it.
- **Never a sheet on a sheet.**
- **One handler per surface.** The glyph, gestures, Android back, Esc and browser Back all call the same function ([best-practices §5](navigation-best-practices.md)).

### (c) Compose

Compose is a full-height sheet with its bar line riding on the keyboard: `[⌄] · photo · mic · [Save]`.
- **Save** is bottom-right, Threads' Post position. It is the only filled control and stays disabled while the sheet is empty.
- **Dismissing keeps the draft silently.** The pill shows a faint draft state and reopens it.
- **No title text at the top.** The HIG warns that top-leading text "looks like a page or app title".

### (d) Chat and past chats

- **The chat bar line** is `[‹] [input] [send]`.
- **No drawer for past chats.** The user scrolls up past the first message, and the scroll ends in one row, **"Earlier chats ›"**, which pushes the Past chats room. Opening a chat there pushes it, and ‹ walks back.
- **New chat has no button.** Opening Chat after a long idle starts fresh, and Past chats carries one bar-line action, **Start a new chat**.

### (e) Sign-in

1. **The creature**, small and dim, in the upper third, with one line of copy.
2. **Three equal full-width buttons** at the bottom:
   - **Continue with Apple:** filled on iOS. On Android and web, Google is the filled one.
   - **Continue with Google.**
   - **Continue with email:** outlined, and a **button, not a link**.
3. **Terms** in small type below.

There is no separate sign-up or log-in. The email step is a room, and ‹ returns to the three buttons.

### (f) One vocabulary

| Motion | Means | Exit | Gesture |
|---|---|---|---|
| **Sideways push** (~240 ms) | Deeper into the same thing | ‹ in the bottom-left slot | Edge swipe that tracks the finger |
| **Vertical rise** (~280 ms, morphs from its button) | A temporary task, or the drawer | ⌄ in the bottom-left slot | Pull down that tracks the finger |
| **In place** (light only) | A state change: a save lands, top of mind updates | none | none |

**Constraints on all three:**
- Every motion is caused by a press or a drag.
- No bar hides on scroll, there is no swipe between peers, and there is no parallax.
- Reduced motion turns travel into a crossfade.
- On every non-home surface, the bottom-left slot holds the exit and the right side holds the one primary action.

**Ship order:**
1. One `close()` per surface, wired to every input.
2. Room and sheet classes, with two transitions.
3. Silent compose drafts.
4. "Earlier chats".
5. The three-button sign-in.
6. Edge-swipe tracking last, because WKWebView does not provide it.
