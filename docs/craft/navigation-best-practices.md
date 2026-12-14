# Navigation best practices: back, close, and the bottom bar

*Research for the founder's question: "instead of back text, should we use < button for all?" Dated 2026-12-06. Short answer: yes, use a chevron glyph. Keep it bottom-left on the bar line, in the same slot on every surface. Sheets get a different glyph because they are a different motion.*

---

## 1. Platform standards

**Apple HIG, Toolbars → Navigation** ([link](https://developer.apple.com/design/human-interface-guidelines/toolbars)):

> "Use the standard Back and Close buttons. People know that the standard Back button lets them retrace their steps through a hierarchy of information, and the standard Close button closes a modal view. **Prefer the standard symbols for each, and don't use a text label that says Back or Close.** If you create a custom version of either, make sure it still looks the same, behaves as people expect, … and ensure you consistently implement it throughout your app."

The page's "incorrect" illustration is a capsule that holds the chevron *and* the word "Back". That is close to what Waka ships today. In iOS 26 (Liquid Glass) the system back button is a bare chevron in a glass circle, and the previous screen's title no longer appears by default.

Apple also says: "Prefer simple, recognizable symbols for items instead of text, except for actions like edit that aren't well-represented by symbols." It places back at the **leading edge** of the top toolbar: "Elements that let people return to the previous document … appear at the far leading edge."

**Apple HIG, Sheets** ([link](https://developer.apple.com/design/human-interface-guidelines/sheets)):

> "The Back button lets people navigate to a previous step … **It isn't intended to dismiss a sheet.**"
> "Support swiping to dismiss a sheet. People expect to swipe vertically to dismiss a sheet instead of tapping a dismiss button."
> "Avoid using a label that might mislead people into thinking that the sheet is part of a hierarchical navigation interface."

**Apple HIG, Modality** ([link](https://developer.apple.com/design/human-interface-guidelines/modality)):

> "Always give people an obvious way to dismiss a modal view … in iOS … people typically expect to find a button in the top toolbar or swipe down."

**Material / Android:**
- **Top app bar.** The navigation icon is optional and "aligned on the left of the bar". It can be a menu icon, an up arrow, or a back arrow ([material.io, top app bar](https://material.io/components/app-bars-top)).
- **Bottom app bar.** The old guidance said: "Provide navigation outside of a bottom app bar that allows users to return to the previous app screen" ([material.io, bottom app bar](https://material.io/components/app-bars-bottom)). In M3 Expressive (2025) the bottom app bar is deprecated in favour of docked and floating toolbars ([9to5Google](https://9to5google.com/2025/05/18/material-3-expressive-toolbars/)).
- **System back.** System back "appears in the system navigation bar at the bottom of the screen"; Up "appears in the app bar at the top" ([Android navigation principles](https://developer.android.com/guide/navigation/principles)). Today system back is mostly a gesture.
- **Predictive back.** This shows a preview of the destination while the user swipes. It is on by default for apps targeting Android 16 / API 36, and `onBackPressed` and `KEYCODE_BACK` are then ignored ([Android 16 behaviour changes](https://developer.android.com/about/versions/16/behavior-changes-16), [predictive back](https://developer.android.com/guide/navigation/custom-back/predictive-back-gesture)).

**Convention, plainly:** both platforms put the in-app back control **top-left**. Sheets are closed by **swiping down** plus a top-bar button (X / Cancel / Done). The system back gesture lives at the edge (Android) or is a left-edge swipe (iOS).

## 2. Reachability and labels

- **Hoober's thumb studies.** He made 1,333 observations of people holding phones. 49% used one hand, and many changed grip mid-task. When they could, people moved content toward the **centre** before tapping it ([UXmatters, 2013](https://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php)). Hoober has since called the popular green-to-red "thumb zone" heat map wrong. The corners are the weak spots, both top and bottom.
- **NN/g on bottom sheets** calls "bottom = more reachable" "a common (but largely incorrect) rationale", because grips vary and the middle of the screen is easiest to tap ([NN/g, Bottom Sheets](https://www.nngroup.com/articles/bottom-sheet/)). Bottom placement is still defensible, but argue for it on **consistency and one control zone**, not reachability.
- **NN/g on competing exits.** When an on-screen Back, the system Back and a Close button all compete, users pick the "wrong" one ([NN/g, Accidental overlay dismissal](https://www.nngroup.com/articles/accidental-overlay-dismissal/)). This is the evidence behind the founder's complaint about "so many ways to go back".
- **NN/g on icon usability.** "Icon labels should be visible at all times … For navigation icons, labels are particularly critical." Only a handful of icons are near-universal ([NN/g, Icon Usability](https://www.nngroup.com/articles/icon-usability/)). In practice the back chevron is one of that handful, because every iOS and Android app has trained it. NN/g's labelling rule matters for *novel* icons. A left chevron is not novel.

## 3. Apps people praise

Checked in sources: Safari and Arc Search. The other entries describe current public builds from general knowledge and were not re-checked screen by screen.

| App | Back / exit | Glyph or word | Sheets / modals |
|---|---|---|---|
| **Safari iOS 15–26** | **Bottom-left** of the bottom bar, plus edge swipe | ‹ › glyphs | Tab overview and share are sheets, closed by swiping down |
| **Arc Search** | Back hidden in a bottom menu, plus swipe | — | Reviewers flag the missing visible back as its main flaw ([MacStories](https://www.macstories.net/reviews/arc-search-for-iphone/)) |
| Threads / Instagram | Top-left | Chevron | Comments and share are sheets (swipe down); stories use X |
| ChatGPT / Claude apps | No back. A sidebar icon sits top-left; the composer is at the bottom | Glyph | Settings is a sheet with X / Done |
| Apple Notes, Bear, Things 3, Craft, Linear | Top-left, plus edge swipe | Chevron (Notes drops the title in iOS 26) | Editors and pickers are sheets (swipe down, Done) |
| Day One | Top-left | Chevron | The entry editor is a full-screen modal with "Done" |
| Headspace / Calm | Players are full-screen modals with **⌄ or X**, top-left | Glyph | Swipe down |
| Telegram iOS | Top-left "‹ Chats", swipe from anywhere | Chevron + title | Sheets swipe down |
| Airbnb | A floating circular ‹ over the hero photo, top-left | Glyph | Filters and dates are sheets with X |

Patterns:
1. **No praised app uses the bare word "Back".** Telegram pairs the chevron with a destination name, not with "Back".
2. Safari is the main precedent for back at the bottom-left, and Apple chose it for Apple's own flagship app.
3. Pages and sheets are told apart everywhere: ‹ means "go back the way you came", while ⌄ / X / swipe-down means "put this away".

## 4. Sheets vs pushed pages

Using different controls for the two is **correct, not inconsistent**. Apple states it outright: Back "isn't intended to dismiss a sheet", and a sheet's label must not look like hierarchical navigation. The inconsistency users actually feel comes from **several exits on the same surface**, as NN/g describes, or from **the same kind of surface exiting in different ways**. Two glyphs, each tied to a different motion, is one rule per kind of surface. It also matches the founder law "motion explains": a page slides back sideways, a sheet drops down.

## 5. Accessibility

- **Target size.** At least **44×44 pt** on iOS ([HIG Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons)) and **48×48 dp** on Android. The glyph can be about 20 px, but the hit area cannot be smaller than that.
- **Accessible name.** An icon-only control needs one: `aria-label="Back"` (or "Close"). WCAG 4.1.2 applies here.
- **Label in name (WCAG 2.5.3).** This applies only to visible *text*. Symbols such as ‹ or X do not count as visible labels ([W3C Understanding 2.5.3](https://www.w3.org/WAI/WCAG21/Understanding/label-in-name)). Name the control "Back" anyway, because that is what Voice Control users will say. If a word is ever shown next to the glyph, the accessible name must contain that word.
- **Desktop web.** Add a hover tooltip ("Back", "Close"), make Escape do the same thing as the visible control, and keep browser Back in sync with the app's history. These are extra ways to exit. Six-laws Law 2 is explicit that they do not replace the visible control.

---

## Recommendation

1. **Use a chevron glyph instead of the word "Back".** Use a real chevron icon, not the ASCII "<" character, with the same stroke weight as the rest of the icon set. The HIG explicitly says not to label it "Back". The chevron is one of the few icons everyone already knows, and it takes text out of a bar line whose text already belongs to the input pill. Give it `aria-label="Back"`, a desktop tooltip, and a hit area of at least 44×44.
2. **Placement: keep it bottom-left on the bar line, in one fixed slot.** This departs from both platforms' top-left default. It is defensible because Safari does exactly this, the app has one control zone, and convention-trained users still get the system gestures. Do not justify it by reachability: NN/g and Hoober show the centre is easiest to reach, not the bottom.
3. **Pages without an input pill: put the chevron in the same left slot, not a centred pill.** A centred pill reads as a primary action or a tab, and moving the exit between screens breaks muscle memory. The founder's question, "so many ways to go back", is really about one exit in one place. An empty bar line with a single ‹ at the left is fine; Safari's bar works the same way when it is mostly empty.
4. **Sheets: show a ⌄ in the same left slot of the sheet's own bar line, plus a grabber, swipe-down, and tap on the scrim.** Never use ‹ on a sheet (HIG). The down chevron predicts the motion. If the sheet holds unsaved text, confirm before swipe-down discards it (HIG Modality).
5. **One handler per surface.** The visible glyph, Android system and predictive back (Capacitor `App.addListener('backButton')`), the iOS left-edge swipe on pages, desktop Escape, and browser Back should all call the same close or back function. Every surface then has exactly one visible exit, and the gestures are invisible synonyms for it rather than rival controls.
6. **Tradeoffs to accept.** iOS users trained by the top-left convention will look up first on their first visit; the edge swipe catches them. Inside a WKWebView, the iOS edge swipe does not come free and must be built. App Store review has no rule requiring a top-left back button, but this has not been checked against current review notes.

## Sources

- Apple HIG: [Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars), [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets), [Modality](https://developer.apple.com/design/human-interface-guidelines/modality), [Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars), [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons), [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)
- Material: [Top app bar](https://material.io/components/app-bars-top), [Bottom app bar](https://material.io/components/app-bars-bottom), [M3 Expressive toolbars](https://9to5google.com/2025/05/18/material-3-expressive-toolbars/)
- Android: [Navigation principles](https://developer.android.com/guide/navigation/principles), [Predictive back](https://developer.android.com/guide/navigation/custom-back/predictive-back-gesture), [Android 16 behaviour changes](https://developer.android.com/about/versions/16/behavior-changes-16)
- Hoober, [How Do Users Really Hold Mobile Devices?](https://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php)
- NN/g: [Bottom Sheets](https://www.nngroup.com/articles/bottom-sheet/), [Accidental overlay dismissal](https://www.nngroup.com/articles/accidental-overlay-dismissal/), [Icon Usability](https://www.nngroup.com/articles/icon-usability/)
- W3C: [Understanding SC 2.5.3 Label in Name](https://www.w3.org/WAI/WCAG21/Understanding/label-in-name)
- Safari iOS 26: [MacRumors](https://www.macrumors.com/2025/06/23/ios-26-beta-2-safari-design-change/); Arc Search: [MacStories](https://www.macstories.net/reviews/arc-search-for-iphone/)

*Note: m3.material.io, nngroup.com and smashingmagazine.com could not be fetched from this session's network. Their quotes come from search-result extracts. The Apple HIG quotes were pulled verbatim from Apple's published page data.*
